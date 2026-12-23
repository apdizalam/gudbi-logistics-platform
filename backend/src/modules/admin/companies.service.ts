import type pg from 'pg';
import { notFound } from '../../policies/index.js';
import { setScope } from '../../db/scope.js';
import { AppError } from '../../utils/appError.js';
import { recordAudit } from '../audit/audit.js';

export type CompanyStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

export interface CompanyListItem {
  id: string;
  name: string;
  slug: string;
  status: CompanyStatus;
  statusReason: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  createdAt: string;
  approvedAt: string | null;
  /** The first Company Admin: for an application, the person who applied. */
  admin: { fullName: string; phone: string } | null;
  /** Active drivers and active admins/staff. */
  drivers: number;
  staff: number;
}

export interface CompanyDetail extends Omit<CompanyListItem, 'drivers' | 'staff'> {
  approvedBy: { fullName: string } | null;
  members: { drivers: number; staff: number; admins: number };
  /** Status changes and the application, newest first (from the audit log). */
  history: {
    action: string;
    at: string;
    actor: { fullName: string; role: string } | null;
    reason: string | null;
  }[];
}

type Action = 'approve' | 'reject' | 'suspend' | 'activate';

/** FR-ADM-03/04: which status each action needs and leads to. */
const TRANSITIONS: Record<
  Action,
  {
    from: CompanyStatus;
    to: CompanyStatus;
    audit: 'company.approved' | 'company.rejected' | 'company.suspended' | 'company.activated';
  }
> = {
  approve: { from: 'PENDING', to: 'ACTIVE', audit: 'company.approved' },
  reject: { from: 'PENDING', to: 'REJECTED', audit: 'company.rejected' },
  suspend: { from: 'ACTIVE', to: 'SUSPENDED', audit: 'company.suspended' },
  activate: { from: 'SUSPENDED', to: 'ACTIVE', audit: 'company.activated' },
};

const HISTORY_ACTIONS = [
  'company.registered',
  'company.approved',
  'company.rejected',
  'company.suspended',
  'company.activated',
];

/** LIKE wildcards typed in a search are matched literally. */
const literal = (q: string) => q.replace(/[\\%_]/g, '\\$&');

