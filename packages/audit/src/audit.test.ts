import { describe, it, expect } from 'vitest';
import { MemoryAuditStore } from './memory-store';
import { createAuditMiddleware, describeRoute } from './middleware';
import { auditChange, diffChanges, purgeExpired, REDACTED } from './changes';

const USER = { tenantId: 't1', userId: 'u1' };

async function hit(mw: ReturnType<typeof createAuditMiddleware>, method: string, path: string, status = 200) {
  const res = { statusCode: status, end: () => undefined };
  mw({ method, path, ip: '1.1.1.1' }, res, () => undefined);
  res.end();
  await new Promise((r) => setTimeout(r, 0));
}

describe('audit middleware', () => {
  it('records writes but not reads by default', async () => {
    const store = new MemoryAuditStore();
    const mw = createAuditMiddleware({ store, extractUser: () => USER });
    await hit(mw, 'GET', '/employees');
    await hit(mw, 'POST', '/employees');
    await hit(mw, 'DELETE', '/employees/42', 403);
    const rows = await store.query();
    expect(rows.map((r) => `${r.action} ${r.resource}`).sort()).toEqual(['DELETE /employees/:id', 'POST /employees']);
    const del = rows.find((r) => r.action === 'DELETE');
    expect(del).toMatchObject({ resourceId: '42', details: { statusCode: 403, outcome: 'failure' } });
  });

  it('audits opted-in read paths and honours skip and ignore paths', async () => {
    const store = new MemoryAuditStore();
    const mw = createAuditMiddleware({
      store, extractUser: () => USER, auditReadPaths: ['/exports'], skipPaths: ['/rbac'], ignorePaths: ['/auth'],
    });
    await hit(mw, 'GET', '/exports/employees');
    await hit(mw, 'GET', '/other');
    await hit(mw, 'POST', '/rbac/roles');
    await hit(mw, 'POST', '/auth/login');
    expect((await store.query()).map((r) => r.resource)).toEqual(['/exports/employees']);
  });

  it('skips unauthenticated requests', async () => {
    const store = new MemoryAuditStore();
    await hit(createAuditMiddleware({ store, extractUser: () => undefined }), 'POST', '/x');
    expect(await store.count()).toBe(0);
  });

  it('turns ids into :id and keeps the first as resourceId', () => {
    expect(describeRoute('/a/3f2b8c1e-1111-4222-8333-444455556666/restore')).toEqual({
      resource: '/a/:id/restore', resourceId: '3f2b8c1e-1111-4222-8333-444455556666',
    });
    expect(describeRoute('/health')).toEqual({ resource: '/health', resourceId: undefined });
  });
});

describe('diffChanges / auditChange', () => {
  it('returns only changed fields and redacts sensitive keys', () => {
    const d = diffChanges(
      { name: 'A', role: 'staff', passwordHash: 'x', updatedAt: 1 },
      { name: 'B', role: 'staff', passwordHash: 'y', updatedAt: 2 },
    );
    expect(d).toEqual({ name: { from: 'A', to: 'B' }, passwordHash: { from: REDACTED, to: REDACTED } });
  });

  it('masks caller-supplied keys but still records that they changed', () => {
    expect(diffChanges({ bp: '120' }, { bp: '130' }, { redactKeys: ['bp'] })).toEqual({ bp: { from: REDACTED, to: REDACTED } });
  });

  it('writes an entity event with changes and never throws on store failure', async () => {
    const store = new MemoryAuditStore();
    await auditChange(store, { ...USER, action: 'UPDATED', entity: 'employee', entityId: 'e1', before: { n: 1 }, after: { n: 2 }, requestId: 'r1' });
    expect((await store.query())[0]).toMatchObject({
      action: 'UPDATED', resource: 'employee', resourceId: 'e1',
      details: { outcome: 'success', requestId: 'r1', changes: { n: { from: 1, to: 2 } } },
    });
    const broken = { record: () => Promise.reject(new Error('db down')), query: async () => [], count: async () => 0 };
    await expect(auditChange(broken, { ...USER, action: 'X', entity: 'e' })).resolves.toBeUndefined();
  });
});

describe('retention', () => {
  it('deletes old rows, keeps listed resources and recent rows', async () => {
    const store = new MemoryAuditStore();
    await store.record({ ...USER, action: 'A', resource: 'old' });
    await store.record({ ...USER, action: 'LOGIN', resource: 'auth.session' });
    const now = Date.now() + 400 * 24 * 60 * 60 * 1000;
    await store.record({ ...USER, action: 'B', resource: 'new' }); // created "now" in real time
    const deleted = await purgeExpired(store, { retentionDays: 365, keepResources: ['auth.session'] }, now);
    expect(deleted).toBe(2); // 'old' and 'new' are both >365 days before the shifted clock; login row kept
    expect((await store.query()).map((r) => r.resource)).toEqual(['auth.session']);
  });

  it('does nothing without a positive retention or a purge-capable store', async () => {
    const store = new MemoryAuditStore();
    await store.record({ ...USER, action: 'A', resource: 'r' });
    expect(await purgeExpired(store, { retentionDays: 0 })).toBe(0);
    expect(await purgeExpired({ record: store.record.bind(store), query: store.query.bind(store), count: store.count.bind(store) }, { retentionDays: 1 })).toBe(0);
    expect(await store.count()).toBe(1);
  });
});
