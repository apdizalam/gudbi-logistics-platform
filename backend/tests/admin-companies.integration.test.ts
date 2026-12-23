// Super Admin company approval and suspension (task 57: FR-ADM-02 to 04) through the real HTTP
// endpoints against gaarsi_test.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createCompanyService } from '../src/modules/company/company.service.js';
import { createDriversService } from '../src/modules/company/drivers.service.js';
import { createOnboardingService } from '../src/modules/onboarding/onboarding.service.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

const tokens = createTokenService({
  accessSecret: 'test-access-secret-that-is-long-enough-123456',
  refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
});

const runId = newRunId();
let seq = 0;
const newPhone = phoneFactory('71');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const PASSWORD = 'company admin passphrase';

describe.skipIf(!url)('Super Admin company approval and suspension (integration)', () => {
  let pool: pg.Pool; // owner: fixtures and checks
  let appPool: pg.Pool; // gaarsi_app: what the API runs as
  let app: Express;
  let superAdmin: string;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    app = createApp({
      auth: createAuthService(appPool, tokens),
      company: createCompanyService(appPool),
      drivers: createDriversService(appPool),
      onboarding: createOnboardingService(appPool),
      adminPool: appPool,
      rateLimits: GENEROUS_LIMITS,
    });
    superAdmin = await newUser('SUPER_ADMIN');
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  async function newUser(platformRole = 'NONE'): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Platform Admin', $1, $2, $3) RETURNING id`,
      [newPhone(), HASH, platformRole],
    );
    return rows[0].id;
  }

  const bearer = async (userId: string) => {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    return `Bearer ${await tokens.signAccessToken({
      sub: userId,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    })}`;
  };

  const admin = async (method: 'get' | 'post', path: string, body?: object, as = superAdmin) => {
    const agent = request(app);
    const req = agent[method](`/api/v1/admin${path}`).set('Authorization', await bearer(as));
    return method === 'get' ? req : req.send(body ?? {});
  };

  /** A company applies through the public form, as in production. */
  async function apply(name = `Applicant ${runId} ${++seq}`) {
    const phone = newPhone();
    const res = await request(app)
      .post('/api/v1/companies/register')
      .send({
        company: { name, contactPhone: newPhone() },
        admin: { fullName: `Owner ${seq}`, phone, password: PASSWORD },
      });
    expect(res.status).toBe(201);
    return { id: res.body.company.id as string, name, phone };
  }

  const login = (phone: string) =>
    request(app).post('/api/v1/auth/login').send({ phone, password: PASSWORD });

  const audits = async (companyId: string) =>
    (
      await pool.query(
        `SELECT action, actor_user_id, actor_role, metadata FROM audit_logs
         WHERE company_id = $1 ORDER BY created_at`,
        [companyId],
      )
    ).rows;

  describe('GET /admin/companies', () => {
    it('lists applications first, oldest first, with the applicant; filters and searches', async () => {
      const first = await apply();
      const second = await apply();
      const res = await admin('get', '/companies?status=PENDING');
      expect(res.status).toBe(200);
      const ids = res.body.data.map((c: { id: string }) => c.id);
      expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));
      expect(res.body.data.every((c: { status: string }) => c.status === 'PENDING')).toBe(true);
      const item = res.body.data.find((c: { id: string }) => c.id === first.id);
      expect(item).toMatchObject({
        name: first.name,
        status: 'PENDING',
        admin: { phone: first.phone },
        drivers: 0,
        staff: 1,
      });

      const all = await admin('get', '/companies');
      const statuses = all.body.data.map((c: { status: string }) => c.status);
      // Applications come before every other status.
      expect(statuses.lastIndexOf('PENDING')).toBeLessThan(
        statuses.findIndex((s: string) => s !== 'PENDING'),
      );

      const byName = await admin('get', `/companies?q=${encodeURIComponent(second.name)}`);
      expect(byName.body.data.map((c: { id: string }) => c.id)).toEqual([second.id]);
      const byPhone = await admin('get', `/companies?q=${encodeURIComponent(first.phone)}`);
      expect(byPhone.body.data.map((c: { id: string }) => c.id)).toEqual([first.id]);
      // A LIKE wildcard is matched literally.
      expect((await admin('get', '/companies?q=%25')).body.data).toEqual([]);
    });

    it('validates the filter (400)', async () => {
      expect((await admin('get', '/companies?status=DELETED')).status).toBe(400);
      expect((await admin('get', '/companies?companyId=x')).status).toBe(400);
    });
  });

  describe('GET /admin/companies/:id', () => {
    it('shows the company, its applicant, members and history', async () => {
      const c = await apply();
      const res = await admin('get', `/companies/${c.id}`);
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({
        id: c.id,
        status: 'PENDING',
        admin: { phone: c.phone },
        members: { admins: 1, staff: 0, drivers: 0 },
        approvedBy: null,
      });
      expect(res.body.company.history.map((h: { action: string }) => h.action)).toEqual([
        'company.registered',
      ]);
    });

    it('answers 404 for unknown and malformed ids', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'nope']) {
        expect((await admin('get', `/companies/${id}`)).status, id).toBe(404);
      }
    });
  });

  describe('approve and reject (FR-ADM-03)', () => {
    it('approving activates the company, records who and when, and lets its admin in', async () => {
      const c = await apply();
      expect((await login(c.phone)).body.error.code).toBe('COMPANY_SUSPENDED');

      const res = await admin('post', `/companies/${c.id}/approve`);
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({ status: 'ACTIVE', statusReason: null });
      expect(res.body.company.approvedAt).toBeTruthy();
      expect(res.body.company.history[0]).toMatchObject({
        action: 'company.approved',
        actor: { role: 'SUPER_ADMIN' },
      });
      const { rows } = await pool.query(
        `SELECT approved_by, (SELECT count(*)::int FROM company_settings WHERE company_id = $1) AS s
         FROM companies WHERE id = $1`,
        [c.id],
      );
      expect(rows[0]).toEqual({ approved_by: superAdmin, s: 1 });
      const [, approved] = await audits(c.id);
      expect(approved).toMatchObject({
        action: 'company.approved',
        actor_user_id: superAdmin,
        actor_role: 'SUPER_ADMIN',
        metadata: { from: 'PENDING' },
      });

      const signIn = await login(c.phone);
      expect(signIn.status).toBe(200);
      const settings = await request(app)
        .get('/api/v1/company/settings')
        .set('Authorization', `Bearer ${signIn.body.accessToken}`);
      expect(settings.status).toBe(200);
    });

    it('rejecting needs a reason, which the applicant is shown at sign-in', async () => {
      const c = await apply();
      for (const body of [{}, { reason: ' ' }, { reason: 'ok', extra: 1 }]) {
        expect((await admin('post', `/companies/${c.id}/reject`, body)).status).toBe(400);
      }
      const reason = 'We could not verify the business licence.';
      const res = await admin('post', `/companies/${c.id}/reject`, { reason });
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({ status: 'REJECTED', statusReason: reason });
      expect(res.body.company.history[0]).toMatchObject({ action: 'company.rejected', reason });

      const signIn = await login(c.phone);
      expect(signIn.status).toBe(403);
      expect(signIn.body.error.details).toEqual({ companyStatus: 'REJECTED', reason });
    });

    it('refuses actions the status does not allow (409), changing nothing', async () => {
      const c = await apply();
      expect(
        (await admin('post', `/companies/${c.id}/suspend`, { reason: 'Too early' })).status,
      ).toBe(409);
      expect((await admin('post', `/companies/${c.id}/activate`)).status).toBe(409);
      await admin('post', `/companies/${c.id}/approve`);
      const again = await admin('post', `/companies/${c.id}/approve`);
      expect(again.status).toBe(409);
      expect(again.body.error).toMatchObject({
        code: 'INVALID_TRANSITION',
        details: { status: 'ACTIVE' },
      });
      expect(
        (await admin('post', `/companies/${c.id}/reject`, { reason: 'Too late' })).status,
      ).toBe(409);
      expect((await audits(c.id)).map((a) => a.action)).toEqual([
        'company.registered',
        'company.approved',
      ]);
    });

    it('approving and activating take no body; unknown ids are 404', async () => {
      const c = await apply();
      expect((await admin('post', `/companies/${c.id}/approve`, { status: 'ACTIVE' })).status).toBe(
        400,
      );
      expect(
        (await admin('post', '/companies/00000000-0000-4000-8000-000000000000/approve')).status,
      ).toBe(404);
    });
  });

  describe('suspend and reactivate (FR-ADM-04)', () => {
    it('suspending ends every session at once and blocks sign-in until reactivated', async () => {
      const c = await apply();
      await admin('post', `/companies/${c.id}/approve`);
      const session = await login(c.phone);
      const auth = { Authorization: `Bearer ${session.body.accessToken}` };
      const driver = await request(app)
        .post('/api/v1/company/drivers')
        .set(auth)
        .send({ fullName: 'Suspended Driver', phone: newPhone(), vehicleType: 'Motorbike' });
      expect(driver.status).toBe(201);
      await pool.query(`UPDATE drivers SET availability = 'ONLINE' WHERE company_id = $1`, [c.id]);

      const reason = 'Unpaid platform fees';
      const res = await admin('post', `/companies/${c.id}/suspend`, { reason });
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({ status: 'SUSPENDED', statusReason: reason });

      // The open session is over: access token, refresh token and new sign-ins all refused.
      expect((await request(app).get('/api/v1/company/settings').set(auth)).status).toBe(401);
      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.body.refreshToken });
      expect(refresh.status).toBe(401);
      const signIn = await login(c.phone);
      expect(signIn.status).toBe(403);
      expect(signIn.body.error.details).toEqual({ companyStatus: 'SUSPENDED', reason });
      const { rows } = await pool.query(
        `SELECT DISTINCT availability FROM drivers WHERE company_id = $1`,
        [c.id],
      );
      expect(rows).toEqual([{ availability: 'OFFLINE' }]);

      const back = await admin('post', `/companies/${c.id}/activate`);
      expect(back.body.company).toMatchObject({ status: 'ACTIVE', statusReason: null });
      expect((await login(c.phone)).status).toBe(200);
      expect(back.body.company.history.map((h: { action: string }) => h.action)).toEqual([
        'company.activated',
        'company.suspended',
        'company.approved',
        'company.registered',
      ]);
    });

    it('suspending one company leaves other companies signed in', async () => {
      const [x, y] = [await apply(), await apply()];
      await admin('post', `/companies/${x.id}/approve`);
      await admin('post', `/companies/${y.id}/approve`);
      const ySession = await login(y.phone);
      await admin('post', `/companies/${x.id}/suspend`, { reason: 'Investigation' });
      const res = await request(app)
        .get('/api/v1/company/settings')
        .set('Authorization', `Bearer ${ySession.body.accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.company.id).toBe(y.id);
    });
  });

  it('every company route is Super Admin only: company roles get 403 and change nothing', async () => {
    const c = await apply();
    const companyAdmin = (
      await pool.query(`SELECT user_id FROM company_members WHERE company_id = $1`, [c.id])
    ).rows[0].user_id;
    const customer = await newUser('CUSTOMER');
    for (const who of [companyAdmin, customer]) {
      expect((await admin('get', '/companies', undefined, who)).status).toBe(403);
      expect((await admin('get', `/companies/${c.id}`, undefined, who)).status).toBe(403);
      expect((await admin('post', `/companies/${c.id}/approve`, {}, who)).status).toBe(403);
    }
    const { rows } = await pool.query(`SELECT status FROM companies WHERE id = $1`, [c.id]);
    expect(rows[0].status).toBe('PENDING');
  });
});
