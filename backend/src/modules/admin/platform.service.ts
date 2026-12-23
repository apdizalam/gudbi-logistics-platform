import type pg from 'pg';
import { setScope } from '../../db/scope.js';
import { notFound } from '../../policies/index.js';
import { AppError } from '../../utils/appError.js';
import { AUDIT_ACTIONS, recordAudit } from '../audit/audit.js';
import { endAllSessions } from '../company/accounts.js';
import { CONFIG, CONFIG_KEYS, type ConfigKey, type ConfigValues } from './config.js';

export interface PlatformUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  platformRole: 'CUSTOMER' | 'SUPER_ADMIN' | 'NONE';
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  memberships: {
    companyId: string;
    companyName: string;
    companyStatus: string;
    role: 'COMPANY_ADMIN' | 'COMPANY_STAFF' | 'DRIVER';
    status: 'ACTIVE' | 'DISABLED';
  }[];
}

export interface AuditEntryView {
  id: string;
  action: string;
  createdAt: string;
  actorRole: string | null;
  actor: { id: string; fullName: string; phone: string } | null;
  company: { id: string; name: string } | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
}

/** LIKE wildcards typed in a search are matched literally. */
const literal = (q?: string) => (q ? q.replace(/[\\%_]/g, '\\$&') : null);

type Ctx = { ip?: string };
const PAGE = 50;

