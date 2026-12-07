/**
 * Express audit middleware — records state-changing requests as a safety net.
 *
 * Reads are not audited by default: a GET trail is mostly noise, costs a write per page load, and
 * belongs in request logs (kept for days) rather than the audit trail (kept for years). Business code
 * should record meaningful events with `auditChange`; this middleware only guarantees that a write
 * which nobody remembered to audit still leaves a trace (who, which entity, outcome).
 * Opt individual sensitive read paths in with `auditReadPaths`.
 */

import type { IAuditStore, AuditInput } from './types';

interface AuditMiddlewareOptions {
  store: IAuditStore;
  extractUser: (req: unknown) => { tenantId: string; userId: string } | undefined;
  ignorePaths?: readonly string[];
  /** HTTP methods that are audited. Default: POST, PUT, PATCH, DELETE. */
  methods?: readonly string[];
  /** Path prefixes whose GET requests are audited too (sensitive reads, exports). */
  auditReadPaths?: readonly string[];
  /** Skip requests the app already records itself, e.g. `['/rbac', '/layouts']`. */
  skipPaths?: readonly string[];
  extractDetails?: (req: unknown, res: unknown) => Record<string, unknown> | undefined;
}

type Middleware = (req: unknown, res: unknown, next: () => void) => void;

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC = /^\d+$/;

function matchesPrefix(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => path === p || path.startsWith(p + '/'));
}

/**
 * `/employees/3f2…/restore` → resource `/employees/:id/restore`, resourceId `3f2…`.
 * Grouping by route shape makes "everything that happened to employees" one filter.
 */
export function describeRoute(path: string): { resource: string; resourceId?: string } {
  let resourceId: string | undefined;
  const resource = path
    .split('/')
    .map((seg) => {
      if (UUID.test(seg) || NUMERIC.test(seg)) {
        resourceId ??= seg;
        return ':id';
      }
      return seg;
    })
    .join('/');
  return { resource, resourceId };
}

export function createAuditMiddleware(options: AuditMiddlewareOptions): Middleware {
  const {
    store,
    extractUser,
    ignorePaths = ['/health'],
    methods = WRITE_METHODS,
    auditReadPaths = [],
    skipPaths = [],
    extractDetails,
  } = options;
  const audited = new Set(methods.map((m) => m.toUpperCase()));

  return (req: unknown, res: unknown, next: () => void) => {
    const r = req as { method: string; path: string; ip?: string };
    const s = res as { statusCode: number; end: (...args: unknown[]) => unknown };

    const isAuditedMethod = audited.has(r.method.toUpperCase()) || (r.method === 'GET' && matchesPrefix(r.path, auditReadPaths));
    if (!isAuditedMethod || matchesPrefix(r.path, ignorePaths) || matchesPrefix(r.path, skipPaths)) {
      next();
      return;
    }

    const origEnd = s.end;
    s.end = function (...args: unknown[]) {
      const user = extractUser(req);
      if (user) {
        const { resource, resourceId } = describeRoute(r.path);
        const entry: AuditInput = {
          tenantId: user.tenantId,
          userId: user.userId,
          action: r.method,
          resource,
          resourceId,
          ip: r.ip,
          details: extractDetails
            ? extractDetails(req, res)
            : { statusCode: s.statusCode, outcome: s.statusCode < 400 ? 'success' : 'failure' },
        };
        void store.record(entry).catch(() => undefined);
      }
      return origEnd.apply(s, args);
    };

    next();
  };
}
