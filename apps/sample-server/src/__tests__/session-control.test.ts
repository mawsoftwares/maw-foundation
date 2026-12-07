import { describe, it, expect } from 'vitest';
import { MemorySessionStore } from '@mawsoftwares/auth-core';
import { MemoryAuditStore } from '@mawsoftwares/audit';
import {
  TrackedSessionService,
  createSessionGuard,
  isSessionActive,
  readMaxConcurrentSessions,
  readSessionId,
  recordAuthEvent,
  AUTH_AUDIT_RESOURCE,
  AUTH_EVENTS,
  type SessionReplacedEvent,
} from '../session-control';

const CONFIG = { maxConcurrentSessions: 1, sessionTtlSeconds: 3600, rememberMeTtlSeconds: 7200 };

function service(max = 1) {
  return new TrackedSessionService({ store: new MemorySessionStore(), config: { ...CONFIG, maxConcurrentSessions: max } });
}

function token(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'HS256' })}.${enc(payload)}.sig`;
}

describe('single session login', () => {
  it('a second login revokes the first and reports it', async () => {
    const svc = service();
    const events: SessionReplacedEvent[] = [];
    svc.onReplaced = (e) => { events.push(e); };
    const first = await svc.create('t1', 'u1');
    const second = await svc.create('t1', 'u1', { ipAddress: '10.0.0.2' });
    expect(isSessionActive(await svc.findById(first.id))).toBe(false);
    expect(isSessionActive(await svc.findById(second.id))).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]?.replaced.map((s) => s.id)).toEqual([first.id]);
    expect(events[0]?.newSession.id).toBe(second.id);
  });

  it('does not touch other users or tenants', async () => {
    const svc = service();
    const a = await svc.create('t1', 'u1');
    await svc.create('t1', 'u2');
    await svc.create('t2', 'u1');
    expect(isSessionActive(await svc.findById(a.id))).toBe(true);
  });

  it('allows more sessions when the limit is raised', async () => {
    const svc = service(2);
    const a = await svc.create('t1', 'u1');
    await svc.create('t1', 'u1');
    expect(isSessionActive(await svc.findById(a.id))).toBe(true);
  });

  it('reads the limit from the environment, defaulting to 1', () => {
    expect(readMaxConcurrentSessions(undefined)).toBe(1);
    expect(readMaxConcurrentSessions('0')).toBe(1);
    expect(readMaxConcurrentSessions('abc')).toBe(1);
    expect(readMaxConcurrentSessions('3')).toBe(3);
  });
});

describe('session guard', () => {
  async function run(authorization: string | undefined, path: string, svc: TrackedSessionService) {
    let status = 0;
    let body: unknown;
    let nexted = false;
    const res = { status(c: number) { status = c; return this; }, json(b: unknown) { body = b; } };
    const req = { headers: { authorization }, path };
    await new Promise<void>((resolve) => {
      createSessionGuard(svc)(req as never, res as never, () => { nexted = true; resolve(); });
      if (!nexted) setTimeout(resolve, 20);
    });
    return { status, body, nexted };
  }

  it('reads sid from a bearer token and ignores garbage', () => {
    expect(readSessionId(`Bearer ${token({ sid: 'abc' })}`)).toBe('abc');
    expect(readSessionId('Bearer not-a-jwt')).toBeUndefined();
    expect(readSessionId(undefined)).toBeUndefined();
  });

  it('rejects a token of a replaced session with SESSION_REPLACED', async () => {
    const svc = service();
    const old = await svc.create('t1', 'u1');
    await svc.create('t1', 'u1');
    const r = await run(`Bearer ${token({ sid: old.id })}`, '/me', svc);
    expect(r.nexted).toBe(false);
    expect(r.status).toBe(401);
    expect(JSON.stringify(r.body)).toContain('SESSION_REPLACED');
  });

  it('lets the live session, sid-less tokens and logout through', async () => {
    const svc = service();
    const old = await svc.create('t1', 'u1');
    const live = await svc.create('t1', 'u1');
    expect((await run(`Bearer ${token({ sid: live.id })}`, '/me', svc)).nexted).toBe(true);
    expect((await run(`Bearer ${token({})}`, '/me', svc)).nexted).toBe(true);
    expect((await run(`Bearer ${token({ sid: old.id })}`, '/auth/logout', svc)).nexted).toBe(true);
  });
});

describe('auth audit events', () => {
  it('records a login under the auth.session resource', async () => {
    const store = new MemoryAuditStore();
    const svc = service();
    const s = await svc.create('t1', 'u1', { ipAddress: '1.2.3.4', userAgent: 'UA' });
    await recordAuthEvent(store, { tenantId: 't1', userId: 'u1', event: AUTH_EVENTS.login, session: s });
    const rows = await store.query({ tenantId: 't1', resource: AUTH_AUDIT_RESOURCE });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'LOGIN', resourceId: s.id, ip: '1.2.3.4' });
  });
});
