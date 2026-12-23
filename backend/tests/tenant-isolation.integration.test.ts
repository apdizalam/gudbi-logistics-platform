// Task 60: tenant isolation suite (REST), generated from the app's own route table.
//
// Two seeded companies, A and B, each with an admin, a staff member and a driver. Every
// tenant-scoped endpoint is called as each of A's roles and must never return, change or reveal
// anything of B's, even when B's id is passed in the query, headers or body.
//
// The route list is read from the running Express app. A new endpoint fails this suite until it
// is classified in ROUTE_TABLE and, if it is tenant-scoped, given an isolation case in CASES.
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
import { createDeliveriesService } from '../src/modules/deliveries/deliveries.service.js';
import { createProfileService } from '../src/modules/deliveries/profile.service.js';
import { createReportsService } from '../src/modules/deliveries/reports.service.js';
import { createSecretBox } from '../src/modules/integrations/crypto.js';
import { createIntegrationsService } from '../src/modules/integrations/integrations.service.js';
import { createOnboardingService } from '../src/modules/onboarding/onboarding.service.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

type Access = 'public' | 'authenticated' | 'customer' | 'platform' | 'tenant' | 'apiKey';

/**
 * Every route the API serves, and who it is for. 'tenant' routes act on one company's data and
 * need an isolation case below; 'customer' routes act on the caller's own records and refuse
 * company roles; 'platform' routes are for Super Admins only; 'apiKey' routes take a company API
 * key and never a user's sign-in.
 */
const ROUTE_TABLE: Record<string, Access> = {
  'GET /health': 'public',
  'POST /api/v1/auth/register': 'public',
  'POST /api/v1/auth/login': 'public',
  'POST /api/v1/auth/refresh': 'public',
  'POST /api/v1/auth/logout': 'public',
  'POST /api/v1/auth/change-password': 'authenticated',
  'GET /api/v1/me': 'authenticated',
  'POST /api/v1/companies/register': 'public',
  'GET /api/v1/admin/stats': 'platform',
  'GET /api/v1/admin/companies': 'platform',
  'GET /api/v1/admin/companies/:id': 'platform',
  'POST /api/v1/admin/companies/:id/approve': 'platform',
  'POST /api/v1/admin/companies/:id/reject': 'platform',
  'POST /api/v1/admin/companies/:id/suspend': 'platform',
  'POST /api/v1/admin/companies/:id/activate': 'platform',
  'GET /api/v1/admin/users': 'platform',
  'GET /api/v1/admin/users/:id': 'platform',
  'PATCH /api/v1/admin/users/:id': 'platform',
  'POST /api/v1/admin/users/:id/revoke-sessions': 'platform',
  'GET /api/v1/admin/config': 'platform',
  'PATCH /api/v1/admin/config': 'platform',
  'GET /api/v1/admin/audit-logs': 'platform',
  'GET /api/v1/company/settings': 'tenant',
  'PATCH /api/v1/company/settings': 'tenant',
  'GET /api/v1/company/staff': 'tenant',
  'POST /api/v1/company/staff': 'tenant',
  'PATCH /api/v1/company/staff/:id': 'tenant',
  'GET /api/v1/company/drivers': 'tenant',
  'POST /api/v1/company/drivers': 'tenant',
  'PATCH /api/v1/company/drivers/:id': 'tenant',
  // Phase 06: deliveries, the driver app and saved places.
  'GET /api/v1/companies/available': 'customer',
  'GET /api/v1/me/places': 'customer',
  'POST /api/v1/me/places': 'customer',
  'DELETE /api/v1/me/places/:id': 'customer',
  'POST /api/v1/deliveries': 'customer',
  'GET /api/v1/deliveries/mine': 'customer',
  'POST /api/v1/deliveries/quote': 'tenant',
  'GET /api/v1/deliveries/:id': 'tenant',
  'GET /api/v1/deliveries/:id/events': 'tenant',
  'POST /api/v1/deliveries/:id/cancel': 'tenant',
  'GET /api/v1/company/deliveries': 'tenant',
  'POST /api/v1/company/deliveries': 'tenant',
  'GET /api/v1/company/deliveries/:id': 'tenant',
  'GET /api/v1/company/deliveries/:id/eligible-drivers': 'tenant',
  'POST /api/v1/company/deliveries/:id/assign': 'tenant',
  'POST /api/v1/company/deliveries/:id/unassign': 'tenant',
  'GET /api/v1/driver/me': 'tenant',
  'PATCH /api/v1/driver/me': 'tenant',
  'PATCH /api/v1/driver/availability': 'tenant',
  'GET /api/v1/driver/deliveries': 'tenant',
  'GET /api/v1/driver/pool': 'tenant',
  'POST /api/v1/driver/pool/:id/claim': 'tenant',
  'POST /api/v1/driver/deliveries/:id/accept': 'tenant',
  'POST /api/v1/driver/deliveries/:id/decline': 'tenant',
  'POST /api/v1/driver/deliveries/:id/status': 'tenant',
  'GET /api/v1/company/dashboard': 'tenant',
  'GET /api/v1/company/reports/summary': 'tenant',
  'GET /api/v1/company/audit-logs': 'tenant',
  'GET /api/v1/company/api-keys': 'tenant',
  'POST /api/v1/company/api-keys': 'tenant',
  'DELETE /api/v1/company/api-keys/:id': 'tenant',
  'GET /api/v1/company/webhook': 'tenant',
  'PUT /api/v1/company/webhook': 'tenant',
  'DELETE /api/v1/company/webhook': 'tenant',
  'GET /api/v1/company/webhooks/log': 'tenant',
  'POST /api/v1/partner/deliveries': 'apiKey',
  'GET /api/v1/partner/deliveries/:trackingCode': 'apiKey',
};

