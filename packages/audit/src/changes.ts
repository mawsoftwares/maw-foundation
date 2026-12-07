import type { IAuditStore, AuditInput } from './types';

/** Keys whose values must never be written to the trail, at any depth. */
const SENSITIVE_KEY = /pass(word)?|secret|token|hash|authorization|cookie|api[_-]?key|otp|pin$/i;

export const REDACTED = '[redacted]';

export interface FieldChange {
  readonly from: unknown;
  readonly to: unknown;
}

function redactValue(key: string, value: unknown): unknown {
  return SENSITIVE_KEY.test(key) ? REDACTED : value;
}

/**
 * Field-level diff of two plain objects. Only fields that differ are returned, and values of
 * sensitive-looking keys are replaced with `[redacted]` (the fact that they changed is kept).
 * `ignoreKeys` drops noise such as `updatedAt`; callers handling health or other regulated data
 * can pass `redactKeys` to hide those values too while still recording that they changed.
 */
export function diffChanges(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  options: { ignoreKeys?: readonly string[]; redactKeys?: readonly string[] } = {},
): Record<string, FieldChange> {
  const ignore = new Set(options.ignoreKeys ?? ['updatedAt', 'updated_at']);
  const hidden = new Set(options.redactKeys ?? []);
  const b = before ?? {};
  const a = after ?? {};
  const changes: Record<string, FieldChange> = {};
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (ignore.has(key)) continue;
    if (JSON.stringify(b[key]) === JSON.stringify(a[key])) continue;
    const mask = hidden.has(key);
    changes[key] = {
      from: mask ? REDACTED : redactValue(key, b[key]),
      to: mask ? REDACTED : redactValue(key, a[key]),
    };
  }
  return changes;
}

export interface AuditChangeInput {
  readonly tenantId: string;
  readonly userId: string;
  /** Verb in the domain's words: CREATED, UPDATED, DELETED, EXPORTED, VIEWED, … */
  readonly action: string;
  /** Entity type, e.g. `employee`, `checkup`, `rbac.role`. */
  readonly entity: string;
  readonly entityId?: string;
  readonly before?: Record<string, unknown> | null;
  readonly after?: Record<string, unknown> | null;
  readonly ip?: string;
  readonly requestId?: string;
  readonly outcome?: 'success' | 'failure';
  readonly reason?: string;
  readonly redactKeys?: readonly string[];
}

/**
 * Records a business event with what changed. Use this from use cases and routes for create,
 * update, delete, export and sensitive reads — it is the primary way to write the audit trail.
 * Failures are swallowed on purpose: auditing must not break the operation it describes.
 */
export async function auditChange(store: IAuditStore, input: AuditChangeInput): Promise<void> {
  const changes = diffChanges(input.before, input.after, { redactKeys: input.redactKeys });
  const details: Record<string, unknown> = { outcome: input.outcome ?? 'success' };
  if (Object.keys(changes).length > 0) details['changes'] = changes;
  if (input.requestId !== undefined) details['requestId'] = input.requestId;
  if (input.reason !== undefined) details['reason'] = input.reason;
  const entry: AuditInput = {
    tenantId: input.tenantId,
    userId: input.userId,
    action: input.action,
    resource: input.entity,
    resourceId: input.entityId,
    ip: input.ip,
    details,
  };
  try {
    await store.record(entry);
  } catch {
    // Audit is secondary to the operation.
  }
}

export interface RetentionPolicy {
  /** Rows older than this many days are deleted. */
  readonly retentionDays: number;
  /** Resources kept regardless of age (e.g. `auth.session` if security events must outlive the rest). */
  readonly keepResources?: readonly string[];
  readonly tenantId?: string;
}

/** Applies a retention policy. Returns the number of rows deleted, or 0 if the store cannot purge. */
export async function purgeExpired(
  store: IAuditStore,
  policy: RetentionPolicy,
  now: number = Date.now(),
): Promise<number> {
  if (store.deleteOlderThan === undefined || policy.retentionDays <= 0) return 0;
  const cutoff = new Date(now - policy.retentionDays * 24 * 60 * 60 * 1000).toISOString();
  return store.deleteOlderThan(cutoff, { tenantId: policy.tenantId, keepResources: policy.keepResources });
}
