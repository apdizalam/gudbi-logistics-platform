// Database permissions for the runtime role gaarsi_app (task 58: SEC-09 and least privilege).
// Connects as gaarsi_app itself and tries what an attacker with the app's credentials would try.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { recordAudit } from '../src/modules/audit/audit.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createCompanyService } from '../src/modules/company/company.service.js';
import { createDriversService } from '../src/modules/company/drivers.service.js';
import { createOnboardingService } from '../src/modules/onboarding/onboarding.service.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const ownerUrl = process.env.TEST_DATABASE_URL;
const appUrl = process.env.TEST_APP_DATABASE_URL;

const runId = newRunId();
const newPhone = phoneFactory('67');

/** Runs a statement as the given pool and returns the SQLSTATE it fails with (or 'ok'). */
async function sqlState(pool: pg.Pool, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await pool.query(sql, params);
    return 'ok';
  } catch (err) {
    return (err as { code?: string }).code ?? 'unknown';
  }
}

describe.skipIf(!ownerUrl)('database permissions of the app role gaarsi_app (integration)', () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let auditId: string;

  beforeAll(async () => {
    // Not skipped when missing: a silent skip would hide that the role was never set up.
    if (!appUrl) {
      throw new Error(
        'TEST_APP_DATABASE_URL is not set. Run node scripts/setup-local-db.mjs to create gaarsi_app.',
      );
    }
    await migrate(ownerUrl!, 'up');
    owner = createPool(ownerUrl!);
    app = createPool(appUrl);
    await recordAudit(app, {
      action: 'auth.login',
      actor: null,
      metadata: { test: 'db-permissions', run: runId },
    });
    const { rows } = await owner.query(
      `SELECT id FROM audit_logs WHERE metadata->>'test' = 'db-permissions' AND metadata->>'run' = $1`,
      [String(runId)],
    );
    auditId = rows[0].id;
  });
  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  it('connects as gaarsi_app: not a superuser, cannot create roles or databases, owns no tables', async () => {
    const { rows } = await app.query(
      `SELECT current_user AS who, r.rolsuper, r.rolcreaterole, r.rolcreatedb,
              (SELECT count(*)::int FROM pg_tables WHERE tableowner = current_user) AS owned
       FROM pg_roles r WHERE r.rolname = current_user`,
    );
    expect(rows[0]).toEqual({
      who: 'gaarsi_app',
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      owned: 0,
    });
  });

  describe('audit_logs is append-only for the app', () => {
    it('can add audit entries (reading them is limited to the tenant by RLS, task 59)', async () => {
      // The entry added in beforeAll exists (checked as the owner)...
      const { rows } = await owner.query(`SELECT action FROM audit_logs WHERE id = $1`, [auditId]);
      expect(rows[0].action).toBe('auth.login');
      // ...and a platform entry (no company) is not readable by the app role.
      const seen = await app.query(`SELECT action FROM audit_logs WHERE id = $1`, [auditId]);
      expect(seen.rows).toEqual([]);
    });

    it.each([
      ['UPDATE', `UPDATE audit_logs SET action = 'auth.logout' WHERE id = $1`, true],
      ['DELETE', `DELETE FROM audit_logs WHERE id = $1`, true],
      ['TRUNCATE', `TRUNCATE audit_logs`, false],
      ['disable its triggers', `ALTER TABLE audit_logs DISABLE TRIGGER ALL`, false],
      ['drop it', `DROP TABLE audit_logs`, false],
    ])('cannot %s (permission denied)', async (_label, sql, withId) => {
      // 42501 = insufficient_privilege; 42501 is also what non-owners get for ALTER/DROP.
      expect(await sqlState(app, sql, withId ? [auditId] : [])).toBe('42501');
    });

    it('is still blocked for the table owner by the append-only triggers', async () => {
      // 23001 = restrict_violation, raised by gaarsi_append_only().
      expect(
        await sqlState(owner, `UPDATE audit_logs SET action = 'auth.logout' WHERE id = $1`, [
          auditId,
        ]),
      ).toBe('23001');
      expect(await sqlState(owner, `DELETE FROM audit_logs WHERE id = $1`, [auditId])).toBe(
        '23001',
      );
    });

    it('the entry is unchanged after every attempt', async () => {
      const { rows } = await owner.query(`SELECT action FROM audit_logs WHERE id = $1`, [auditId]);
      expect(rows[0].action).toBe('auth.login');
    });
  });

  it('cannot delete rows from any table (accounts change status instead)', async () => {
    for (const table of [
      'users',
      'companies',
      'company_members',
      'company_settings',
      'drivers',
      'refresh_tokens',
    ]) {
      expect(await sqlState(app, `DELETE FROM ${table} WHERE false`), table).toBe('42501');
    }
  });

  it('cannot read or change the migration history or create tables', async () => {
    expect(await sqlState(app, `SELECT * FROM pgmigrations`)).toBe('42501');
    expect(await sqlState(app, `CREATE TABLE gaarsi_app_probe (id int)`)).toBe('42501');
  });

  it('has privileges on every application table (catches a migration that forgets its grants)', async () => {
    const { rows } = await owner.query<{ table: string; can_read: boolean }>(
      `SELECT tablename AS table, has_table_privilege('gaarsi_app', format('public.%I', tablename), 'SELECT') AS can_read
       FROM pg_tables
       WHERE schemaname = 'public' AND tablename NOT IN ('pgmigrations', 'spatial_ref_sys')`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(7);
    expect(rows.filter((r) => !r.can_read).map((r) => r.table)).toEqual([]);
  });

  it('is enough to run every current feature (ready for the switch in task 59)', async () => {
    const tokens = createTokenService({
      accessSecret: 'test-access-secret-that-is-long-enough-123456',
      refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
    });
    const server = createApp({
      auth: createAuthService(app, tokens),
      company: createCompanyService(app),
      drivers: createDriversService(app),
      onboarding: createOnboardingService(app),
      adminPool: app,
      rateLimits: GENEROUS_LIMITS,
    });
    const password = 'app role passphrase';

    // Customer: register, login, refresh, profile, change password, logout.
    const phone = newPhone();
    await request(server)
      .post('/api/v1/auth/register')
      .send({ fullName: 'App Role', phone, password })
      .expect(201);
    const login = await request(server).post('/api/v1/auth/login').send({ phone, password });
    expect(login.status).toBe(200);
    const refreshed = await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    await request(server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .expect(200);
    const changed = await request(server)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .send({ currentPassword: password, newPassword: 'app role passphrase 2' });
    expect(changed.status).toBe(200);
    await request(server)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: changed.body.refreshToken })
      .expect(204);

    // Company: apply, approve (as the owner, until the admin routes exist), create a driver.
    const adminPhone = newPhone();
    const applied = await request(server)
      .post('/api/v1/companies/register')
      .send({
        company: { name: `App Role Co ${runId}` },
        admin: { fullName: 'Admin', phone: adminPhone, password },
      });
    expect(applied.status).toBe(201);
    const approver = await owner.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Approver', $1, '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash', 'SUPER_ADMIN') RETURNING id`,
      [newPhone()],
    );
    await owner.query(
      `UPDATE companies SET status = 'ACTIVE', approved_by = $2, approved_at = now() WHERE id = $1`,
      [applied.body.company.id, approver.rows[0].id],
    );
    const admin = await request(server)
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password });
    expect(admin.status).toBe(200);
    const driver = await request(server)
      .post('/api/v1/company/drivers')
      .set('Authorization', `Bearer ${admin.body.accessToken}`)
      .send({ fullName: 'Driver', phone: newPhone(), vehicleType: 'Motorbike' });
    expect(driver.status).toBe(201);
    await request(server)
      .get('/api/v1/company/settings')
      .set('Authorization', `Bearer ${admin.body.accessToken}`)
      .expect(200);
  });
});