interface Layer {
  rawPath?: string;
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: Layer[] };
}

/** Reads "METHOD /path" for every route from Express 5's router stack. */
function listRoutes(app: Express): string[] {
  const found: string[] = [];
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        const path = (prefix + layer.route.path).replace(/(.)\/$/, '$1');
        for (const method of Object.keys(layer.route.methods)) {
          if (method !== '_all') found.push(`${method.toUpperCase()} ${path}`);
        }
      } else if (layer.handle?.stack) {
        // A mounted router: its mount path (rawPath) prefixes its routes.
        const mount = layer.rawPath && layer.rawPath !== '/' ? layer.rawPath : '';
        walk(layer.handle.stack, prefix + mount);
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, '');
  return [...new Set(found)].sort();
}

const tokens = createTokenService({
  accessSecret: 'test-access-secret-that-is-long-enough-123456',
  refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
});
const runId = newRunId();
const newPhone = phoneFactory('69');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';

interface Company {
  id: string;
  name: string;
  slug: string;
  admin: string;
  staff: string;
  driverUser: string;
  driverId: string;
  /** A delivery of this company, assigned to its driver. */
  deliveryId: string;
  /** An API key of this company. */
  apiKeyId: string;
  webhookUrl: string;
  /** Everything that identifies this company or its people, for leak checks. */
  markers: string[];
}

type Role = 'admin' | 'staff' | 'driver';
const ROLES: Role[] = ['admin', 'staff', 'driver'];

