// SEC-09: the one way the backend writes to the append-only audit log. The database enforces the
// "append-only" part: triggers block UPDATE, DELETE and TRUNCATE, and the app role (gaarsi_app)
// is granted only SELECT and INSERT on audit_logs.
import type pg from 'pg';

/** Every action the platform records. Adding one here is the first step of auditing a feature. */
export const AUDIT_ACTIONS = {
  // Authentication (task 51-56)
  'auth.registered': 'Customer registered',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Sign-in failed (wrong password, unknown or disabled account)',
  'auth.login_blocked': 'Sign-in refused because the company is not active',
  'auth.logout': 'Signed out',
  'auth.password_changed': 'Password changed; other sessions ended',
  'auth.refresh_reuse_detected': 'Stolen refresh token detected; session revoked',
  // Companies and people
  'company.registered': 'Company applied (pending approval)',
  'company.approved': 'Company approved by a Super Admin',
  'company.rejected': 'Company application rejected',
  'company.suspended': 'Company suspended',
  'company.activated': 'Company reactivated',
  'driver.created': 'Driver account created by a Company Admin',
  'driver.updated': 'Driver details changed by a Company Admin',
  'driver.deactivated': 'Driver deactivated by a Company Admin; their sessions ended',
  'driver.reactivated': 'Driver reactivated by a Company Admin',
  'company.settings_updated': 'Company profile, pricing or rules changed by a Company Admin',
  'staff.created': 'Staff account created by a Company Admin',
  'member.role_changed': 'Company member role changed',
  'member.deactivated': 'Company member deactivated',
  'member.reactivated': 'Company member reactivated',
  'user.deactivated': 'User account deactivated by a Super Admin',
  'user.reactivated': 'User account reactivated by a Super Admin',
  'user.sessions_revoked': 'All sessions of a user ended by a Super Admin',
  'config.updated': 'Platform configuration changed by a Super Admin',
  'admin.super_admin_seeded': 'First Super Admin created by the seed script',
  // Deliveries and integrations (Phase 04+)
  'delivery.created': 'Delivery entered by company staff for a customer',
  'delivery.assigned': 'Driver assigned to a delivery',
  'delivery.unassigned': 'Driver taken off a delivery by the company',
  'delivery.cancelled': 'Delivery cancelled by the company',
  'delivery.reassigned': 'Delivery reassigned to another driver',
  'api_key.created': 'Integration API key created',
  'api_key.revoked': 'Integration API key revoked',
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export interface AuditEntry {
  action: AuditAction;
  /** Who did it; null for the system or an unknown caller (e.g. a failed sign-in). */
  actor: { userId: string; role: string } | null;
  companyId?: string | null;
  target?: { type: string; id: string } | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

/** Anything a client or pool can run a query on, so audits join the caller's transaction. */
export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

const SECRET_KEY = /pass(word)?|secret|token|hash|api[_-]?key|authorization|cookie/i;

/** Drops secret-looking keys at any depth: the audit log must never hold credentials. */
export function redactMetadata(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactMetadata);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, v]) => [key, redactMetadata(v)]),
    );
  }
  return value;
}

export async function recordAudit(db: Queryable, entry: AuditEntry): Promise<void> {
  if (!(entry.action in AUDIT_ACTIONS)) throw new Error(`Unknown audit action: ${entry.action}`);
  await db.query(
    `INSERT INTO audit_logs (actor_user_id, actor_role, company_id, action, target_type, target_id,
                             metadata, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [
      entry.actor?.userId ?? null,
      entry.actor?.role ?? null,
      entry.companyId ?? null,
      entry.action,
      entry.target?.type ?? null,
      entry.target?.id ?? null,
      JSON.stringify(redactMetadata(entry.metadata ?? {})),
      entry.ip ?? null,
    ],
  );
}
