// Company settings and staff accounts (task 56: FR-CMP-08, FR-CMP-10) through the real HTTP
// endpoints against gaarsi_test.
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
const newPhone = phoneFactory('70');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const TEMP_PASSWORD =
  /^[A-HJ-NP-Za-hj-np-z2-9]{4}-[A-HJ-NP-Za-hj-np-z2-9]{4}-[A-HJ-NP-Za-hj-np-z2-9]{4}$/;

describe.skipIf(!url)('company settings and staff accounts (integration)', () => {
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
       VALUES ('Settings Test', $1, $2, $3) RETURNING id`,
      [newPhone(), HASH, platformRole],
    );
    return rows[0].id;
  }

  async function newCompany(withSettings = true): Promise<string> {
    const approver = await newUser('SUPER_ADMIN');
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, 'ACTIVE', $3, now()) RETURNING id`,
      [`Settings Co ${++seq}`, `settings-${runId}-${seq}`, approver],
    );
    if (withSettings) {
      await pool.query(`INSERT INTO company_settings (company_id, base_fee) VALUES ($1, 2)`, [
        rows[0].id,
      ]);
    }
    return rows[0].id;
  }

  async function member(companyId: string, role: string): Promise<{ userId: string; id: string }> {
    const userId = await newUser();
    const { rows } = await pool.query(
      `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3) RETURNING id`,
      [companyId, userId, role],
    );
    return { userId, id: rows[0].id };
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

  const as = async (
    userId: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
  ) => {
    const agent = request(app);
    return agent[method](`/api/v1/company${path}`)
      .set('Authorization', await bearer(userId))
      .send(body ?? {});
  };

  const audits = async (action: string, companyId: string) =>
    (
      await pool.query(
        `SELECT target_id, metadata, actor_user_id FROM audit_logs
         WHERE action = $1 AND company_id = $2 ORDER BY created_at`,
        [action, companyId],
      )
    ).rows;

  let company: string;
  let admin: { userId: string; id: string };

  beforeEach(async () => {
    company = await newCompany();
    admin = await member(company, 'COMPANY_ADMIN');
  });

  describe('PATCH /company/settings', () => {
    it('changes the profile, pricing and rules, and records which fields changed', async () => {
      const res = await as(admin.userId, 'patch', '/settings', {
        name: 'Borama Express Ltd',
        contactPhone: '+252 63 400 0001',
        contactEmail: 'ops@borama.example',
        baseFee: '2.50',
        perKmFee: 0.75,
        currency: 'sos',
        maxConcurrentPerDriver: 4,
        assignmentTimeoutMin: 15,
        openPoolEnabled: true,
      });
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({
        name: 'Borama Express Ltd',
        contactPhone: '+252634000001',
        contactEmail: 'ops@borama.example',
        status: 'ACTIVE',
      });
      expect(res.body.settings).toMatchObject({
        baseFee: '2.50',
        perKmFee: '0.75',
        currency: 'SOS',
        maxConcurrentPerDriver: 4,
        assignmentTimeoutMin: 15,
        openPoolEnabled: true,
      });
      const [entry] = await audits('company.settings_updated', company);
      expect(entry.actor_user_id).toBe(admin.userId);
      expect(entry.metadata.fields).toEqual([
        'name',
        'contactPhone',
        'contactEmail',
        'baseFee',
        'perKmFee',
        'currency',
        'maxConcurrentPerDriver',
        'assignmentTimeoutMin',
        'openPoolEnabled',
      ]);
      // Field names only: never the values.
      expect(JSON.stringify(entry.metadata)).not.toContain('borama.example');
    });

    it('changes only what is sent, records nothing when nothing changed, and clears contacts', async () => {
      await as(admin.userId, 'patch', '/settings', { contactEmail: 'a@b.example' });
      const res = await as(admin.userId, 'patch', '/settings', {
        baseFee: '2.00',
        contactEmail: '',
      });
      expect(res.status).toBe(200);
      expect(res.body.company.contactEmail).toBeNull();
      expect(res.body.settings.baseFee).toBe('2.00');
      const entries = await audits('company.settings_updated', company);
      expect(entries.map((e) => e.metadata.fields)).toEqual([['contactEmail'], ['contactEmail']]);
    });

    it('creates the settings row for a company that has none yet', async () => {
      const bare = await newCompany(false);
      const bareAdmin = await member(bare, 'COMPANY_ADMIN');
      const res = await as(bareAdmin.userId, 'patch', '/settings', { perKmFee: '1.10' });
      expect(res.status).toBe(200);
      expect(res.body.settings).toMatchObject({
        perKmFee: '1.10',
        baseFee: '0.00',
        currency: 'USD',
      });
    });

    it('validates (400): unknown or platform-owned fields, bad amounts and limits', async () => {
      for (const bad of [
        {},
        { status: 'ACTIVE' },
        { slug: 'other' },
        { webhookUrl: 'https://x.example' },
        { name: 'x' },
        { baseFee: '-1' },
        { perKmFee: '1.234' },
        { currency: 'DOLLARS' },
        { maxConcurrentPerDriver: 0 },
        { assignmentTimeoutMin: 121 },
        { contactPhone: '0634000001' },
        { contactEmail: 'not-an-email' },
      ]) {
        const res = await as(admin.userId, 'patch', '/settings', bad);
        expect(res.status, JSON.stringify(bad)).toBe(400);
      }
    });

    it('is for Company Admins only: staff and drivers get 403', async () => {
      for (const role of ['COMPANY_STAFF', 'DRIVER']) {
        const m = await member(company, role);
        const res = await as(m.userId, 'patch', '/settings', { baseFee: '9.00' });
        expect(res.status, role).toBe(403);
      }
      const { rows } = await pool.query(
        `SELECT base_fee FROM company_settings WHERE company_id = $1`,
        [company],
      );
      expect(rows[0].base_fee).toBe('2.00');
    });
  });

  describe('staff accounts', () => {
    it('lists the company’s admins and staff (not drivers), marking the caller', async () => {
      const staff = await member(company, 'COMPANY_STAFF');
      await member(company, 'DRIVER');
      const other = await newCompany();
      await member(other, 'COMPANY_STAFF');
      const res = await as(admin.userId, 'get', '/staff');
      expect(res.status).toBe(200);
      const ids = res.body.data.map((m: { id: string }) => m.id).sort();
      expect(ids).toEqual([admin.id, staff.id].sort());
      expect(res.body.data.find((m: { id: string }) => m.id === admin.id).isYou).toBe(true);
    });

    it('creates a staff account with a one-time temporary password', async () => {
      const phone = newPhone();
      const res = await as(admin.userId, 'post', '/staff', { fullName: 'Ayaan Dispatcher', phone });
      expect(res.status).toBe(201);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.temporaryPassword).toMatch(TEMP_PASSWORD);
      expect(res.body.member).toMatchObject({
        fullName: 'Ayaan Dispatcher',
        phone,
        role: 'COMPANY_STAFF',
        status: 'ACTIVE',
        awaitingFirstLogin: true,
        isYou: false,
      });
      const [entry] = await audits('staff.created', company);
      expect(entry).toMatchObject({
        target_id: res.body.member.id,
        metadata: { role: 'COMPANY_STAFF' },
      });

      // The new account signs in with the temporary password and must replace it.
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, password: res.body.temporaryPassword });
      expect(login.status).toBe(200);
      expect(login.body.user.mustChangePassword).toBe(true);
    });

    it('can create another Company Admin; refuses a phone in use (409) and bad input (400)', async () => {
      const second = await as(admin.userId, 'post', '/staff', {
        fullName: 'Second Admin',
        phone: newPhone(),
        role: 'COMPANY_ADMIN',
      });
      expect(second.body.member.role).toBe('COMPANY_ADMIN');
      const dup = await as(admin.userId, 'post', '/staff', {
        fullName: 'Again',
        phone: second.body.member.phone,
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('PHONE_IN_USE');
      for (const bad of [
        { fullName: '', phone: newPhone() },
        { fullName: 'X', phone: 'abc' },
        { fullName: 'X', phone: newPhone(), role: 'DRIVER' },
        { fullName: 'X', phone: newPhone(), companyId: company },
      ]) {
        expect((await as(admin.userId, 'post', '/staff', bad)).status, JSON.stringify(bad)).toBe(
          400,
        );
      }
    });

    it('changes a role, deactivates (ending sessions) and reactivates, all audited', async () => {
      const created = await as(admin.userId, 'post', '/staff', {
        fullName: 'Ali Staff',
        phone: newPhone(),
      });
      const { id } = created.body.member;
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: created.body.member.phone, password: created.body.temporaryPassword });

      const promoted = await as(admin.userId, 'patch', `/staff/${id}`, { role: 'COMPANY_ADMIN' });
      expect(promoted.body.member.role).toBe('COMPANY_ADMIN');
      expect((await audits('member.role_changed', company))[0].metadata).toEqual({
        from: 'COMPANY_STAFF',
        to: 'COMPANY_ADMIN',
      });

      const off = await as(admin.userId, 'patch', `/staff/${id}`, { status: 'DISABLED' });
      expect(off.body.member.status).toBe('DISABLED');
      const me = await request(app)
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`);
      expect(me.status).toBe(401);
      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: login.body.refreshToken });
      expect(refresh.status).toBe(401);

      const on = await as(admin.userId, 'patch', `/staff/${id}`, { status: 'ACTIVE' });
      expect(on.body.member.status).toBe('ACTIVE');
      expect(await audits('member.deactivated', company)).toHaveLength(1);
      expect(await audits('member.reactivated', company)).toHaveLength(1);
    });

    it('an admin cannot change themselves (409), so the company keeps an active admin', async () => {
      for (const body of [{ status: 'DISABLED' }, { role: 'COMPANY_STAFF' }]) {
        const res = await as(admin.userId, 'patch', `/staff/${admin.id}`, body);
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('CANNOT_CHANGE_SELF');
      }
    });

    it('answers 404 for drivers, missing or malformed ids, and other companies’ members', async () => {
      const driver = await member(company, 'DRIVER');
      const other = await newCompany();
      const theirs = await member(other, 'COMPANY_STAFF');
      for (const id of [driver.id, theirs.id, '00000000-0000-4000-8000-000000000000', 'nope']) {
        const res = await as(admin.userId, 'patch', `/staff/${id}`, { status: 'DISABLED' });
        expect(res.status, id).toBe(404);
      }
      const { rows } = await pool.query(`SELECT status FROM company_members WHERE id = $1`, [
        theirs.id,
      ]);
      expect(rows[0].status).toBe('ACTIVE');
    });

    it('is for Company Admins only: staff and drivers get 403 on every staff route', async () => {
      const staff = await member(company, 'COMPANY_STAFF');
      const driver = await member(company, 'DRIVER');
      for (const who of [staff, driver]) {
        expect((await as(who.userId, 'get', '/staff')).status).toBe(403);
        expect(
          (await as(who.userId, 'post', '/staff', { fullName: 'X Y', phone: newPhone() })).status,
        ).toBe(403);
        expect(
          (await as(who.userId, 'patch', `/staff/${admin.id}`, { status: 'DISABLED' })).status,
        ).toBe(403);
      }
    });
  });
});