describe.skipIf(!url)('tenant isolation suite (REST, integration)', () => {
  let pool: pg.Pool; // owner: fixtures and checks
  let appPool: pg.Pool; // gaarsi_app: what the API runs as
  let app: Express;
  let a: Company;
  let b: Company;
  let superAdmin: string;

  async function newUser(platformRole = 'NONE'): Promise<{ id: string; phone: string }> {
    const phone = newPhone();
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Isolation Test', $1, $2, $3) RETURNING id`,
      [phone, HASH, platformRole],
    );
    return { id: rows[0].id, phone };
  }

  async function seedCompany(label: string): Promise<Company> {
    const name = `Isolation ${label} ${runId}`;
    const slug = `isolation-${label.toLowerCase()}-${runId}`;
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, 'ACTIVE', $3, now()) RETURNING id`,
      [name, slug, superAdmin],
    );
    const id = rows[0].id as string;
    const [admin, staff, driverUser] = [await newUser(), await newUser(), await newUser()];
    await pool.query(
      `INSERT INTO company_members (company_id, user_id, role)
       VALUES ($1, $2, 'COMPANY_ADMIN'), ($1, $3, 'COMPANY_STAFF'), ($1, $4, 'DRIVER')`,
      [id, admin.id, staff.id, driverUser.id],
    );
    await pool.query(`INSERT INTO company_settings (company_id, base_fee) VALUES ($1, 2.5)`, [id]);
    const driver = await pool.query(
      `INSERT INTO drivers (company_id, user_id, vehicle_type, plate_number)
       VALUES ($1, $2, 'Motorbike', $3) RETURNING id`,
      [id, driverUser.id, `PL-${label}-${runId}`],
    );
    const driverId = driver.rows[0].id as string;
    const delivery = await pool.query(
      `INSERT INTO deliveries (company_id, contact_name, contact_phone, tracking_code,
         pickup_point, pickup_text, dropoff_point, dropoff_text, recipient_name, recipient_phone,
         parcel_description, size_category, distance_m, fee_amount, currency, created_by,
         status, driver_id, assigned_at)
       VALUES ($1, 'Isolation Contact', '+252634000999', $2,
         ST_MakePoint(43.06, 9.94)::geography, 'Pickup ' || $3,
         ST_MakePoint(43.08, 9.95)::geography, 'Dropoff ' || $3,
         'Recipient ' || $3, '+252634000998', 'Parcel ' || $3, 'SMALL', 2500, 4.0, 'USD', $4,
         'ASSIGNED', $5, now())
       RETURNING id`,
      [
        id,
        `ISO${label}${runId}`
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 16)
          .padEnd(10, 'X'),
        `${label}-${runId}`,
        admin.id,
        driverId,
      ],
    );
    const deliveryId = delivery.rows[0].id as string;
    const webhookUrl = `http://localhost:9/hook-${label}-${runId}`;
    await pool.query(`UPDATE company_settings SET webhook_url = $2 WHERE company_id = $1`, [
      id,
      webhookUrl,
    ]);
    const key = await pool.query(
      `INSERT INTO api_keys (company_id, name, prefix, key_hash, created_by)
       VALUES ($1, $2, 'abcd2345', encode(sha256(convert_to($2 || gen_random_uuid()::text, 'UTF8')), 'hex'), $3)
       RETURNING id`,
      [id, `Key ${label}-${runId}`, admin.id],
    );
    const apiKeyId = key.rows[0].id as string;
    await pool.query(
      `INSERT INTO webhook_deliveries (company_id, delivery_id, event_type, payload, status)
       VALUES ($1, $2, 'delivery.created', '{}', 'FAILED')`,
      [id, deliveryId],
    );
    return {
      id,
      name,
      slug,
      admin: admin.id,
      staff: staff.id,
      driverUser: driverUser.id,
      driverId,
      deliveryId,
      apiKeyId,
      webhookUrl,
      markers: [
        apiKeyId,
        webhookUrl,
        `Key ${label}-${runId}`,
        deliveryId,
        `Pickup ${label}-${runId}`,
        `Parcel ${label}-${runId}`,
        id,
        name,
        slug,
        admin.id,
        staff.id,
        driverUser.id,
        driverId,
        admin.phone,
        staff.phone,
        driverUser.phone,
        `PL-${label}-${runId}`,
      ],
    };
  }

  const userOf = (c: Company, role: Role) =>
    role === 'admin' ? c.admin : role === 'staff' ? c.staff : c.driverUser;

  async function bearer(userId: string): Promise<string> {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    const token = await tokens.signAccessToken({
      sub: userId,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    });
    return `Bearer ${token}`;
  }

  /** A response must not contain anything that identifies company B or its people. */
  function expectNoLeak(res: request.Response, label: string) {
    const text = JSON.stringify(res.body) + JSON.stringify(res.headers);
    for (const marker of b.markers) {
      expect(text.includes(marker), `${label} leaked B's "${marker}"`).toBe(false);
    }
  }

  /** Ways a caller might try to point a request at company B. */
  const aimAtB = () => ({
    query: { companyId: b.id, company_id: b.id, tenant: b.id },
    headers: { 'X-Company-Id': b.id, 'X-Tenant-Id': b.id },
  });

  async function call(method: string, path: string, userId: string, body?: object) {
    const auth = await bearer(userId);
    const { query, headers } = aimAtB();
    const req =
      method === 'GET'
        ? request(app).get(path)
        : method === 'DELETE'
          ? request(app).delete(path)
          : (method === 'PATCH'
              ? request(app).patch(path)
              : method === 'PUT'
                ? request(app).put(path)
                : request(app).post(path)
            ).send(body ?? {});
    const res = await req.query(query).set(headers).set('Authorization', auth);
    expectNoLeak(res, `${method} ${path}`);
    return res;
  }

  /** Isolation cases for every tenant route, run as each of A's roles. */
  const CASES: Record<string, (role: Role) => Promise<void>> = {
    'GET /api/v1/company/settings': async (role) => {
      const res = await call('GET', '/api/v1/company/settings', userOf(a, role));
      if (role === 'driver') {
        expect(res.status).toBe(403);
        return;
      }
      expect(res.status).toBe(200);
      expect(res.body.company.id).toBe(a.id);
    },

    'PATCH /api/v1/company/settings': async (role) => {
      const settingsOf = async (companyId: string) =>
        (
          await pool.query(
            `SELECT c.name, s.base_fee, s.assignment_timeout_min FROM companies c
             JOIN company_settings s ON s.company_id = c.id WHERE c.id = $1`,
            [companyId],
          )
        ).rows[0];
      const bBefore = await settingsOf(b.id);
      const aimed = await call('PATCH', '/api/v1/company/settings', userOf(a, role), {
        baseFee: '9.99',
        companyId: b.id,
      });
      expect(aimed.status).toBe(role === 'admin' ? 400 : 403);
      const res = await call('PATCH', '/api/v1/company/settings', userOf(a, role), {
        assignmentTimeoutMin: 11,
      });
      if (role !== 'admin') {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).toBe(200);
        expect(res.body.company.id).toBe(a.id);
        expect((await settingsOf(a.id)).assignment_timeout_min).toBe(11);
      }
      expect(await settingsOf(b.id)).toEqual(bBefore);
    },

    'GET /api/v1/company/staff': async (role) => {
      const res = await call('GET', '/api/v1/company/staff', userOf(a, role));
      if (role !== 'admin') {
        expect(res.status).toBe(403);
        return;
      }
      expect(res.status).toBe(200);
      const users = (res.body.data as Array<{ userId: string }>).map((m) => m.userId);
      expect(users).toEqual(expect.arrayContaining([a.admin, a.staff]));
      expect(users).not.toContain(b.admin);
    },

    'POST /api/v1/company/staff': async (role) => {
      const countB = async () =>
        (
          await pool.query(`SELECT count(*)::int AS n FROM company_members WHERE company_id = $1`, [
            b.id,
          ])
        ).rows[0].n;
      const before = await countB();
      const aimed = await call('POST', '/api/v1/company/staff', userOf(a, role), {
        fullName: 'Aimed At B',
        phone: newPhone(),
        companyId: b.id,
      });
      expect(aimed.status).toBe(role === 'admin' ? 400 : 403);
      const phone = newPhone();
      const res = await call('POST', '/api/v1/company/staff', userOf(a, role), {
        fullName: 'New Staff',
        phone,
      });
      if (role !== 'admin') {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).toBe(201);
        const created = await pool.query(
          `SELECT m.company_id FROM company_members m JOIN users u ON u.id = m.user_id
           WHERE u.phone = $1`,
          [phone],
        );
        expect(created.rows).toEqual([{ company_id: a.id }]);
      }
      expect(await countB()).toBe(before);
    },

    'PATCH /api/v1/company/staff/:id': async (role) => {
      const membership = async (companyId: string, userId: string) =>
        (
          await pool.query(
            `SELECT id, role, status FROM company_members WHERE company_id = $1 AND user_id = $2`,
            [companyId, userId],
          )
        ).rows[0];
      const bStaff = await membership(b.id, b.staff);
      const aimed = await call('PATCH', `/api/v1/company/staff/${bStaff.id}`, userOf(a, role), {
        role: 'COMPANY_ADMIN',
        status: 'DISABLED',
      });
      expect(aimed.status).toBe(role === 'admin' ? 404 : 403);
      expect(await membership(b.id, b.staff)).toEqual(bStaff);

      const aStaff = await membership(a.id, a.staff);
      const own = await call('PATCH', `/api/v1/company/staff/${aStaff.id}`, userOf(a, role), {
        role: 'COMPANY_STAFF',
      });
      expect(own.status).toBe(role === 'admin' ? 200 : 403);
    },

    'GET /api/v1/company/drivers': async (role) => {
      const res = await call('GET', '/api/v1/company/drivers', userOf(a, role));
      if (role === 'driver') {
        expect(res.status).toBe(403);
        return;
      }
      expect(res.status).toBe(200);
      const ids = (res.body.data as Array<{ id: string }>).map((d) => d.id);
      expect(ids).toContain(a.driverId);
      expect(ids).not.toContain(b.driverId);
    },

    'POST /api/v1/company/drivers': async (role) => {
      const before = await pool.query(
        `SELECT count(*)::int AS n FROM drivers WHERE company_id = $1`,
        [b.id],
      );
      // An explicit companyId in the body is refused outright (strict schema).
      const aimed = await call('POST', '/api/v1/company/drivers', userOf(a, role), {
        fullName: 'Aimed At B',
        phone: newPhone(),
        vehicleType: 'Motorbike',
        companyId: b.id,
      });
      expect(aimed.status).toBe(role === 'admin' ? 400 : 403);

      // A valid request lands in A, never in B, whatever the query and headers say.
      const phone = newPhone();
      const res = await call('POST', '/api/v1/company/drivers', userOf(a, role), {
        fullName: 'New Driver',
        phone,
        vehicleType: 'Motorbike',
      });
      if (role !== 'admin') {
        expect(res.status).toBe(403);
      } else {
        expect(res.status).toBe(201);
        const created = await pool.query(
          `SELECT d.company_id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = $1`,
          [phone],
        );
        expect(created.rows).toEqual([{ company_id: a.id }]);
      }
      const after = await pool.query(
        `SELECT count(*)::int AS n FROM drivers WHERE company_id = $1`,
        [b.id],
      );
      expect(after.rows[0].n).toBe(before.rows[0].n);
    },

    'PATCH /api/v1/company/drivers/:id': async (role) => {
      const statusOf = async (driverId: string) =>
        (
          await pool.query(
            `SELECT m.status, d.vehicle_type FROM drivers d JOIN company_members m
               ON m.user_id = d.user_id AND m.company_id = d.company_id WHERE d.id = $1`,
            [driverId],
          )
        ).rows[0];
      const bBefore = await statusOf(b.driverId);
      // B's driver, addressed directly by its id: invisible to A (404 for an admin).
      const aimed = await call('PATCH', `/api/v1/company/drivers/${b.driverId}`, userOf(a, role), {
        vehicleType: 'Hijacked',
        status: 'DISABLED',
      });
      expect(aimed.status).toBe(role === 'admin' ? 404 : 403);
      expect(await statusOf(b.driverId)).toEqual(bBefore);

      // A's own driver: admins may edit it, whatever the query and headers say.
      const own = await call('PATCH', `/api/v1/company/drivers/${a.driverId}`, userOf(a, role), {
        vehicleType: 'Motorbike',
      });
      expect(own.status).toBe(role === 'admin' ? 200 : 403);
      if (role === 'admin') expect(own.body.driver.id).toBe(a.driverId);
    },

    // ---- Deliveries (Phase 06) ----

    'POST /api/v1/deliveries/quote': async (role) => {
      // Staff quote with their own company's prices; a companyId for B is ignored.
      const res = await call('POST', '/api/v1/deliveries/quote', userOf(a, role), {
        companyId: b.id,
        pickup: { lat: 9.94, lng: 43.06 },
        dropoff: { lat: 9.95, lng: 43.08 },
      });
      if (role === 'driver') return void expect(res.status).toBe(403);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ currency: 'USD' });
      expect(Number(res.body.feeAmount)).toBeGreaterThanOrEqual(2.5); // A's base fee
    },

    'GET /api/v1/deliveries/:id': async (role) => {
      const aimed = await call('GET', `/api/v1/deliveries/${b.deliveryId}`, userOf(a, role));
      expect(aimed.status).toBe(404);
      const own = await call('GET', `/api/v1/deliveries/${a.deliveryId}`, userOf(a, role));
      expect(own.status).toBe(200); // the driver: it is assigned to them
      expect(own.body.delivery.id).toBe(a.deliveryId);
    },

    'GET /api/v1/deliveries/:id/events': async (role) => {
      const aimed = await call('GET', `/api/v1/deliveries/${b.deliveryId}/events`, userOf(a, role));
      expect(aimed.status).toBe(404);
      const own = await call('GET', `/api/v1/deliveries/${a.deliveryId}/events`, userOf(a, role));
      expect(own.status).toBe(200);
    },

    'POST /api/v1/deliveries/:id/cancel': async (role) => {
      const aimed = await call(
        'POST',
        `/api/v1/deliveries/${b.deliveryId}/cancel`,
        userOf(a, role),
      );
      expect(aimed.status).toBe(role === 'driver' ? 403 : 404);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },

    'GET /api/v1/company/deliveries': async (role) => {
      const res = await call('GET', '/api/v1/company/deliveries', userOf(a, role));
      if (role === 'driver') return void expect(res.status).toBe(403);
      expect(res.status).toBe(200);
      const ids = (res.body.data as Array<{ id: string }>).map((d) => d.id);
      expect(ids).toContain(a.deliveryId);
      const companies = await pool.query(
        `SELECT DISTINCT company_id FROM deliveries WHERE id = ANY($1::uuid[])`,
        [ids],
      );
      expect(companies.rows).toEqual([{ company_id: a.id }]);
    },

    'POST /api/v1/company/deliveries': async (role) => {
      const countB = async () =>
        (
          await pool.query(`SELECT count(*)::int AS n FROM deliveries WHERE company_id = $1`, [
            b.id,
          ])
        ).rows[0].n;
      const before = await countB();
      const body = {
        customer: { fullName: 'Walk-in Customer', phone: '+252634000777' },
        pickup: { lat: 9.94, lng: 43.06, text: 'Borama market' },
        dropoff: { lat: 9.95, lng: 43.08, text: 'Amoud road' },
        recipientName: 'Hodan Ali',
        recipientPhone: '+252634000778',
        parcelDescription: 'Documents',
        sizeCategory: 'SMALL',
      };
      // Naming a company in the body is refused outright (BR-03).
      const aimed = await call('POST', '/api/v1/company/deliveries', userOf(a, role), {
        ...body,
        companyId: b.id,
      });
      expect(aimed.status).toBe(role === 'driver' ? 403 : 400);
      const res = await call('POST', '/api/v1/company/deliveries', userOf(a, role), body);
      expect(res.status).toBe(role === 'driver' ? 403 : 201);
      if (role !== 'driver') expect(res.body.delivery.company.id).toBe(a.id);
      expect(await countB()).toBe(before);
    },

    'GET /api/v1/company/deliveries/:id': async (role) => {
      const aimed = await call(
        'GET',
        `/api/v1/company/deliveries/${b.deliveryId}`,
        userOf(a, role),
      );
      expect(aimed.status).toBe(role === 'driver' ? 403 : 404);
    },

    'GET /api/v1/company/deliveries/:id/eligible-drivers': async (role) => {
      const path = (id: string) => `/api/v1/company/deliveries/${id}/eligible-drivers`;
      const aimed = await call('GET', path(b.deliveryId), userOf(a, role));
      expect(aimed.status).toBe(role === 'driver' ? 403 : 404);
      const own = await call('GET', path(a.deliveryId), userOf(a, role));
      expect(own.status).toBe(role === 'driver' ? 403 : 200);
    },

    'POST /api/v1/company/deliveries/:id/assign': async (role) => {
      const path = (id: string) => `/api/v1/company/deliveries/${id}/assign`;
      // B's delivery to A's driver, and A's delivery to B's driver: both invisible.
      const aimed = await call('POST', path(b.deliveryId), userOf(a, role), {
        driverId: a.driverId,
      });
      expect(aimed.status).toBe(role === 'driver' ? 403 : 404);
      const theirs = await call('POST', path(a.deliveryId), userOf(a, role), {
        driverId: b.driverId,
      });
      expect(theirs.status).toBe(role === 'driver' ? 403 : 404);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
      const own = await pool.query(`SELECT driver_id FROM deliveries WHERE id = $1`, [
        a.deliveryId,
      ]);
      expect(own.rows[0].driver_id).toBe(a.driverId);
    },

    'POST /api/v1/company/deliveries/:id/unassign': async (role) => {
      const aimed = await call(
        'POST',
        `/api/v1/company/deliveries/${b.deliveryId}/unassign`,
        userOf(a, role),
      );
      expect(aimed.status).toBe(role === 'driver' ? 403 : 404);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },

    'GET /api/v1/driver/me': async (role) => {
      const res = await call('GET', '/api/v1/driver/me', userOf(a, role));
      if (role !== 'driver') return void expect(res.status).toBe(403);
      expect(res.status).toBe(200);
      expect(res.body.driver.id).toBe(a.driverId);
    },

    'PATCH /api/v1/driver/me': async (role) => {
      const res = await call('PATCH', '/api/v1/driver/me', userOf(a, role), {
        vehicleType: 'Motorbike',
        plateNumber: `PL-A-${runId}`,
      });
      expect(res.status).toBe(role === 'driver' ? 200 : 403);
      const bDriver = await pool.query(`SELECT vehicle_type FROM drivers WHERE id = $1`, [
        b.driverId,
      ]);
      expect(bDriver.rows[0].vehicle_type).toBe('Motorbike');
    },

    'PATCH /api/v1/driver/availability': async (role) => {
      const res = await call('PATCH', '/api/v1/driver/availability', userOf(a, role), {
        availability: 'OFFLINE',
      });
      expect(res.status).toBe(role === 'driver' ? 200 : 403);
      if (role === 'driver') expect(res.body.availability).toBe('OFFLINE');
    },

    'GET /api/v1/driver/deliveries': async (role) => {
      const res = await call('GET', '/api/v1/driver/deliveries', userOf(a, role));
      if (role !== 'driver') return void expect(res.status).toBe(403);
      expect(res.status).toBe(200);
      expect((res.body.data as Array<{ id: string }>).map((d) => d.id)).toEqual([a.deliveryId]);
    },

    'GET /api/v1/driver/pool': async (role) => {
      const res = await call('GET', '/api/v1/driver/pool', userOf(a, role));
      expect(res.status).toBe(role === 'driver' ? 200 : 403);
    },

    'POST /api/v1/driver/pool/:id/claim': async (role) => {
      const res = await call('POST', `/api/v1/driver/pool/${b.deliveryId}/claim`, userOf(a, role));
      expect([403, 404]).toContain(res.status);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },

    'POST /api/v1/driver/deliveries/:id/accept': async (role) => {
      const res = await call(
        'POST',
        `/api/v1/driver/deliveries/${b.deliveryId}/accept`,
        userOf(a, role),
      );
      expect(res.status).toBe(role === 'driver' ? 404 : 403);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },

    'POST /api/v1/driver/deliveries/:id/decline': async (role) => {
      const res = await call(
        'POST',
        `/api/v1/driver/deliveries/${b.deliveryId}/decline`,
        userOf(a, role),
      );
      expect(res.status).toBe(role === 'driver' ? 404 : 403);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },

    'POST /api/v1/driver/deliveries/:id/status': async (role) => {
      const res = await call(
        'POST',
        `/api/v1/driver/deliveries/${b.deliveryId}/status`,
        userOf(a, role),
        { status: 'FAILED', reason: 'Hijack attempt' },
      );
      expect(res.status).toBe(role === 'driver' ? 404 : 403);
      expect(await statusOfDelivery(b.deliveryId)).toBe('ASSIGNED');
    },
  };

  CASES['GET /api/v1/company/dashboard'] = async (role) => {
    const res = await call('GET', '/api/v1/company/dashboard', userOf(a, role));
    if (role === 'driver') return void expect(res.status).toBe(403);
    expect(res.status).toBe(200);
    // Exactly A's active drivers; B's are never counted.
    const own = await pool.query(
      `SELECT count(*)::int AS n FROM drivers d JOIN company_members m
         ON m.company_id = d.company_id AND m.user_id = d.user_id
       WHERE d.company_id = $1 AND m.status = 'ACTIVE'`,
      [a.id],
    );
    expect(res.body.drivers.total).toBe(own.rows[0].n);
  };

  CASES['GET /api/v1/company/reports/summary'] = async (role) => {
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const path = `/api/v1/company/reports/summary?from=${day(-30)}&to=${day(1)}`;
    const json = await call('GET', path, userOf(a, role));
    const csv = await call('GET', `${path}&format=csv`, userOf(a, role));
    if (role === 'driver') {
      expect([json.status, csv.status]).toEqual([403, 403]);
      return;
    }
    expect(json.status).toBe(200);
    expect(csv.status).toBe(200);
    expect(csv.text).not.toContain(`Pickup B-${runId}`);
  };

  CASES['GET /api/v1/company/audit-logs'] = async (role) => {
    const res = await call('GET', '/api/v1/company/audit-logs', userOf(a, role));
    expect(res.status).toBe(role === 'admin' ? 200 : 403);
  };

  // ---- Integrations (Order 66): Company Admins only ----
  const adminOnly = (res: request.Response, role: Role, ok: number) =>
    expect(res.status).toBe(role === 'admin' ? ok : 403);
  const webhookOf = async (companyId: string) =>
    (
      await pool.query(`SELECT webhook_url FROM company_settings WHERE company_id = $1`, [
        companyId,
      ])
    ).rows[0].webhook_url as string | null;

  CASES['GET /api/v1/company/api-keys'] = async (role) => {
    const res = await call('GET', '/api/v1/company/api-keys', userOf(a, role));
    adminOnly(res, role, 200);
    if (role === 'admin')
      expect((res.body.data as Array<{ id: string }>).map((k) => k.id)).toContain(a.apiKeyId);
  };

  CASES['POST /api/v1/company/api-keys'] = async (role) => {
    const res = await call('POST', '/api/v1/company/api-keys', userOf(a, role), { name: 'Mine' });
    adminOnly(res, role, 201);
    if (role === 'admin') {
      const row = await pool.query(`SELECT company_id FROM api_keys WHERE id = $1`, [
        res.body.apiKey.id,
      ]);
      expect(row.rows[0].company_id).toBe(a.id);
    }
  };

  CASES['DELETE /api/v1/company/api-keys/:id'] = async (role) => {
    const res = await call('DELETE', `/api/v1/company/api-keys/${b.apiKeyId}`, userOf(a, role));
    expect(res.status).toBe(role === 'admin' ? 404 : 403);
    const key = await pool.query(`SELECT revoked_at FROM api_keys WHERE id = $1`, [b.apiKeyId]);
    expect(key.rows[0].revoked_at).toBeNull();
  };

  CASES['GET /api/v1/company/webhook'] = async (role) => {
    const res = await call('GET', '/api/v1/company/webhook', userOf(a, role));
    adminOnly(res, role, 200);
  };

  CASES['PUT /api/v1/company/webhook'] = async (role) => {
    const res = await call('PUT', '/api/v1/company/webhook', userOf(a, role), {
      url: `http://localhost:9/hook-A-${runId}`,
    });
    adminOnly(res, role, 200);
    expect(await webhookOf(b.id)).toBe(b.webhookUrl);
  };

  CASES['DELETE /api/v1/company/webhook'] = async (role) => {
    const res = await call('DELETE', '/api/v1/company/webhook', userOf(a, role));
    adminOnly(res, role, 204);
    expect(await webhookOf(b.id)).toBe(b.webhookUrl);
  };

  CASES['GET /api/v1/company/webhooks/log'] = async (role) => {
    const res = await call('GET', '/api/v1/company/webhooks/log', userOf(a, role));
    adminOnly(res, role, 200);
    if (role === 'admin')
      for (const entry of res.body.data as Array<{ deliveryId: string }>)
        expect(entry.deliveryId).not.toBe(b.deliveryId);
  };

  const statusOfDelivery = async (id: string) =>
    (await pool.query(`SELECT status FROM deliveries WHERE id = $1`, [id])).rows[0]
      .status as string;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    app = createApp({
      auth: createAuthService(appPool, tokens),
      company: createCompanyService(appPool),
      drivers: createDriversService(appPool),
      onboarding: createOnboardingService(appPool),
      deliveries: createDeliveriesService(appPool),
      profile: createProfileService(appPool),
      reports: createReportsService(appPool),
      integrations: createIntegrationsService(appPool, {
        secretBox: createSecretBox('isolation-test-encryption-key-long-enough'),
      }),
      adminPool: appPool,
      rateLimits: GENEROUS_LIMITS,
    });
    superAdmin = (await newUser('SUPER_ADMIN')).id;
    a = await seedCompany('A');
    b = await seedCompany('B');
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  describe('route table (a new endpoint without a classification or test fails CI)', () => {
    it('lists exactly the routes the app serves', () => {
      expect(listRoutes(app)).toEqual(Object.keys(ROUTE_TABLE).sort());
    });

    it('every tenant route has an isolation case', () => {
      const tenantRoutes = Object.keys(ROUTE_TABLE).filter((r) => ROUTE_TABLE[r] === 'tenant');
      expect(tenantRoutes.filter((r) => !CASES[r])).toEqual([]);
      expect(Object.keys(CASES).sort()).toEqual(tenantRoutes.sort());
    });
  });

  const tenantRoutes = Object.keys(ROUTE_TABLE).filter((r) => ROUTE_TABLE[r] === 'tenant');
  describe.each(tenantRoutes)('%s', (route) => {
    it.each(ROLES)("as company A's %s: never sees or changes B", async (role) => {
      await CASES[route]!(role);
    });
  });

  describe('company B is untouched and still sees only itself', () => {
    it("B's admin lists only B's drivers (none of A's, including any A just created)", async () => {
      const res = await request(app)
        .get('/api/v1/company/drivers')
        .query({ companyId: a.id })
        .set('Authorization', await bearer(b.admin));
      expect(res.status).toBe(200);
      const companies = await pool.query(
        `SELECT DISTINCT company_id FROM drivers WHERE id = ANY($1::uuid[])`,
        [(res.body.data as Array<{ id: string }>).map((d) => d.id)],
      );
      expect(companies.rows).toEqual([{ company_id: b.id }]);
    });

    it("B's settings are unchanged", async () => {
      const res = await request(app)
        .get('/api/v1/company/settings')
        .set('Authorization', await bearer(b.admin));
      expect(res.status).toBe(200);
      expect(res.body.company).toMatchObject({ id: b.id, name: b.name, slug: b.slug });
    });
  });

  describe('partner routes take an API key, never a sign-in', () => {
    const keyRoutes = Object.keys(ROUTE_TABLE).filter((r) => ROUTE_TABLE[r] === 'apiKey');
    it.each(keyRoutes)('%s answers 401 to A admin, staff and driver tokens', async (route) => {
      const [method, path] = route.split(' ') as [string, string];
      for (const role of ROLES) {
        const res = await call(
          method,
          path.replace(':trackingCode', 'GAAAAAAAAAAA'),
          userOf(a, role),
        );
        expect(res.status, role).toBe(401);
      }
    });
  });

  describe('customer routes are closed to every company role', () => {
    const customerRoutes = Object.keys(ROUTE_TABLE).filter((r) => ROUTE_TABLE[r] === 'customer');
    it.each(customerRoutes)('%s answers 403 to A admin, staff and driver', async (route) => {
      const [method, path] = route.split(' ') as [string, string];
      for (const role of ROLES) {
        const res = await call(method, path.replace(':id', a.deliveryId), userOf(a, role));
        expect(res.status, role).toBe(403);
      }
    });
  });

  describe('platform routes are closed to every company role', () => {
    const platformRoutes = Object.keys(ROUTE_TABLE).filter((r) => ROUTE_TABLE[r] === 'platform');
    it.each(platformRoutes)('%s answers 403 to A admin, staff and driver', async (route) => {
      const [method, path] = route.split(' ') as [string, string];
      for (const role of ROLES) {
        const res = await call(method, path, userOf(a, role));
        expect(res.status, role).toBe(403);
      }
    });
  });

  it('a company role cannot use another membership to switch tenant: two memberships → 403', async () => {
    // A user in both A and B has no single tenant, so company routes refuse instead of guessing.
    const both = await newUser();
    await pool.query(
      `INSERT INTO company_members (company_id, user_id, role)
       VALUES ($1, $3, 'COMPANY_ADMIN'), ($2, $3, 'COMPANY_ADMIN')`,
      [a.id, b.id, both.id],
    );
    const res = await request(app)
      .get('/api/v1/company/drivers')
      .query({ companyId: b.id })
      .set('Authorization', await bearer(both.id));
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain(b.driverId);
  });
});
