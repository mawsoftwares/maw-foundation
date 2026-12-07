import type express from 'express';
import { SessionService, type ServerSession } from '@mawsoftwares/auth-core';
import type { IAuditStore } from '@mawsoftwares/audit';

/**
 * Single active login per user.
 *
 * A new login revokes the user's older sessions (`MAX_CONCURRENT_SESSIONS`, default 1).
 * Revocation only bites if every request is checked against the session, so access tokens
 * carry a `sid` claim and `createSessionGuard` rejects tokens whose session is gone;
 * `/auth/refresh` is bound to the session the same way.
 *
 * Every login, logout and replacement is written to the audit trail
 * (resource `auth.session`) so it shows up in the existing audit log screen.
 */

export const AUTH_AUDIT_RESOURCE = 'auth.session';

export const AUTH_EVENTS = {
  login: 'LOGIN',
  logout: 'LOGOUT',
  replaced: 'SESSION_REPLACED',
  refreshDenied: 'REFRESH_DENIED',
} as const;

/** Parses MAX_CONCURRENT_SESSIONS; anything missing or not a positive integer means 1. */
export function readMaxConcurrentSessions(raw: string | undefined): number {
  const n = raw === undefined ? NaN : Number.parseInt(raw, 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export interface SessionReplacedEvent {
  readonly newSession: ServerSession;
  readonly replaced: readonly ServerSession[];
}

/** SessionService that reports which older sessions a new login pushed out. */
export class TrackedSessionService extends SessionService {
  onReplaced?: (event: SessionReplacedEvent) => void | Promise<void>;

  override async create(
    ...args: Parameters<SessionService['create']>
  ): Promise<ServerSession> {
    const [tenantId, userId] = args;
    const before = await this.listForUser(tenantId, userId);
    const created = await super.create(...args);
    if (this.onReplaced !== undefined && before.length > 0) {
      const stillActive = new Set((await this.listForUser(tenantId, userId)).map((s) => s.id));
      const replaced = before.filter((s) => !stillActive.has(s.id));
      if (replaced.length > 0) await this.onReplaced({ newSession: created, replaced });
    }
    return created;
  }
}

export function isSessionActive(session: ServerSession | null, now: number = Date.now()): boolean {
  return session !== null && session.revokedAt === null && new Date(session.expiresAt).getTime() > now;
}

/** Reads the `sid` claim without verifying — the route's own auth verifies the signature. */
export function readSessionId(authorization: string | undefined): string | undefined {
  if (authorization === undefined || !authorization.startsWith('Bearer ')) return undefined;
  const part = authorization.slice('Bearer '.length).split('.')[1];
  if (part === undefined) return undefined;
  try {
    const payload: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    const sid = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>)['sid'] : undefined;
    return typeof sid === 'string' ? sid : undefined;
  } catch {
    return undefined;
  }
}

const GUARD_SKIP_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/mfa/challenge'];

/**
 * Rejects a request whose access token belongs to a revoked or expired session. Tokens without
 * `sid` (issued before this shipped, at most one access-token lifetime) pass through.
 */
export function createSessionGuard(sessions: SessionService): express.RequestHandler {
  return (req, res, next) => {
    const sid = readSessionId(req.headers.authorization);
    if (sid === undefined || GUARD_SKIP_PATHS.includes(req.path)) {
      next();
      return;
    }
    sessions
      .findById(sid)
      .then((session) => {
        if (isSessionActive(session)) {
          next();
          return;
        }
        res.status(401).json({
          error: {
            code: 'SESSION_REPLACED',
            message: 'You were signed out because this account signed in somewhere else.',
          },
        });
      })
      .catch(next);
  };
}

export interface AuthEventInput {
  readonly tenantId: string;
  readonly userId: string;
  readonly event: (typeof AUTH_EVENTS)[keyof typeof AUTH_EVENTS];
  readonly session?: Pick<ServerSession, 'id' | 'ipAddress' | 'userAgent' | 'deviceId'>;
  readonly details?: Record<string, unknown>;
}

/** Best effort: a failed audit write must never block a login or logout. */
export async function recordAuthEvent(store: IAuditStore, input: AuthEventInput): Promise<void> {
  try {
    await store.record({
      tenantId: input.tenantId,
      userId: input.userId,
      action: input.event,
      resource: AUTH_AUDIT_RESOURCE,
      resourceId: input.session?.id,
      ip: input.session?.ipAddress ?? undefined,
      details: {
        userAgent: input.session?.userAgent ?? null,
        deviceId: input.session?.deviceId ?? null,
        ...input.details,
      },
    });
  } catch {
    // Audit is secondary to the auth flow.
  }
}
