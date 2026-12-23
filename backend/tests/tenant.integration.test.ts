// Auth middleware, role guards and tenant context (task 54: SEC-03, SEC-04) through real HTTP
// endpoints against gaarsi_test, with two companies.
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
const newPhone = phoneFactory('61');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';

describe.skipIf(!url)('auth middleware, role guards and tenant context (integration)', () => {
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
       VALUES ('Tenant Test', $1, $2, $3) RETURNING id`,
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
        `Company ${++seq}`,
        `tenant-${runId}-${seq}`,
        status,
        approved ? approver : null,
        approved ? new Date() : null,
      ],
    );
    return rows[0].id;
  }

  async function addMember(companyId: string, userId: string, role: string, status = 'ACTIVE') {
    await pool.query(
      `INSERT INTO company_members (company_id, user_id, role, status) VALUES ($1, $2, $3, $4)`,
      [companyId, userId, role, status],
    );
  }

  const tokenFor = async (userId: string) => {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    return tokens.signAccessToken({
      sub: userId,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    });
  };

  const get = async (path: string, userId?: string) => {
    const req = request(app).get(`/api/v1${path}`);
    return userId ? req.set('Authorization', `Bearer ${await tokenFor(userId)}`) : req;
  };

  describe('authentication (requireAuth)', () => {
    it('returns 401 without a token, or with a malformed or forged one', async () => {
      expect((await request(app).get('/api/v1/me')).status).toBe(401);
      for (const header of ['Bearer', 'Basic abc', 'Bearer not.a.jwt', 'Bearer a b']) {
        const res = await request(app).get('/api/v1/me').set('Authorization', header);
        expect(res.status, header).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHENTICATED');
      }
      const other = createTokenService({
        accessSecret: 'z'.repeat(48),
        refreshSecret: 'y'.repeat(48),
      });
      const userId = await newUser('CUSTOMER');
      const forged = await other.signAccessToken({ sub: userId, role: 'SUPER_ADMIN', tv: 0 });
      const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${forged}`);
      expect(res.status).toBe(401);
    });

    it('returns the caller’s profile and companies on GET /me', async () => {
      const userId = await newUser();
      const companyId = await newCompany();
      await addMember(companyId, userId, 'COMPANY_STAFF');
      const res = await get('/me', userId);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: userId, platformRole: 'NONE' });
      expect(res.body.user).not.toHaveProperty('passwordHash');
      expect(res.body.memberships).toEqual([
        {
          companyId,
          companyName: expect.any(String),
          role: 'COMPANY_STAFF',
          companyStatus: 'ACTIVE',
        },
      ]);
    });

    it('refuses tokens issued before token_version was bumped (sessions revoked)', async () => {
      const userId = await newUser('CUSTOMER');
      const oldToken = await tokenFor(userId);
      await pool.query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [
        userId,
      ]);
      const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${oldToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
      expect((await get('/me', userId)).status).toBe(200); // a token with the new version works
    });

    it('refuses a disabled account even with a valid token', async () => {
      const userId = await newUser('CUSTOMER');
      const token = await tokenFor(userId);
      await pool.query(`UPDATE users SET status = 'DISABLED' WHERE id = $1`, [userId]);
      const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    });

    it('uses the role in the database, not the one in the token', async () => {
      const userId = await newUser('CUSTOMER');
      // A validly signed token that claims SUPER_ADMIN for a customer.
      const lying = await tokens.signAccessToken({ sub: userId, role: 'SUPER_ADMIN', tv: 0 });
      const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${lying}`);
      expect(res.body.user.platformRole).toBe('CUSTOMER');
    });
  });

  describe('tenant context (requireCompanyRole) on GET /company/settings', () => {
    let companyA: string;
    let companyB: string;
    let adminA: string;

    beforeEach(async () => {
      companyA = await newCompany();
      companyB = await newCompany();
      adminA = await newUser();
      await addMember(companyA, adminA, 'COMPANY_ADMIN');
      await pool.query(
        `INSERT INTO company_settings (company_id, base_fee, webhook_url, webhook_secret_encrypted)
         VALUES ($1, 2.50, 'https://partner.example/hook', 'encrypted-secret-value')`,
        [companyA],
      );
    });

    it('returns the caller’s own company and never the webhook secret', async () => {
      const res = await get('/company/settings', adminA);
      expect(res.status).toBe(200);
      expect(res.body.company.id).toBe(companyA);
      expect(res.body.settings).toMatchObject({ baseFee: '2.50', currency: 'USD' });
      expect(JSON.stringify(res.body)).not.toContain('encrypted-secret-value');
    });

    it('ignores a spoofed companyId in the query, body, path-like params and headers', async () => {
      const token = await tokenFor(adminA);
      const res = await request(app)
        .get(`/api/v1/company/settings?companyId=${companyB}&company_id=${companyB}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Company-Id', companyB)
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ companyId: companyB }));
      expect(res.status).toBe(200);
      expect(res.body.company.id).toBe(companyA);
      expect(JSON.stringify(res.body)).not.toContain(companyB);
    });

    it('lets company staff read but blocks drivers, customers and outsiders (403)', async () => {
      const staff = await newUser();
      await addMember(companyA, staff, 'COMPANY_STAFF');
      expect((await get('/company/settings', staff)).status).toBe(200);

      const driver = await newUser();
      await addMember(companyA, driver, 'DRIVER');
      const customer = await newUser('CUSTOMER');
      const superAdmin = await newUser('SUPER_ADMIN'); // platform admins use /admin, not /company
      for (const userId of [driver, customer, superAdmin]) {
        const res = await get('/company/settings', userId);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it.each(['SUSPENDED', 'PENDING', 'REJECTED'])(
      'blocks a %s company with 403 COMPANY_SUSPENDED',
      async (status) => {
        const companyId = await newCompany(status);
        const admin = await newUser();
        await addMember(companyId, admin, 'COMPANY_ADMIN');
        const res = await get('/company/settings', admin);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('COMPANY_SUSPENDED');
      },
    );

    it('blocks a company immediately when it is suspended (no new login needed)', async () => {
      const token = await tokenFor(adminA);
      const call = () =>
        request(app).get('/api/v1/company/settings').set('Authorization', `Bearer ${token}`);
      expect((await call()).status).toBe(200);
      await pool.query(
        `UPDATE companies SET status = 'SUSPENDED', status_reason = 'test' WHERE id = $1`,
        [companyA],
      );
      const res = await call();
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('COMPANY_SUSPENDED');
    });

    it('refuses a disabled membership (403 FORBIDDEN)', async () => {
      const removed = await newUser();
      await addMember(companyA, removed, 'COMPANY_ADMIN', 'DISABLED');
      const res = await get('/company/settings', removed);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('refuses an account in two companies rather than guess the tenant', async () => {
      const both = await newUser();
      await addMember(companyA, both, 'COMPANY_ADMIN');
      await addMember(companyB, both, 'COMPANY_ADMIN');
      expect((await get('/company/settings', both)).status).toBe(403);
    });

    it('returns null settings for a company that has not set them up yet', async () => {
      const admin = await newUser();
      await addMember(companyB, admin, 'COMPANY_ADMIN');
      const res = await get('/company/settings', admin);
      expect(res.status).toBe(200);
      expect(res.body.company.id).toBe(companyB);
      expect(res.body.settings).toBeNull();
    });
  });
});
