// Company registration and login by company status (task 56: FR-AUTH-04, BR-10) through the
// real HTTP endpoints against gaarsi_test.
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
import { createOnboardingService, slugify } from '../src/modules/onboarding/onboarding.service.js';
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
const newPhone = phoneFactory('64');
const PASSWORD = 'company admin passphrase';

// A small square around central Borama, [longitude, latitude].
const BORAMA_AREA = {
  type: 'Polygon',
  coordinates: [
    [
      [43.17, 9.93],
      [43.2, 9.93],
      [43.2, 9.96],
      [43.17, 9.96],
      [43.17, 9.93],
    ],
  ],
};

describe('slugify', () => {
  it.each([
    ["Hodan's Express Delivery!", 'hodans-express-delivery'],
    ['  Borama   Fast  ', 'borama-fast'],
    ['Café Délivré', 'cafe-delivre'],
    ['!!!', 'company'],
  ])('%s → %s', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('keeps slugs within the database limit', () => {
    expect(slugify('a'.repeat(200)).length).toBeLessThanOrEqual(50);
  });
});

describe.skipIf(!url)('company registration and login by status (integration)', () => {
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
      rateLimits: GENEROUS_LIMITS,
    });
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  const application = (overrides: { company?: object; admin?: object } = {}) => ({
    company: {
      name: `Borama Express ${runId}-${++seq}`,
      contactPhone: newPhone(),
      contactEmail: `ops${runId}${seq}@example.com`,
      ...overrides.company,
    },
    admin: {
      fullName: 'Fadumo Ali',
      phone: newPhone(),
      password: PASSWORD,
      ...overrides.admin,
    },
  });

  const apply = (body: object) => request(app).post('/api/v1/companies/register').send(body);
  const login = (phone: string, password = PASSWORD) =>
    request(app).post('/api/v1/auth/login').send({ phone, password });

  /** A Super Admin decision, done directly until the /admin routes exist (task 57+). */
  async function setStatus(companyId: string, status: string, reason: string | null = null) {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Platform Admin', $1, $2, 'SUPER_ADMIN') RETURNING id`,
      [newPhone(), '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests'],
    );
    const approved = status === 'ACTIVE' || status === 'SUSPENDED';
    await pool.query(
      `UPDATE companies SET status = $2, status_reason = $3,
              approved_by = CASE WHEN $4 THEN $5::uuid END,
              approved_at = CASE WHEN $4 THEN now() END
       WHERE id = $1`,
      [companyId, status, reason, approved, rows[0].id],
    );
  }

  describe('POST /api/v1/companies/register', () => {
    it('creates a PENDING company and its admin account (201), without logging in', async () => {
      const body = application({ company: { serviceArea: BORAMA_AREA } });
      const res = await apply(body);
      expect(res.status).toBe(201);
      expect(res.body.company).toMatchObject({ name: body.company.name, status: 'PENDING' });
      expect(res.body.company.slug).toBe(slugify(body.company.name));
      expect(res.body.admin).toMatchObject({ fullName: 'Fadumo Ali', phone: body.admin.phone });
      expect(res.body).not.toHaveProperty('accessToken');
      expect(res.body).not.toHaveProperty('refreshToken');

      const { rows } = await pool.query(
        `SELECT c.status, c.approved_at, c.contact_email, ST_Area(c.service_area) AS area_m2,
                m.role, m.status AS member_status, u.platform_role, u.password_hash
         FROM companies c
         JOIN company_members m ON m.company_id = c.id
         JOIN users u ON u.id = m.user_id
         WHERE c.id = $1`,
        [res.body.company.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        status: 'PENDING',
        approved_at: null,
        contact_email: body.company.contactEmail,
        role: 'COMPANY_ADMIN',
        member_status: 'ACTIVE',
        platform_role: 'NONE',
      });
      expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
      // About 3.3 km × 3.3 km.
      expect(Number(rows[0].area_m2)).toBeGreaterThan(10_000_000);
      expect(Number(rows[0].area_m2)).toBeLessThan(12_000_000);

      const audit = await pool.query(
        `SELECT actor_user_id, company_id FROM audit_logs
         WHERE action = 'company.registered' AND company_id = $1`,
        [res.body.company.id],
      );
      expect(audit.rows[0]).toEqual({
        actor_user_id: res.body.admin.id,
        company_id: res.body.company.id,
      });
    });

    it('gives a company with an existing name its own unique slug', async () => {
      const name = `Same Name ${runId}`;
      const first = await apply(application({ company: { name } }));
      const second = await apply(application({ company: { name } }));
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(second.body.company.slug).not.toBe(first.body.company.slug);
      expect(second.body.company.slug.startsWith(slugify(name))).toBe(true);
    });

    it('refuses an applicant trying to approve their own company or pick a role', async () => {
      for (const extra of [
        { company: { status: 'ACTIVE' } },
        { company: { approvedBy: '00000000-0000-0000-0000-000000000000' } },
        { admin: { platformRole: 'SUPER_ADMIN' } },
      ]) {
        const res = await apply(application(extra));
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('rejects a phone that already has an account (409) and creates no company', async () => {
      const existing = application();
      await apply(existing).expect(201);
      const name = `Duplicate Phone ${runId}`;
      const res = await apply(
        application({ company: { name }, admin: { phone: existing.admin.phone } }),
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PHONE_IN_USE');
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM companies WHERE name = $1`,
        [name],
      );
      expect(rows[0].n).toBe(0);
    });

    it.each([
      ['a missing company name', { company: { name: '' } }, 'company.name'],
      ['a short password', { admin: { password: 'short' } }, 'admin.password'],
      ['a local phone number', { admin: { phone: '0634000000' } }, 'admin.phone'],
      [
        'an unclosed service area',
        {
          company: {
            serviceArea: {
              type: 'Polygon',
              coordinates: [
                [
                  [43.17, 9.93],
                  [43.2, 9.93],
                  [43.2, 9.96],
                  [43.17, 9.96],
                ],
              ],
            },
          },
        },
        'company.serviceArea.coordinates.0',
      ],
      [
        'a service area that crosses itself',
        {
          company: {
            serviceArea: {
              type: 'Polygon',
              coordinates: [
                [
                  [43.17, 9.93],
                  [43.2, 9.96],
                  [43.2, 9.93],
                  [43.17, 9.96],
                  [43.17, 9.93],
                ],
              ],
            },
          },
        },
        'company.serviceArea',
      ],
    ])('returns 400 for %s', async (_label, overrides, field) => {
      const res = await apply(application(overrides));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
    });
  });

  describe('login by company status (BR-10)', () => {
    async function registered() {
      const body = application();
      const res = await apply(body);
      return { companyId: res.body.company.id as string, phone: body.admin.phone };
    }

    it('PENDING: correct password → 403 COMPANY_SUSPENDED with the status, and no tokens', async () => {
      const { phone } = await registered();
      const res = await login(phone);
      expect(res.status).toBe(403);
      expect(res.body.error).toMatchObject({
        code: 'COMPANY_SUSPENDED',
        message: 'Your company is waiting for approval by GAARSI',
        details: { companyStatus: 'PENDING', reason: null },
      });
      expect(res.body).not.toHaveProperty('accessToken');
    });

    it('PENDING: a wrong password still gets the generic 401 (status is not revealed)', async () => {
      const { phone } = await registered();
      const res = await login(phone, 'not the password');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(JSON.stringify(res.body)).not.toContain('PENDING');
    });

    it('ACTIVE: the admin logs in and reaches the Company Dashboard API', async () => {
      const { companyId, phone } = await registered();
      await setStatus(companyId, 'ACTIVE');
      const res = await login(phone);
      expect(res.status).toBe(200);
      const settings = await request(app)
        .get('/api/v1/company/settings')
        .set('Authorization', `Bearer ${res.body.accessToken}`);
      expect(settings.status).toBe(200);
      expect(settings.body.company).toMatchObject({ id: companyId, status: 'ACTIVE' });
    });

    it('SUSPENDED: login is refused with the reason', async () => {
      const { companyId, phone } = await registered();
      await setStatus(companyId, 'SUSPENDED', 'Unpaid platform fees');
      const res = await login(phone);
      expect(res.status).toBe(403);
      expect(res.body.error).toMatchObject({
        code: 'COMPANY_SUSPENDED',
        message: 'Your company account has been suspended',
        details: { companyStatus: 'SUSPENDED', reason: 'Unpaid platform fees' },
      });
    });

    it('REJECTED: login is refused with the reason', async () => {
      const { companyId, phone } = await registered();
      await setStatus(companyId, 'REJECTED', 'Could not verify the business');
      const res = await login(phone);
      expect(res.status).toBe(403);
      expect(res.body.error.details).toEqual({
        companyStatus: 'REJECTED',
        reason: 'Could not verify the business',
      });
    });

    it('records blocked logins in the audit log', async () => {
      const { phone } = await registered();
      await login(phone);
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM audit_logs a JOIN users u ON u.id = a.actor_user_id
         WHERE u.phone = $1 AND a.action = 'auth.login_blocked'`,
        [phone],
      );
      expect(rows[0].n).toBe(1);
    });

    it('suspension mid-session: refresh is refused and the session ends', async () => {
      const { companyId, phone } = await registered();
      await setStatus(companyId, 'ACTIVE');
      const session = await login(phone);
      await setStatus(companyId, 'SUSPENDED', 'Under review');

      const refresh = () =>
        request(app).post('/api/v1/auth/refresh').send({ refreshToken: session.body.refreshToken });
      const res = await refresh();
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('COMPANY_SUSPENDED');
      // The token is spent: reactivating the company does not revive the old session.
      await setStatus(companyId, 'ACTIVE');
      expect((await refresh()).status).toBe(401);
      expect((await login(phone)).status).toBe(200);
    });

    it('drivers of a suspended company are blocked too', async () => {
      const { companyId, phone } = await registered();
      await setStatus(companyId, 'ACTIVE');
      const admin = await login(phone);
      const created = await request(app)
        .post('/api/v1/company/drivers')
        .set('Authorization', `Bearer ${admin.body.accessToken}`)
        .send({ fullName: 'Driver', phone: newPhone(), vehicleType: 'Motorbike' });
      expect(created.status).toBe(201);

      await setStatus(companyId, 'SUSPENDED', 'Under review');
      const res = await login(created.body.driver.phone, created.body.temporaryPassword);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('COMPANY_SUSPENDED');
    });

    it('does not affect customers', async () => {
      const phone = newPhone();
      await request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Customer', phone, password: PASSWORD })
        .expect(201);
      expect((await login(phone)).status).toBe(200);
    });
  });
});
