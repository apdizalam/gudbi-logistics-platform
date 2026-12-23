// Driver accounts and first-login password (task 55: FR-AUTH-03, FR-AUTH-06) through the real
// HTTP endpoints against gaarsi_test.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createCompanyService } from '../src/modules/company/company.service.js';
import { createDriversService } from '../src/modules/company/drivers.service.js';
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
const newPhone = phoneFactory('62');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const TEMP_PASSWORD =
  /^[A-HJ-NP-Za-hj-np-z2-9]{4}-[A-HJ-NP-Za-hj-np-z2-9]{4}-[A-HJ-NP-Za-hj-np-z2-9]{4}$/;

describe.skipIf(!url)('driver accounts and first-login password (integration)', () => {
  let pool: pg.Pool; // owner: fixtures and checks
  let appPool: pg.Pool; // gaarsi_app: what the API runs as
  let app: Express;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    app = createApp({
      auth: createAuthService(appPool, tokens),
      company: createCompanyService(appPool),
      drivers: createDriversService(appPool),
      rateLimits: GENEROUS_LIMITS,
    });
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  async function newUser(platformRole = 'NONE'): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Driver Test', $1, $2, $3) RETURNING id`,
      [newPhone(), HASH, platformRole],
    );
    return rows[0].id;
  }

  async function newCompany(status = 'ACTIVE'): Promise<string> {
    const approver = await newUser('SUPER_ADMIN');
    const approved = status === 'ACTIVE' || status === 'SUSPENDED';
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        `Fleet ${++seq}`,
        `fleet-${runId}-${seq}`,
        status,
        approved ? approver : null,
        approved ? new Date() : null,
      ],
    );
    return rows[0].id;
  }

  async function companyUser(companyId: string, role: string): Promise<string> {
    const userId = await newUser();
    await pool.query(
      `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`,
      [companyId, userId, role],
    );
    return userId;
  }

  const bearer = async (userId: string) => {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    const t = await tokens.signAccessToken({
      sub: userId,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    });
    return `Bearer ${t}`;
  };

  const driverBody = (overrides: Record<string, unknown> = {}) => ({
    fullName: 'Abdirahman Yusuf',
    phone: newPhone(),
    vehicleType: 'Motorbike',
    plateNumber: 'BRM 1234',
    ...overrides,
  });

  const createDriver = async (adminId: string, body = driverBody()) =>
    request(app)
      .post('/api/v1/company/drivers')
      .set('Authorization', await bearer(adminId))
      .send(body);

  let companyA: string;
  let adminA: string;

  beforeEach(async () => {
    companyA = await newCompany();
    adminA = await companyUser(companyA, 'COMPANY_ADMIN');
  });

  describe('POST /company/drivers (Company Admin creates a driver)', () => {
    it('creates the account, membership and driver profile with a one-time temporary password', async () => {
      const body = driverBody();
      const res = await createDriver(adminA, body);
      expect(res.status).toBe(201);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.temporaryPassword).toMatch(TEMP_PASSWORD);
      const days = (Date.parse(res.body.temporaryPasswordExpiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThanOrEqual(7);
      expect(res.body.driver).toMatchObject({
        fullName: body.fullName,
        phone: body.phone,
        vehicleType: 'Motorbike',
        plateNumber: 'BRM 1234',
        availability: 'OFFLINE',
        membershipStatus: 'ACTIVE',
        awaitingFirstLogin: true,
      });

      const { rows } = await pool.query(
        `SELECT u.platform_role, u.must_change_password, u.password_hash, m.role, m.company_id
         FROM users u JOIN company_members m ON m.user_id = u.id WHERE u.id = $1`,
        [res.body.driver.userId],
      );
      expect(rows[0]).toMatchObject({
        platform_role: 'NONE',
        must_change_password: true,
        role: 'DRIVER',
        company_id: companyA,
      });
      expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
      expect(rows[0].password_hash).not.toContain(res.body.temporaryPassword);

      const audit = await pool.query(
        `SELECT actor_user_id, company_id FROM audit_logs
         WHERE action = 'driver.created' AND target_id = $1`,
        [res.body.driver.id],
      );
      expect(audit.rows[0]).toEqual({ actor_user_id: adminA, company_id: companyA });
    });

    it('cannot create a driver in another company: companyId in the body is rejected', async () => {
      const companyB = await newCompany();
      const res = await createDriver(adminA, driverBody({ companyId: companyB }));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM drivers WHERE company_id = $1`,
        [companyB],
      );
      expect(rows[0].n).toBe(0);
    });

    it('rejects a phone that already has an account (409) and leaves nothing behind', async () => {
      const existing = await newUser('CUSTOMER');
      const { rows } = await pool.query(`SELECT phone FROM users WHERE id = $1`, [existing]);
      const res = await createDriver(adminA, driverBody({ phone: rows[0].phone }));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PHONE_IN_USE');
      const members = await pool.query(
        `SELECT count(*)::int AS n FROM company_members WHERE user_id = $1`,
        [existing],
      );
      expect(members.rows[0].n).toBe(0);
    });

    it('validates the input (400)', async () => {
      for (const body of [
        driverBody({ vehicleType: undefined }),
        driverBody({ phone: '0634000000' }),
        driverBody({ fullName: '' }),
      ]) {
        const res = await createDriver(adminA, body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('is for Company Admins only: staff, drivers and customers get 403', async () => {
      const staff = await companyUser(companyA, 'COMPANY_STAFF');
      const driver = await companyUser(companyA, 'DRIVER');
      const customer = await newUser('CUSTOMER');
      for (const userId of [staff, driver, customer]) {
        const res = await createDriver(userId);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('is blocked for a suspended company (403 COMPANY_SUSPENDED)', async () => {
      const suspended = await newCompany('SUSPENDED');
      const admin = await companyUser(suspended, 'COMPANY_ADMIN');
      const res = await createDriver(admin);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('COMPANY_SUSPENDED');
    });
  });

  describe('GET /company/drivers', () => {
    it('lists only the caller’s company drivers, for admins and staff', async () => {
      const mine = await createDriver(adminA);
      const companyB = await newCompany();
      const adminB = await companyUser(companyB, 'COMPANY_ADMIN');
      const theirs = await createDriver(adminB);

      const staff = await companyUser(companyA, 'COMPANY_STAFF');
      for (const userId of [adminA, staff]) {
        const res = await request(app)
          .get('/api/v1/company/drivers')
          .set('Authorization', await bearer(userId));
        expect(res.status).toBe(200);
        const ids = res.body.data.map((d: { id: string }) => d.id);
        expect(ids).toContain(mine.body.driver.id);
        expect(ids).not.toContain(theirs.body.driver.id);
      }
      // Never the temporary password or its hash.
      const res = await request(app)
        .get('/api/v1/company/drivers')
        .set('Authorization', await bearer(adminA));
      expect(JSON.stringify(res.body)).not.toMatch(/argon2|temporaryPassword/);
    });

    it('is not open to drivers (403)', async () => {
      const driver = await companyUser(companyA, 'DRIVER');
      const res = await request(app)
        .get('/api/v1/company/drivers')
        .set('Authorization', await bearer(driver));
      expect(res.status).toBe(403);
    });
  });

  describe('PATCH /company/drivers/:id (edit, deactivate, reactivate)', () => {
    const patch = async (userId: string, id: string, body: object) =>
      request(app)
        .patch(`/api/v1/company/drivers/${id}`)
        .set('Authorization', await bearer(userId))
        .send(body);

    const auditCount = async (action: string, driverId: string) =>
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM audit_logs WHERE action = $1 AND target_id = $2`,
          [action, driverId],
        )
      ).rows[0].n as number;

    it('edits name, vehicle and plate, and records what changed', async () => {
      const { body } = await createDriver(adminA);
      const res = await patch(adminA, body.driver.id, {
        fullName: '  Ayaan Warsame ',
        vehicleType: 'Tuk-tuk',
        plateNumber: 'BRM 9999',
      });
      expect(res.status).toBe(200);
      expect(res.body.driver).toMatchObject({
        id: body.driver.id,
        fullName: 'Ayaan Warsame',
        phone: body.driver.phone,
        vehicleType: 'Tuk-tuk',
        plateNumber: 'BRM 9999',
        membershipStatus: 'ACTIVE',
      });
      const { rows } = await pool.query(
        `SELECT metadata, company_id, actor_user_id FROM audit_logs
         WHERE action = 'driver.updated' AND target_id = $1`,
        [body.driver.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ company_id: companyA, actor_user_id: adminA });
      expect(rows[0].metadata.fields).toEqual(['fullName', 'vehicleType', 'plateNumber']);
    });

    it('clears the plate with an empty value, and records nothing when nothing changed', async () => {
      const { body } = await createDriver(adminA);
      const cleared = await patch(adminA, body.driver.id, { plateNumber: '' });
      expect(cleared.status).toBe(200);
      expect(cleared.body.driver.plateNumber).toBeNull();
      const same = await patch(adminA, body.driver.id, { vehicleType: 'Motorbike' });
      expect(same.status).toBe(200);
      expect(await auditCount('driver.updated', body.driver.id)).toBe(1);
    });

    it('deactivating ends the driver’s sessions and company access; reactivating restores it', async () => {
      const { body } = await createDriver(adminA);
      const { phone } = body.driver;
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, password: body.temporaryPassword });
      expect(login.status).toBe(200);
      await pool.query(`UPDATE drivers SET availability = 'ONLINE' WHERE id = $1`, [
        body.driver.id,
      ]);

      const off = await patch(adminA, body.driver.id, { status: 'DISABLED' });
      expect(off.status).toBe(200);
      expect(off.body.driver).toMatchObject({
        membershipStatus: 'DISABLED',
        availability: 'OFFLINE',
      });
      expect(await auditCount('driver.deactivated', body.driver.id)).toBe(1);

      // The old access and refresh tokens stop working at once.
      const me = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`);
      expect(me.status).toBe(401);
      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: login.body.refreshToken });
      expect(refresh.status).toBe(401);
      // Still listed for the company (history stays), marked as deactivated.
      const list = await request(app)
        .get('/api/v1/company/drivers')
        .set('Authorization', await bearer(adminA));
      expect(list.body.data.find((d: { id: string }) => d.id === body.driver.id)).toMatchObject({
        membershipStatus: 'DISABLED',
      });
      // A new sign-in carries no company membership, so no driver or company route opens.
      const again = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, password: body.temporaryPassword });
      const meAgain = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${again.body.accessToken}`);
      expect(meAgain.body.memberships).toEqual([]);

      const on = await patch(adminA, body.driver.id, { status: 'ACTIVE' });
      expect(on.status).toBe(200);
      expect(on.body.driver.membershipStatus).toBe('ACTIVE');
      expect(await auditCount('driver.reactivated', body.driver.id)).toBe(1);
      const back = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, password: body.temporaryPassword });
      const meBack = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${back.body.accessToken}`);
      expect(meBack.body.memberships[0]).toMatchObject({ companyId: companyA, role: 'DRIVER' });
    });

    it('validates the input (400): unknown fields, the phone, an empty body, bad values', async () => {
      const { body } = await createDriver(adminA);
      for (const bad of [
        {},
        { phone: '+252630009999' },
        { companyId: companyA },
        { fullName: '' },
        { vehicleType: 'x' },
        { status: 'DELETED' },
      ]) {
        const res = await patch(adminA, body.driver.id, bad);
        expect(res.status, JSON.stringify(bad)).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('answers 404 for a missing driver, a malformed id, or another company’s driver', async () => {
      const companyB = await newCompany();
      const adminB = await companyUser(companyB, 'COMPANY_ADMIN');
      const theirs = await createDriver(adminB);
      for (const id of [
        '00000000-0000-4000-8000-000000000000',
        'not-a-uuid',
        theirs.body.driver.id,
      ]) {
        const res = await patch(adminA, id, { status: 'DISABLED' });
        expect(res.status, id).toBe(404);
      }
      const { rows } = await pool.query(
        `SELECT m.status FROM company_members m JOIN drivers d
           ON d.user_id = m.user_id AND d.company_id = m.company_id WHERE d.id = $1`,
        [theirs.body.driver.id],
      );
      expect(rows[0].status).toBe('ACTIVE');
    });

    it('is for Company Admins only: staff and drivers get 403', async () => {
      const { body } = await createDriver(adminA);
      const staff = await companyUser(companyA, 'COMPANY_STAFF');
      const driverUser = await companyUser(companyA, 'DRIVER');
      for (const userId of [staff, driverUser]) {
        const res = await patch(userId, body.driver.id, { status: 'DISABLED' });
        expect(res.status).toBe(403);
      }
    });
  });

  describe('first login', () => {
    let phone: string;
    let temporaryPassword: string;

    beforeEach(async () => {
      const created = await createDriver(adminA);
      phone = created.body.driver.phone;
      temporaryPassword = created.body.temporaryPassword;
    });

    const login = (password: string) =>
      request(app).post('/api/v1/auth/login').send({ phone, password });

    it('logs in with the temporary password but unlocks only GET /me and change-password', async () => {
      const res = await login(temporaryPassword);
      expect(res.status).toBe(200);
      expect(res.body.user.mustChangePassword).toBe(true);
      const auth = `Bearer ${res.body.accessToken}`;

      const me = await request(app).get('/api/v1/me').set('Authorization', auth);
      expect(me.status).toBe(200);
      expect(me.body.user.mustChangePassword).toBe(true);
      expect(me.body.memberships[0]).toMatchObject({ companyId: companyA, role: 'DRIVER' });

      // Everything else is held until the password is set (the driver cannot skip this step).
      for (const path of ['/api/v1/company/settings', '/api/v1/company/drivers']) {
        const blocked = await request(app).get(path).set('Authorization', auth);
        expect(blocked.status).toBe(403);
        expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
      }
    });

    it('sets a new password: old password and old sessions stop working', async () => {
      const first = await login(temporaryPassword);
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .send({ currentPassword: temporaryPassword, newPassword: 'my own passphrase' });
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.user.mustChangePassword).toBe(false);

      // This device carries on with the new tokens.
      const me = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${res.body.accessToken}`);
      expect(me.body.user.mustChangePassword).toBe(false);

      // The temporary session is over.
      const oldAccess = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${first.body.accessToken}`);
      expect(oldAccess.status).toBe(401);
      const oldRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.body.refreshToken });
      expect(oldRefresh.status).toBe(401);

      expect((await login(temporaryPassword)).status).toBe(401);
      const again = await login('my own passphrase');
      expect(again.status).toBe(200);
      expect(again.body.user.mustChangePassword).toBe(false);

      const { rows } = await pool.query(
        `SELECT must_change_password, password_expires_at FROM users WHERE phone = $1`,
        [phone],
      );
      expect(rows[0]).toEqual({ must_change_password: false, password_expires_at: null });
    });

    it('rejects a wrong current password, a reused one or a short one (400)', async () => {
      const first = await login(temporaryPassword);
      const change = (body: Record<string, string>) =>
        request(app)
          .post('/api/v1/auth/change-password')
          .set('Authorization', `Bearer ${first.body.accessToken}`)
          .send(body);
      const cases = [
        [{ currentPassword: 'wrong-wrong', newPassword: 'my own passphrase' }, 'currentPassword'],
        [{ currentPassword: temporaryPassword, newPassword: temporaryPassword }, 'newPassword'],
        [{ currentPassword: temporaryPassword, newPassword: 'short' }, 'newPassword'],
      ] as const;
      for (const [body, field] of cases) {
        const res = await change(body);
        expect(res.status).toBe(400);
        expect(res.body.error.details[0].field).toBe(field);
      }
      expect((await login(temporaryPassword)).body.user.mustChangePassword).toBe(true);
    });

    it('requires a signed-in user to change a password (401)', async () => {
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: temporaryPassword, newPassword: 'my own passphrase' });
      expect(res.status).toBe(401);
    });

    it('refuses an expired temporary password with the generic 401', async () => {
      await pool.query(
        `UPDATE users SET password_expires_at = now() - interval '1 minute' WHERE phone = $1`,
        [phone],
      );
      const res = await login(temporaryPassword);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('drivers cannot self-register (FR-AUTH-03)', () => {
    it('public registration always creates a CUSTOMER with no company or driver profile', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Would-be Driver', phone: newPhone(), password: 'password-123' });
      expect(res.status).toBe(201);
      expect(res.body.user.platformRole).toBe('CUSTOMER');
      const { rows } = await pool.query(
        `SELECT (SELECT count(*)::int FROM company_members WHERE user_id = $1) AS memberships,
                (SELECT count(*)::int FROM drivers WHERE user_id = $1) AS drivers`,
        [res.body.user.id],
      );
      expect(rows[0]).toEqual({ memberships: 0, drivers: 0 });
    });

    it('refuses registration fields that try to choose a company or driver role', async () => {
      for (const extra of [{ role: 'DRIVER' }, { companyId: companyA }, { vehicleType: 'Car' }]) {
        const res = await request(app)
          .post('/api/v1/auth/register')
          .send({ fullName: 'X', phone: newPhone(), password: 'password-123', ...extra });
        expect(res.status).toBe(400);
      }
    });
  });

  it('lets any user change their own password (FR-AUTH-06)', async () => {
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'Customer', phone: newPhone(), password: 'first passphrase' });
    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ currentPassword: 'first passphrase', newPassword: 'second passphrase' });
    expect(res.status).toBe(200);
    const audit = await pool.query(
      `SELECT count(*)::int AS n FROM audit_logs
       WHERE actor_user_id = $1 AND action = 'auth.password_changed'`,
      [reg.body.user.id],
    );
    expect(audit.rows[0].n).toBe(1);
  });
});
