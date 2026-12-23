// Super Admin users, statistics, configuration and audit logs (task 58: FR-ADM-05 to 08)
// through the real HTTP endpoints against gaarsi_test.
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
const newPhone = phoneFactory('72');
const PASSWORD = 'platform user passphrase';

describe.skipIf(!url)('Super Admin users, statistics, configuration, audit (integration)', () => {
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
    superAdmin = await insertUser('SUPER_ADMIN', 'Platform Admin');
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
  async function insertUser(platformRole: string, fullName: string): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [fullName, newPhone(), HASH, platformRole],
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

  const admin = async (
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    as = superAdmin,
  ) => {
    const agent = request(app);
    const req = agent[method](`/api/v1/admin${path}`).set('Authorization', await bearer(as));
    return method === 'get' ? req : req.send(body ?? {});
  };

  /** A customer who registers and signs in, as in production. */
  async function customer(fullName = `Customer ${runId} ${++seq}`) {
    const phone = newPhone();
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName, phone, password: PASSWORD });
    expect(reg.status).toBe(201);
    return { id: reg.body.user.id as string, phone, fullName, session: reg.body };
  }

  /** A company with an admin and a driver, approved by the Super Admin. */
  async function companyWithDriver() {
    const adminPhone = newPhone();
    const applied = await request(app)
      .post('/api/v1/companies/register')
      .send({
        company: { name: `Platform Co ${runId} ${++seq}` },
        admin: { fullName: `Owner ${seq}`, phone: adminPhone, password: PASSWORD },
      });
    const companyId = applied.body.company.id as string;
    await admin('post', `/companies/${companyId}/approve`);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: adminPhone, password: PASSWORD });
    const driverPhone = newPhone();
    const created = await request(app)
      .post('/api/v1/company/drivers')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ fullName: `Driver ${runId} ${seq}`, phone: driverPhone, vehicleType: 'Motorbike' });
    return { companyId, driverUserId: created.body.driver.userId as string, driverPhone };
  }

  describe('users (FR-ADM-05)', () => {
    it('searches by name or phone and filters by role and status, with memberships', async () => {
      const c = await customer();
      const { companyId, driverUserId, driverPhone } = await companyWithDriver();

      const byName = await admin('get', `/users?q=${encodeURIComponent(c.fullName)}`);
      expect(byName.status).toBe(200);
      expect(byName.body.data).toHaveLength(1);
      expect(byName.body.data[0]).toMatchObject({
        id: c.id,
        platformRole: 'CUSTOMER',
        status: 'ACTIVE',
        memberships: [],
      });
      expect(byName.body.data[0].lastSignInAt).toBeNull();

      const driver = await admin('get', `/users?q=${encodeURIComponent(driverPhone)}&role=DRIVER`);
      expect(driver.body.data).toHaveLength(1);
      expect(driver.body.data[0]).toMatchObject({
        id: driverUserId,
        mustChangePassword: true,
        memberships: [{ companyId, role: 'DRIVER', status: 'ACTIVE', companyStatus: 'ACTIVE' }],
      });
      const notCustomers = await admin(
        'get',
        `/users?q=${encodeURIComponent(driverPhone)}&role=CUSTOMER`,
      );
      expect(notCustomers.body.data).toEqual([]);
      // A LIKE wildcard is matched literally.
      expect((await admin('get', '/users?q=%25%25%25')).body.data).toEqual([]);
      for (const bad of ['role=BOSS', 'status=GONE', 'companyId=x']) {
        expect((await admin('get', `/users?${bad}`)).status, bad).toBe(400);
      }
    });

    it('shows one person with their active sessions and last sign-in', async () => {
      const c = await customer();
      await request(app).post('/api/v1/auth/login').send({ phone: c.phone, password: PASSWORD });
      const res = await admin('get', `/users/${c.id}`);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: c.id, activeSessions: 2 });
      expect(res.body.user.lastSignInAt).toBeTruthy();
      for (const id of ['00000000-0000-4000-8000-000000000000', 'nope']) {
        expect((await admin('get', `/users/${id}`)).status, id).toBe(404);
      }
    });

    it('deactivating ends every session and blocks sign-in; reactivating restores it', async () => {
      const c = await customer();
      const res = await admin('patch', `/users/${c.id}`, { status: 'DISABLED' });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ status: 'DISABLED', activeSessions: 0 });
      const me = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${c.session.accessToken}`);
      expect(me.status).toBe(401);
      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: c.session.refreshToken });
      expect(refresh.status).toBe(401);
      const signIn = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: c.phone, password: PASSWORD });
      expect(signIn.status).toBe(401);

      const back = await admin('patch', `/users/${c.id}`, { status: 'ACTIVE' });
      expect(back.body.user.status).toBe('ACTIVE');
      const again = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: c.phone, password: PASSWORD });
      expect(again.status).toBe(200);

      const { rows } = await pool.query(
        `SELECT action, actor_user_id, actor_role, company_id FROM audit_logs
         WHERE target_id = $1 AND action LIKE 'user.%' ORDER BY created_at`,
        [c.id],
      );
      expect(rows).toEqual([
        {
          action: 'user.deactivated',
          actor_user_id: superAdmin,
          actor_role: 'SUPER_ADMIN',
          company_id: null,
        },
        {
          action: 'user.reactivated',
          actor_user_id: superAdmin,
          actor_role: 'SUPER_ADMIN',
          company_id: null,
        },
      ]);
    });

    it('deactivating a driver takes them offline in their company', async () => {
      const { companyId, driverUserId } = await companyWithDriver();
      await pool.query(`UPDATE drivers SET availability = 'ONLINE' WHERE user_id = $1`, [
        driverUserId,
      ]);
      await admin('patch', `/users/${driverUserId}`, { status: 'DISABLED' });
      const { rows } = await pool.query(
        `SELECT availability FROM drivers WHERE user_id = $1 AND company_id = $2`,
        [driverUserId, companyId],
      );
      expect(rows).toEqual([{ availability: 'OFFLINE' }]);
    });

    it('ending sessions signs the person out everywhere but keeps the account', async () => {
      const c = await customer();
      const res = await admin('post', `/users/${c.id}/revoke-sessions`);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ status: 'ACTIVE', activeSessions: 0 });
      const me = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${c.session.accessToken}`);
      expect(me.status).toBe(401);
      const signIn = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: c.phone, password: PASSWORD });
      expect(signIn.status).toBe(200);
      const { rows } = await pool.query(
        `SELECT metadata FROM audit_logs WHERE action = 'user.sessions_revoked' AND target_id = $1`,
        [c.id],
      );
      expect(rows).toEqual([{ metadata: { sessions: 1 } }]);
    });

    it('a Super Admin cannot deactivate themself or end their own sessions (409)', async () => {
      const self = await admin('patch', `/users/${superAdmin}`, { status: 'DISABLED' });
      expect(self.status).toBe(409);
      expect(self.body.error.code).toBe('CANNOT_CHANGE_SELF');
      expect((await admin('post', `/users/${superAdmin}/revoke-sessions`)).status).toBe(409);
      expect(
        (await admin('patch', `/users/${superAdmin}`, { status: 'DISABLED', role: 'X' })).status,
      ).toBe(400);
    });
  });

  describe('statistics (FR-ADM-06)', () => {
    it('reports counts, and says plainly what is not recorded yet', async () => {
      const res = await admin('get', '/stats');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ deliveriesPerDay: null, aiUsage: null });
      expect(res.body.drivers.total).toBeGreaterThan(0);
    });
  });

  describe('configuration (FR-ADM-07)', () => {
    it('lists every setting with its default, saves changes and audits old and new values', async () => {
      const before = await admin('get', '/config');
      expect(before.status).toBe(200);
      const keys = before.body.data.map((c: { key: string }) => c.key);
      expect(keys).toEqual([
        'ai.enabled',
        'ai.dailyLimitPerUser',
        'ai.dailyLimitPlatform',
        'serviceArea',
        'features.openPool',
        'features.partnerApi',
      ]);
      const limit = before.body.data.find((c: { key: string }) => c.key === 'ai.dailyLimitPerUser');
      const next = limit.value + 1;

      const res = await admin('patch', '/config', {
        'ai.dailyLimitPerUser': next,
        serviceArea: { south: 9, west: 43, north: 10.5, east: 46 },
      });
      expect(res.status).toBe(200);
      const saved = Object.fromEntries(
        res.body.data.map((c: { key: string; value: unknown }) => [c.key, c]),
      );
      expect(saved['ai.dailyLimitPerUser']).toMatchObject({
        value: next,
        isDefault: false,
        updatedBy: { fullName: 'Platform Admin' },
      });
      expect(saved.serviceArea.value).toEqual({ south: 9, west: 43, north: 10.5, east: 46 });

      const { rows } = await pool.query(
        `SELECT metadata FROM audit_logs WHERE action = 'config.updated' AND actor_user_id = $1
         ORDER BY created_at DESC LIMIT 1`,
        [superAdmin],
      );
      expect(rows[0].metadata.changes['ai.dailyLimitPerUser']).toEqual({
        from: limit.value,
        to: next,
      });
    });

    it('refuses unknown keys and invalid values (400), changing nothing', async () => {
      for (const bad of [
        {},
        { 'ai.secretKey': 'x' },
        { 'ai.enabled': 'yes' },
        { 'ai.dailyLimitPerUser': -1 },
        { 'ai.dailyLimitPerUser': 1.5 },
        { serviceArea: { south: 11, west: 43, north: 10, east: 46 } },
        { serviceArea: { south: 9, west: 43, north: 10 } },
      ]) {
        expect((await admin('patch', '/config', bad)).status, JSON.stringify(bad)).toBe(400);
      }
    });
  });

  describe('audit logs (FR-ADM-08)', () => {
    it('shows every company’s entries newest first, filtered by action, actor, company and date', async () => {
      const { companyId } = await companyWithDriver();
      const all = await admin('get', `/audit-logs?companyId=${companyId}`);
      expect(all.status).toBe(200);
      const actions = all.body.data.map((e: { action: string }) => e.action);
      // Sign-ins are platform events (no company); the company's own entries are these.
      expect(actions).toEqual(['driver.created', 'company.approved', 'company.registered']);
      expect(all.body.data[0].company).toMatchObject({ id: companyId });
      expect(all.body.actions['company.approved']).toBeTruthy();

      const group = await admin('get', `/audit-logs?companyId=${companyId}&action=company`);
      expect(group.body.data.map((e: { action: string }) => e.action)).toEqual([
        'company.approved',
        'company.registered',
      ]);
      const byActor = await admin(
        'get',
        `/audit-logs?companyId=${companyId}&actor=${encodeURIComponent('Platform Admin')}`,
      );
      expect(byActor.body.data.map((e: { action: string }) => e.action)).toEqual([
        'company.approved',
      ]);
      expect(byActor.body.data[0].actor).toMatchObject({
        id: superAdmin,
        fullName: 'Platform Admin',
      });

      const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
      const dated = await admin(
        'get',
        `/audit-logs?companyId=${companyId}&from=${today}&to=${today}`,
      );
      expect(dated.body.data).toHaveLength(3);
      const old = await admin('get', `/audit-logs?companyId=${companyId}&to=2020-01-01`);
      expect(old.body.data).toEqual([]);
    });

    it('pages through 50 at a time with a cursor', async () => {
      const someone = await customer();
      // 55 sign-ins by one person.
      for (let i = 0; i < 55; i++) {
        await pool.query(
          `INSERT INTO audit_logs (actor_user_id, actor_role, action, created_at)
           VALUES ($1, 'CUSTOMER', 'auth.login', now() - make_interval(secs => $2))`,
          [someone.id, i],
        );
      }
      const actor = encodeURIComponent(someone.phone);
      const first = await admin('get', `/audit-logs?actor=${actor}&action=auth.login`);
      expect(first.body.data).toHaveLength(50);
      expect(first.body.nextCursor).toBeTruthy();
      const second = await admin(
        'get',
        `/audit-logs?actor=${actor}&action=auth.login&cursor=${first.body.nextCursor}`,
      );
      expect(second.body.data).toHaveLength(5);
      expect(second.body.nextCursor).toBeNull();
      const ids = new Set(
        [...first.body.data, ...second.body.data].map((e: { id: string }) => e.id),
      );
      expect(ids.size).toBe(55);
    });

    it('validates the filters (400)', async () => {
      for (const bad of [
        'action=DROP TABLE',
        'companyId=x',
        'from=yesterday',
        'from=2026-12-10&to=2026-12-01',
        'cursor=not-a-cursor',
        'limit=1000',
      ]) {
        expect((await admin('get', `/audit-logs?${bad}`)).status, bad).toBe(400);
      }
    });
  });

  it('every route is Super Admin only: a customer gets 403 and changes nothing', async () => {
    const c = await customer();
    const other = await customer();
    for (const [method, path] of [
      ['get', '/users'],
      ['get', `/users/${other.id}`],
      ['patch', `/users/${other.id}`],
      ['post', `/users/${other.id}/revoke-sessions`],
      ['get', '/config'],
      ['patch', '/config'],
      ['get', '/audit-logs'],
    ] as const) {
      const res = await admin(method, path, { status: 'DISABLED', 'ai.enabled': true }, c.id);
      expect(res.status, `${method} ${path}`).toBe(403);
    }
    const { rows } = await pool.query(`SELECT status FROM users WHERE id = $1`, [other.id]);
    expect(rows[0].status).toBe('ACTIVE');
  });
});