export function createPlatformService(pool: pg.Pool) {
  /** One transaction with no tenant scope: platform tables and the caller's own audit entries. */
  async function tx<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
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

  async function findUsers(
    db: pg.Pool | pg.PoolClient,
    filter: { id?: string; q?: string; role?: string; status?: string },
  ): Promise<PlatformUser[]> {
    const { rows } = await db.query<{ list: PlatformUser[] }>(
      'SELECT gaarsi_admin_users($1, $2, $3, $4) AS list',
      [filter.id ?? null, literal(filter.q), filter.role ?? null, filter.status ?? null],
    );
    return rows[0]!.list;
  }

  async function userDetail(db: pg.Pool | pg.PoolClient, id: string) {
    const [user] = await findUsers(db, { id });
    if (!user) throw notFound();
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM refresh_tokens
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()`,
      [id],
    );
    return { ...user, activeSessions: rows[0]!.n };
  }

  const audit = (
    db: pg.PoolClient,
    actorUserId: string,
    action: 'user.deactivated' | 'user.reactivated' | 'user.sessions_revoked' | 'config.updated',
    target: { type: string; id: string },
    metadata: Record<string, unknown>,
    ctx: Ctx,
  ) =>
    recordAudit(db, {
      action,
      actor: { userId: actorUserId, role: 'SUPER_ADMIN' },
      target,
      metadata,
      ip: ctx.ip ?? null,
    });

  const refuseSelf = (actorUserId: string, id: string, what: string) => {
    if (actorUserId === id)
      throw new AppError(409, 'CANNOT_CHANGE_SELF', `You cannot ${what} your own account here`);
  };

  return {
    /** FR-ADM-05: search people by name, phone or email; filter by role and status. */
    listUsers: (filter: { q?: string; role?: string; status?: string }) => findUsers(pool, filter),

    getUser: (id: string) => userDetail(pool, id),

    /**
     * Deactivate (ends every session; drivers go offline) or reactivate an account. A Super Admin
     * cannot deactivate themself, so the platform keeps the admin who is acting.
     */
    async setUserStatus(
      actorUserId: string,
      id: string,
      status: 'ACTIVE' | 'DISABLED',
      ctx: Ctx = {},
    ) {
      refuseSelf(actorUserId, id, 'deactivate');
      return tx(async (client) => {
        const { rows } = await client.query<{ status: string }>(
          `SELECT status FROM users WHERE id = $1 FOR UPDATE`,
          [id],
        );
        if (!rows[0]) throw notFound();
        if (rows[0].status !== status) {
          await client.query(`UPDATE users SET status = $2, updated_at = now() WHERE id = $1`, [
            id,
            status,
          ]);
          if (status === 'DISABLED') {
            await endAllSessions(client, id);
            // A driver goes offline in each company they drive for (each in its own scope).
            const [user] = await findUsers(client, { id });
            for (const m of user!.memberships.filter((x) => x.role === 'DRIVER')) {
              await setScope(client, { companyId: m.companyId });
              await client.query(
                `UPDATE drivers SET availability = 'OFFLINE' WHERE user_id = $1 AND company_id = $2`,
                [id, m.companyId],
              );
            }
            await setScope(client, {});
          }
          await audit(
            client,
            actorUserId,
            status === 'DISABLED' ? 'user.deactivated' : 'user.reactivated',
            { type: 'user', id },
            {},
            ctx,
          );
        }
        return userDetail(client, id);
      });
    },

    /** FR-ADM-05 "reset sessions": signs the person out everywhere; the account stays active. */
    async revokeSessions(actorUserId: string, id: string, ctx: Ctx = {}) {
      refuseSelf(actorUserId, id, 'end the sessions of');
      return tx(async (client) => {
        const { rows } = await client.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [id]);
        if (!rows[0]) throw notFound();
        const revoked = await client.query(
          `SELECT count(*)::int AS n FROM refresh_tokens
           WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()`,
          [id],
        );
        await endAllSessions(client, id);
        await audit(
          client,
          actorUserId,
          'user.sessions_revoked',
          { type: 'user', id },
          { sessions: revoked.rows[0].n },
          ctx,
        );
        return userDetail(client, id);
      });
    },

    /** FR-ADM-07: every setting with its value (stored or default), who changed it and when. */
    async getConfig() {
      const { rows } = await pool.query<{
        key: string;
        value: unknown;
        updated_at: Date;
        full_name: string | null;
      }>(
        `SELECT p.key, p.value, p.updated_at, u.full_name
         FROM platform_config p LEFT JOIN users u ON u.id = p.updated_by`,
      );
      const stored = new Map(rows.map((r) => [r.key, r]));
      return CONFIG_KEYS.map((key) => {
        const row = stored.get(key);
        const parsed = row ? CONFIG[key].schema.safeParse(row.value) : null;
        return {
          key,
          label: CONFIG[key].label,
          value: parsed?.success ? parsed.data : CONFIG[key].default,
          isDefault: !parsed?.success,
          updatedAt: row?.updated_at.toISOString() ?? null,
          updatedBy: row?.full_name ? { fullName: row.full_name } : null,
        };
      });
    },

    /** Changes the settings sent; records each change (old and new values) in one audit entry. */
    async updateConfig(actorUserId: string, input: Partial<ConfigValues>, ctx: Ctx = {}) {
      const current = new Map((await this.getConfig()).map((c) => [c.key, c.value]));
      await tx(async (client) => {
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of CONFIG_KEYS) {
          const value = input[key as ConfigKey];
          if (value === undefined) continue;
          if (JSON.stringify(value) === JSON.stringify(current.get(key))) continue;
          await client.query(
            `INSERT INTO platform_config (key, value, updated_by, updated_at)
             VALUES ($1, $2::jsonb, $3, now())
             ON CONFLICT (key) DO UPDATE
               SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [key, JSON.stringify(value), actorUserId],
          );
          changes[key] = { from: current.get(key), to: value };
        }
        if (Object.keys(changes).length) {
          await audit(
            client,
            actorUserId,
            'config.updated',
            { type: 'platform_config', id: Object.keys(changes).join(',') },
            { changes },
            ctx,
          );
        }
      });
      return this.getConfig();
    },

    /**
     * FR-ADM-08: the audit log, newest first, 50 at a time. `cursor` is the last entry of the
     * previous page; the response says where the next one starts.
     */
    async auditLogs(filter: {
      action?: string;
      actor?: string;
      companyId?: string;
      from?: Date;
      to?: Date;
      cursor?: { at: string; id: string };
    }) {
      const { rows } = await pool.query<{ list: AuditEntryView[] }>(
        'SELECT gaarsi_admin_audit_logs($1, $2, $3, $4, $5, $6, $7, $8) AS list',
        [
          filter.action ?? null,
          literal(filter.actor),
          filter.companyId ?? null,
          filter.from ?? null,
          filter.to ?? null,
          filter.cursor?.at ?? null,
          filter.cursor?.id ?? null,
          PAGE + 1,
        ],
      );
      const list = rows[0]!.list;
      const page = list.slice(0, PAGE);
      const last = page[page.length - 1];
      return {
        data: page,
        nextCursor:
          list.length > PAGE && last
            ? Buffer.from(JSON.stringify({ at: last.createdAt, id: last.id })).toString('base64url')
            : null,
        actions: AUDIT_ACTIONS,
      };
    },
  };
}

export type PlatformService = ReturnType<typeof createPlatformService>;