export function createAdminCompaniesService(pool: pg.Pool) {
  /** One transaction in the company's own scope: the tenant policies decide what is visible. */
  async function inCompany<T>(
    companyId: string,
    actorUserId: string,
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await setScope(client, { companyId, userId: actorUserId });
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function detail(client: pg.PoolClient, companyId: string): Promise<CompanyDetail | null> {
    const { rows } = await client.query(
      `SELECT c.id, c.name, c.slug, c.status, c.status_reason, c.contact_phone, c.contact_email,
              c.created_at, c.approved_at, ap.full_name AS approved_by_name,
              (SELECT json_build_object('fullName', u.full_name, 'phone', u.phone)
                 FROM company_members m JOIN users u ON u.id = m.user_id
                WHERE m.company_id = c.id AND m.role = 'COMPANY_ADMIN'
                ORDER BY m.created_at LIMIT 1) AS admin,
              (SELECT json_build_object(
                  'drivers', count(*) FILTER (WHERE role = 'DRIVER'),
                  'staff', count(*) FILTER (WHERE role = 'COMPANY_STAFF'),
                  'admins', count(*) FILTER (WHERE role = 'COMPANY_ADMIN'))
                 FROM company_members WHERE company_id = c.id AND status = 'ACTIVE') AS members
       FROM companies c LEFT JOIN users ap ON ap.id = c.approved_by
       WHERE c.id = $1`,
      [companyId],
    );
    const c = rows[0];
    if (!c) return null;
    const history = await client.query(
      `SELECT l.action, l.created_at, l.actor_role, l.metadata, u.full_name
       FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_user_id
       WHERE l.company_id = $1 AND l.action = ANY($2)
       ORDER BY l.created_at DESC, l.id DESC LIMIT 50`,
      [companyId, HISTORY_ACTIONS],
    );
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      status: c.status,
      statusReason: c.status_reason,
      contactPhone: c.contact_phone,
      contactEmail: c.contact_email,
      createdAt: c.created_at.toISOString(),
      approvedAt: c.approved_at?.toISOString() ?? null,
      approvedBy: c.approved_by_name ? { fullName: c.approved_by_name } : null,
      admin: c.admin,
      members: c.members,
      history: history.rows.map((h) => ({
        action: h.action,
        at: h.created_at.toISOString(),
        actor: h.full_name ? { fullName: h.full_name, role: h.actor_role } : null,
        reason: typeof h.metadata?.reason === 'string' ? h.metadata.reason : null,
      })),
    };
  }

  return {
    /** FR-ADM-02: every company, applications first (oldest first), then by name. */
    async list(filter: { status?: CompanyStatus; q?: string }): Promise<CompanyListItem[]> {
      const { rows } = await pool.query<{ list: CompanyListItem[] }>(
        'SELECT gaarsi_admin_companies($1, $2) AS list',
        [filter.status ?? null, filter.q ? literal(filter.q) : null],
      );
      return rows[0]!.list;
    },

    async get(companyId: string, actorUserId: string): Promise<CompanyDetail> {
      const found = await inCompany(companyId, actorUserId, (client) => detail(client, companyId));
      if (!found) throw notFound();
      return found;
    },

    /**
     * FR-ADM-03/04: approve or reject an application, suspend or reactivate a company. A status
     * that does not allow the action is 409 INVALID_TRANSITION. Suspending ends every session of
     * the company's members at once (refresh tokens revoked, access tokens invalidated) and takes
     * its drivers offline; until reactivation, sign-in is refused (BR-10) and every company
     * route answers 403 COMPANY_SUSPENDED.
     */
    async changeStatus(
      companyId: string,
      action: Action,
      actor: { userId: string },
      input: { reason?: string },
      ctx: { ip?: string } = {},
    ): Promise<CompanyDetail> {
      const t = TRANSITIONS[action];
      return inCompany(companyId, actor.userId, async (client) => {
        const { rows } = await client.query<{ status: CompanyStatus }>(
          `SELECT status FROM companies WHERE id = $1 FOR UPDATE`,
          [companyId],
        );
        const current = rows[0];
        if (!current) throw notFound();
        if (current.status !== t.from) {
          throw new AppError(
            409,
            'INVALID_TRANSITION',
            `A ${current.status.toLowerCase()} company cannot be ${t.audit.split('.')[1]}`,
            { status: current.status },
          );
        }
        if (action === 'approve') {
          await client.query(
            `UPDATE companies SET status = 'ACTIVE', status_reason = NULL, approved_by = $2,
                    approved_at = now(), updated_at = now()
             WHERE id = $1`,
            [companyId, actor.userId],
          );
          // Every active company has settings (pricing and rules) to start from.
          await client.query(
            `INSERT INTO company_settings (company_id) VALUES ($1) ON CONFLICT (company_id) DO NOTHING`,
            [companyId],
          );
        } else {
          await client.query(
            `UPDATE companies SET status = $2, status_reason = $3, updated_at = now() WHERE id = $1`,
            [companyId, t.to, input.reason ?? null],
          );
        }
        if (action === 'suspend') {
          const members = `SELECT user_id FROM company_members WHERE company_id = $1`;
          await client.query(
            `UPDATE refresh_tokens SET revoked_at = now()
             WHERE revoked_at IS NULL AND user_id IN (${members})`,
            [companyId],
          );
          await client.query(
            `UPDATE users SET token_version = token_version + 1 WHERE id IN (${members})`,
            [companyId],
          );
          await client.query(`UPDATE drivers SET availability = 'OFFLINE' WHERE company_id = $1`, [
            companyId,
          ]);
        }
        await recordAudit(client, {
          action: t.audit,
          actor: { userId: actor.userId, role: 'SUPER_ADMIN' },
          companyId,
          target: { type: 'company', id: companyId },
          metadata: { from: current.status, ...(input.reason ? { reason: input.reason } : {}) },
          ip: ctx.ip ?? null,
        });
        return (await detail(client, companyId))!;
      });
    },
  };
}

export type AdminCompaniesService = ReturnType<typeof createAdminCompaniesService>;
