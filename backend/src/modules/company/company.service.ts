import type pg from 'pg';
import { notFound } from '../../policies/index.js';
import { setScope, withScope } from '../../db/scope.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import { recordAudit } from '../audit/audit.js';
import { createAccountWithTemporaryPassword, endAllSessions } from './accounts.js';
import type { CreateStaffInput, UpdateSettingsInput, UpdateStaffInput } from './company.schemas.js';

export interface CompanySettingsView {
  company: {
    id: string;
    name: string;
    slug: string;
    contactPhone: string | null;
    contactEmail: string | null;
    status: string;
  };
  settings: {
    baseFee: string;
    perKmFee: string;
    currency: string;
    maxConcurrentPerDriver: number;
    assignmentTimeoutMin: number;
    openPoolEnabled: boolean;
    webhookUrl: string | null;
  } | null;
}

export interface StaffView {
  /** The membership's id. */
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  role: 'COMPANY_ADMIN' | 'COMPANY_STAFF';
  status: 'ACTIVE' | 'DISABLED';
  /** Still using the temporary password. */
  awaitingFirstLogin: boolean;
  /** The signed-in admin themself (they cannot change their own role or status). */
  isYou: boolean;
}

const STAFF_SELECT = `
  SELECT m.id, m.user_id, u.full_name, u.phone, m.role, m.status, u.must_change_password
  FROM company_members m JOIN users u ON u.id = m.user_id`;

const toStaff = (r: Record<string, unknown>, actorUserId: string): StaffView => ({
  id: r.id as string,
  userId: r.user_id as string,
  fullName: r.full_name as string,
  phone: r.phone as string,
  role: r.role as StaffView['role'],
  status: r.status as StaffView['status'],
  awaitingFirstLogin: r.must_change_password as boolean,
  isYou: r.user_id === actorUserId,
});

/** Column per settings field (company_settings). */
const SETTINGS_COLUMNS = {
  baseFee: 'base_fee',
  perKmFee: 'per_km_fee',
  currency: 'currency',
  maxConcurrentPerDriver: 'max_concurrent_per_driver',
  assignmentTimeoutMin: 'assignment_timeout_min',
  openPoolEnabled: 'open_pool_enabled',
} as const;
const COMPANY_COLUMNS = {
  name: 'name',
  contactPhone: 'contact_phone',
  contactEmail: 'contact_email',
} as const;

