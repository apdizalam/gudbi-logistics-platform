// Super Admin seed and /admin access (task 57: FR-AUTH-05) against gaarsi_test.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { SeedError, seedSuperAdmin } from '../src/db/seed.js';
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
const newPhone = phoneFactory('66');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const ADMIN_PASSWORD = 'platform admin passphrase';

describe.skipIf(!url)('Super Admin seed and /admin access (integration)', () => {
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
      onboarding: createOnboardingService(appPool),
      adminPool: appPool,
      rateLimits: GENEROUS_LIMITS,
    });
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  async function newUser(platformRole = 'NONE', extra = ''): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role${extra ? ', must_change_password' : ''})
       VALUES ('Admin Test', $1, $2, $3${extra ? ', true' : ''}) RETURNING id`,
      [newPhone(), HASH, platformRole],
    );
    return rows[0].id;
  }

  async function activeCompany(): Promise<string> {
    const approver = await newUser('SUPER_ADMIN');
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ('Admin Test Co', $1, 'ACTIVE', $2, now()) RETURNING id`,
      [`admin-test-${runId}-${++seq}`, approver],
    );
    return rows[0].id;
  }

  async function member(companyId: string, role: string): Promise<string> {
    const userId = await newUser();
    await pool.query(
      `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`,
      [companyId, userId, role],
    );
    return userId;
  }

  const bearer = async (userId: string, claimedRole?: string) => {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    const t = await tokens.signAccessToken({
      sub: userId,
      role: claimedRole ?? rows[0].platform_role,
      tv: rows[0].token_version,
    });
    return `Bearer ${t}`;
  };

  describe('/admin/* is SUPER_ADMIN only', () => {
    const paths: Array<['get' | 'post', string]> = [
      ['get', '/api/v1/admin/stats'],
      ['get', '/api/v1/admin/companies'], // not built yet: still guarded
      ['post', '/api/v1/admin/companies/00000000-0000-0000-0000-000000000000/approve'],
      ['get', '/api/v1/admin/users'],
    ];

    it('returns 401 without a token', async () => {
      for (const [method, path] of paths) {
        expect((await request(app)[method](path)).status, path).toBe(401);
      }
    });

    it('returns 403 FORBIDDEN to every non-admin role', async () => {
      const companyId = await activeCompany();
      const roles: Record<string, string> = {
        customer: await newUser('CUSTOMER'),
        'company admin': await member(companyId, 'COMPANY_ADMIN'),
        'company staff': await member(companyId, 'COMPANY_STAFF'),
        driver: await member(companyId, 'DRIVER'),
        'account without a role': await newUser('NONE'),
      };
      for (const [label, userId] of Object.entries(roles)) {
        for (const [method, path] of paths) {
          const auth = await bearer(userId);
          const res = await request(app)[method](path).set('Authorization', auth);
          expect(res.status, `${label} ${method.toUpperCase()} ${path}`).toBe(403);
          expect(res.body.error.code).toBe('FORBIDDEN');
        }
      }
    });

    it('ignores a token that claims SUPER_ADMIN for a customer (the database decides)', async () => {
      const customer = await newUser('CUSTOMER');
      const res = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', await bearer(customer, 'SUPER_ADMIN'));
      expect(res.status).toBe(403);
    });

    it('holds back a Super Admin who still has to replace a temporary password', async () => {
      const admin = await newUser('SUPER_ADMIN', 'temp');
      const res = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', await bearer(admin));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('lets a Super Admin in: GET /admin/stats returns platform counts', async () => {
      const admin = await newUser('SUPER_ADMIN');
      const res = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', await bearer(admin));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        companies: {
          PENDING: expect.any(Number),
          ACTIVE: expect.any(Number),
          SUSPENDED: expect.any(Number),
          REJECTED: expect.any(Number),
        },
        customers: expect.any(Number),
        drivers: { total: expect.any(Number), online: expect.any(Number) },
      });
      expect(res.body.companies.ACTIVE).toBeGreaterThan(0);
      // An unknown admin path is a plain 404 for an admin.
      const missing = await request(app)
        .get('/api/v1/admin/nothing-here')
        .set('Authorization', await bearer(admin));
      expect(missing.status).toBe(404);
    });
  });

  describe('no public route can create an admin', () => {
    it('customer registration refuses a role and creates only customers', async () => {
      const phone = newPhone();
      const res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Sneaky',
        phone,
        password: 'password-123',
        platformRole: 'SUPER_ADMIN',
      });
      expect(res.status).toBe(400);
      const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE phone = $1`, [
        phone,
      ]);
      expect(rows[0].n).toBe(0);
    });

    it('company registration refuses a role for its admin', async () => {
      const phone = newPhone();
      const res = await request(app)
        .post('/api/v1/companies/register')
        .send({
          company: { name: 'Sneaky Co' },
          admin: { fullName: 'X', phone, password: 'password-123', platformRole: 'SUPER_ADMIN' },
        });
      expect(res.status).toBe(400);
      const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE phone = $1`, [
        phone,
      ]);
      expect(rows[0].n).toBe(0);
    });

    it('a Company Admin creating a driver cannot make a Super Admin', async () => {
      const admin = await member(await activeCompany(), 'COMPANY_ADMIN');
      const res = await request(app)
        .post('/api/v1/company/drivers')
        .set('Authorization', await bearer(admin))
        .send({
          fullName: 'X',
          phone: newPhone(),
          vehicleType: 'Car',
          platformRole: 'SUPER_ADMIN',
        });
      expect(res.status).toBe(400);
    });
  });

  describe('pnpm db:seed (seedSuperAdmin)', () => {
    // The seed only creates the *first* Super Admin. Other test files create Super Admins as
    // company approvers, so demote them here to start from "no Super Admin yet".
    beforeEach(async () => {
      await pool.query(
        `UPDATE users SET platform_role = 'NONE' WHERE platform_role = 'SUPER_ADMIN'`,
      );
    });

    const details = () => ({
      fullName: 'Platform Owner',
      phone: newPhone(),
      password: ADMIN_PASSWORD,
      email: `owner${runId}${++seq}@example.com`,
    });

    it('creates the first Super Admin, who can log in and open /admin', async () => {
      const input = details();
      const result = await seedSuperAdmin(pool, input);
      expect(result.outcome).toBe('created');

      const { rows } = await pool.query(
        `SELECT platform_role, password_hash, must_change_password FROM users WHERE id = $1`,
        [result.userId],
      );
      expect(rows[0]).toMatchObject({ platform_role: 'SUPER_ADMIN', must_change_password: false });
      expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
      const audit = await pool.query(
        `SELECT count(*)::int AS n FROM audit_logs
         WHERE action = 'admin.super_admin_seeded' AND target_id = $1`,
        [result.userId],
      );
      expect(audit.rows[0].n).toBe(1);

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: input.phone, password: ADMIN_PASSWORD });
      expect(login.status).toBe(200);
      expect(login.body.user.platformRole).toBe('SUPER_ADMIN');
      const stats = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${login.body.accessToken}`);
      expect(stats.status).toBe(200);
    });

    it('does nothing once a Super Admin exists: no second admin, no password reset', async () => {
      const first = details();
      const created = await seedSuperAdmin(pool, first);
      const second = details();
      const again = await seedSuperAdmin(pool, { ...second, password: 'another long passphrase' });
      expect(again).toEqual({ outcome: 'already_exists', userId: created.userId });
      const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE phone = $1`, [
        second.phone,
      ]);
      expect(rows[0].n).toBe(0);
      // Re-running with the same phone and a new password does not reset it either.
      await seedSuperAdmin(pool, { ...first, password: 'another long passphrase' });
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone: first.phone, password: 'another long passphrase' });
      expect(login.status).toBe(401);
    });

    it('never promotes an existing account', async () => {
      const customerPhone = newPhone();
      await request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Customer', phone: customerPhone, password: 'password-123' })
        .expect(201);
      await expect(seedSuperAdmin(pool, { ...details(), phone: customerPhone })).rejects.toThrow(
        SeedError,
      );
      const { rows } = await pool.query(`SELECT platform_role FROM users WHERE phone = $1`, [
        customerPhone,
      ]);
      expect(rows[0].platform_role).toBe('CUSTOMER');
    });

    it('requires a password of at least 12 characters and valid details', async () => {
      await expect(seedSuperAdmin(pool, { ...details(), password: 'short-pass1' })).rejects.toThrow(
        /password: must be at least 12 characters/,
      );
      await expect(seedSuperAdmin(pool, { ...details(), phone: '0634000000' })).rejects.toThrow(
        /phone/,
      );
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM users WHERE platform_role = 'SUPER_ADMIN'`,
      );
      expect(rows[0].n).toBe(0);
    });

    it('creates only one admin when two seeds run at the same time', async () => {
      const results = await Promise.all([
        seedSuperAdmin(pool, details()),
        seedSuperAdmin(pool, details()),
      ]);
      expect(results.map((r) => r.outcome).sort()).toEqual(['already_exists', 'created']);
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM users WHERE platform_role = 'SUPER_ADMIN'`,
      );
      expect(rows[0].n).toBe(1);
    });
  });
});