export function createCompanyService(pool: pg.Pool) {
  /** One transaction as the admin, in their company (Row-Level Security scope). */
  async function asAdmin<T>(
    tenant: TenantContext,
    actorUserId: string,
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await setScope(client, { companyId: tenant.companyId, userId: actorUserId });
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

  const audit = (
    client: pg.PoolClient,
    tenant: TenantContext,
    actorUserId: string,
    entry: {
      action:
        | 'company.settings_updated'
        | 'staff.created'
        | 'member.role_changed'
        | 'member.deactivated'
        | 'member.reactivated';
      target: { type: string; id: string };
      metadata?: Record<string, unknown>;
      ip?: string;
    },
  ) =>
    recordAudit(client, {
      action: entry.action,
      actor: { userId: actorUserId, role: tenant.role },
      companyId: tenant.companyId,
      target: entry.target,
      metadata: entry.metadata,
      ip: entry.ip ?? null,
    });

  const service = {
    /** The tenant's own company and settings. The company comes only from the tenant context. */
    async getSettings(tenant: TenantContext): Promise<CompanySettingsView> {
      const { rows } = await withScope(pool, { companyId: tenant.companyId }, (c) =>
        c.query(
          `SELECT c.id, c.name, c.slug, c.contact_phone, c.contact_email, c.status,
                s.company_id AS has_settings, s.base_fee, s.per_km_fee, s.currency,
                s.max_concurrent_per_driver, s.assignment_timeout_min, s.open_pool_enabled,
                s.webhook_url
         FROM companies c LEFT JOIN company_settings s ON s.company_id = c.id
         WHERE c.id = $1`,
          [tenant.companyId],
        ),
      );
      const r = rows[0];
      if (!r) throw notFound();
      return {
        company: {
          id: r.id,
          name: r.name,
          slug: r.slug,
          contactPhone: r.contact_phone,
          contactEmail: r.contact_email,
          status: r.status,
        },
        // The webhook secret is never returned.
        settings: r.has_settings
          ? {
              baseFee: r.base_fee,
              perKmFee: r.per_km_fee,
              currency: r.currency,
              maxConcurrentPerDriver: r.max_concurrent_per_driver,
              assignmentTimeoutMin: r.assignment_timeout_min,
              openPoolEnabled: r.open_pool_enabled,
              webhookUrl: r.webhook_url,
            }
          : null,
      };
    },

    /**
     * FR-CMP-08: a Company Admin changes their company's profile, pricing and rules. Only the
     * fields sent change; the settings row is created if the company has none yet. Records
     * which fields changed (not their values).
     */
    async updateSettings(
      tenant: TenantContext,
      actorUserId: string,
      input: UpdateSettingsInput,
      ctx: { ip?: string } = {},
    ): Promise<CompanySettingsView> {
      const before = await service.getSettings(tenant);
      const changed: string[] = [];
      await asAdmin(tenant, actorUserId, async (client) => {
        const companySets: string[] = [];
        const companyValues: unknown[] = [];
        for (const [field, column] of Object.entries(COMPANY_COLUMNS)) {
          const value = input[field as keyof typeof COMPANY_COLUMNS];
          if (value === undefined) continue;
          const current = (before.company as Record<string, unknown>)[field];
          if (value === current) continue;
          companyValues.push(value);
          companySets.push(`${column} = $${companyValues.length + 1}`);
          changed.push(field);
        }
        if (companySets.length) {
          await client.query(
            `UPDATE companies SET ${companySets.join(', ')}, updated_at = now() WHERE id = $1`,
            [tenant.companyId, ...companyValues],
          );
        }

        const settingsSets: string[] = [];
        const settingsValues: unknown[] = [];
        for (const [field, column] of Object.entries(SETTINGS_COLUMNS)) {
          const value = input[field as keyof typeof SETTINGS_COLUMNS];
          if (value === undefined) continue;
          const current = before.settings?.[field as keyof typeof SETTINGS_COLUMNS];
          const same =
            current !== undefined &&
            (typeof value === 'string' && /^\d/.test(value)
              ? Number(value) === Number(current)
              : value === current);
          if (same) continue;
          settingsValues.push(value);
          settingsSets.push(`${column} = $${settingsValues.length + 1}`);
          changed.push(field);
        }
        if (settingsSets.length) {
          await client.query(
            `INSERT INTO company_settings (company_id) VALUES ($1) ON CONFLICT (company_id) DO NOTHING`,
            [tenant.companyId],
          );
          await client.query(
            `UPDATE company_settings SET ${settingsSets.join(', ')}, updated_at = now()
             WHERE company_id = $1`,
            [tenant.companyId, ...settingsValues],
          );
        }
        if (changed.length) {
          await audit(client, tenant, actorUserId, {
            action: 'company.settings_updated',
            target: { type: 'company', id: tenant.companyId },
            metadata: { fields: changed },
            ip: ctx.ip,
          });
        }
      });
      return service.getSettings(tenant);
    },

    /** FR-CMP-08: the company's admins and staff (drivers are on their own page). */
    async listStaff(tenant: TenantContext, actorUserId: string): Promise<StaffView[]> {
      const { rows } = await withScope(pool, { companyId: tenant.companyId }, (c) =>
        c.query(
          `${STAFF_SELECT}
           WHERE m.company_id = $1 AND m.role IN ('COMPANY_ADMIN', 'COMPANY_STAFF')
           ORDER BY m.status, m.role, u.full_name`,
          [tenant.companyId],
        ),
      );
      return rows.map((r) => toStaff(r, actorUserId));
    },

    /** A staff account or another admin, with a temporary password shown once (FR-AUTH-03). */
    async createStaff(
      tenant: TenantContext,
      actorUserId: string,
      input: CreateStaffInput,
      ctx: { ip?: string } = {},
    ) {
      return asAdmin(tenant, actorUserId, async (client) => {
        const { userId, temporaryPassword, expiresAt } = await createAccountWithTemporaryPassword(
          client,
          input,
        );
        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3) RETURNING id`,
          [tenant.companyId, userId, input.role],
        );
        const memberId = rows[0]!.id;
        await audit(client, tenant, actorUserId, {
          action: 'staff.created',
          target: { type: 'member', id: memberId },
          metadata: { role: input.role },
          ip: ctx.ip,
        });
        const member = await client.query(`${STAFF_SELECT} WHERE m.id = $1`, [memberId]);
        return {
          member: toStaff(member.rows[0], actorUserId),
          // Shown once. Only its hash is stored.
          temporaryPassword,
          temporaryPasswordExpiresAt: expiresAt.toISOString(),
        };
      });
    },

    /**
     * FR-CMP-10: change a member's role, or deactivate or reactivate them. Admins cannot change
     * themselves, so a company always keeps at least one active admin (the one acting).
     * Deactivating ends the member's sessions at once. Drivers are managed on their own page.
     */
    async updateStaff(
      tenant: TenantContext,
      actorUserId: string,
      memberId: string,
      input: UpdateStaffInput,
      ctx: { ip?: string } = {},
    ): Promise<StaffView> {
      return asAdmin(tenant, actorUserId, async (client) => {
        const found = await client.query(
          `${STAFF_SELECT}
           WHERE m.id = $1 AND m.role IN ('COMPANY_ADMIN', 'COMPANY_STAFF')
           FOR UPDATE OF m`,
          [memberId],
        );
        const before = found.rows[0];
        if (!before) throw notFound();
        if (before.user_id === actorUserId) {
          throw new AppError(
            409,
            'CANNOT_CHANGE_SELF',
            'You cannot change your own role or deactivate yourself',
          );
        }
        const target = { type: 'member', id: memberId };
        if (input.role && input.role !== before.role) {
          await client.query(
            `UPDATE company_members SET role = $2, updated_at = now() WHERE id = $1`,
            [memberId, input.role],
          );
          await audit(client, tenant, actorUserId, {
            action: 'member.role_changed',
            target,
            metadata: { from: before.role, to: input.role },
            ip: ctx.ip,
          });
        }
        if (input.status && input.status !== before.status) {
          await client.query(
            `UPDATE company_members SET status = $2, updated_at = now() WHERE id = $1`,
            [memberId, input.status],
          );
          if (input.status === 'DISABLED') await endAllSessions(client, before.user_id);
          await audit(client, tenant, actorUserId, {
            action: input.status === 'DISABLED' ? 'member.deactivated' : 'member.reactivated',
            target,
            ip: ctx.ip,
          });
        }
        const { rows } = await client.query(`${STAFF_SELECT} WHERE m.id = $1`, [memberId]);
        return toStaff(rows[0], actorUserId);
      });
    },
  };
  return service;
}

export type CompanyService = ReturnType<typeof createCompanyService>;
