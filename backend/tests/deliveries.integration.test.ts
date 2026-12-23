// Deliveries through the real HTTP endpoints against gaarsi_test (Phase 06, tasks 61-65, 67):
// quotes (BR-08), creation and idempotency (BR-03, BR-11), the lifecycle (BR-01, BR-02, BR-06),
// assignment and eligibility (BR-04), the assignment timeout (BR-05), the open pool, the driver
// app and saved places. Runs as gaarsi_app, so Row-Level Security applies throughout.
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
import {
  createDeliveriesService,
  type DeliveriesService,
  type DeliveryChange,
} from '../src/modules/deliveries/deliveries.service.js';
import { canTransition, nextStatuses } from '../src/modules/deliveries/lifecycle.js';
import { createProfileService } from '../src/modules/deliveries/profile.service.js';
import { createReportsService, csvCell } from '../src/modules/deliveries/reports.service.js';
import { newTrackingCode } from '../src/modules/deliveries/tracking.js';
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
const newPhone = phoneFactory('74');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';

// Borama: the market to Amoud University road, about 2 km.
const BORAMA_MARKET = { lat: 9.9356, lng: 43.1828 };
const AMOUD_ROAD = { lat: 9.9512, lng: 43.1942 };

describe('lifecycle rules (BR-01)', () => {
  it('allows only the documented changes, each by its actor', () => {
    expect(canTransition('PENDING', 'ASSIGNED', 'COMPANY')).toBe(true);
    expect(canTransition('PENDING', 'ASSIGNED', 'DRIVER')).toBe(false);
    expect(canTransition('ASSIGNED', 'ACCEPTED', 'DRIVER')).toBe(true);
    expect(canTransition('ASSIGNED', 'PENDING', 'SYSTEM')).toBe(true);
    expect(canTransition('ACCEPTED', 'CANCELLED', 'CUSTOMER')).toBe(true);
    // BR-06: never after pickup, by anyone.
    for (const actor of ['CUSTOMER', 'COMPANY', 'DRIVER', 'SYSTEM'] as const) {
      expect(canTransition('PICKED_UP', 'CANCELLED', actor)).toBe(false);
      expect(canTransition('IN_TRANSIT', 'CANCELLED', actor)).toBe(false);
    }
    expect(canTransition('PICKED_UP', 'DELIVERED', 'DRIVER')).toBe(false); // no skipping
    expect(canTransition('DELIVERED', 'FAILED', 'DRIVER')).toBe(false); // final
    expect(nextStatuses('IN_TRANSIT', 'DRIVER').sort()).toEqual(['DELIVERED', 'FAILED']);
  });

  it('CSV cells are quoted, and formulas neutralised', () => {
    expect(csvCell('Hargeisa, road 1')).toBe('"Hargeisa, road 1"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+252634000000')).toBe("'+252634000000");
    expect(csvCell(null)).toBe('');
  });

  it('tracking codes are random, 12 characters, without look-alike characters (BR-11)', () => {
    const codes = new Set(Array.from({ length: 500 }, newTrackingCode));
    expect(codes.size).toBe(500);
    for (const c of codes) expect(c).toMatch(/^G[A-HJ-NP-Z2-9]{11}$/);
  });
});

describe.skipIf(!url)('deliveries (integration)', () => {
  let pool: pg.Pool; // owner: fixtures and checks
  let appPool: pg.Pool; // gaarsi_app: what the API runs as
  let app: Express;
  let deliveries: DeliveriesService;
  const changes: DeliveryChange[] = [];

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    deliveries = createDeliveriesService(appPool);
    deliveries.onChange((c) => changes.push(c));
    app = createApp({
      auth: createAuthService(appPool, tokens),
      deliveries,
      profile: createProfileService(appPool),
      reports: createReportsService(appPool),
      rateLimits: GENEROUS_LIMITS,
    });
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  async function newUser(platformRole = 'NONE', fullName = 'Delivery Test') {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [fullName, newPhone(), HASH, platformRole],
    );
    return rows[0].id as string;
  }

  interface Fleet {
    id: string;
    name: string;
    admin: string;
    staff: string;
    drivers: Array<{ userId: string; id: string }>;
  }

  async function newFleet(
    opts: { status?: string; drivers?: number; openPool?: boolean; max?: number } = {},
  ): Promise<Fleet> {
    const approver = await newUser('SUPER_ADMIN');
    const status = opts.status ?? 'ACTIVE';
    const name = `Borama Express ${runId}-${++seq}`;
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        name,
        `borama-express-${runId}-${seq}`,
        status,
        status === 'PENDING' ? null : approver,
        status === 'PENDING' ? null : new Date(),
      ],
    );
    const id = rows[0].id as string;
    await pool.query(
      `INSERT INTO company_settings (company_id, base_fee, per_km_fee, max_concurrent_per_driver,
                                     open_pool_enabled)
       VALUES ($1, 1.50, 0.40, $2, $3)`,
      [id, opts.max ?? 3, opts.openPool ?? false],
    );
    const member = async (role: string, fullName: string) => {
      const userId = await newUser('NONE', fullName);
      await pool.query(
        `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`,
        [id, userId, role],
      );
      return userId;
    };
    const admin = await member('COMPANY_ADMIN', 'Hodan Warsame');
    const staff = await member('COMPANY_STAFF', 'Ali Farah');
    const drivers = [];
    for (let i = 0; i < (opts.drivers ?? 2); i++) {
      const userId = await member('DRIVER', `Driver ${i + 1} ${seq}`);
      const d = await pool.query(
        `INSERT INTO drivers (company_id, user_id, vehicle_type, availability, last_location,
                              last_location_at)
         VALUES ($1, $2, 'Motorbike', 'ONLINE',
                 ST_MakePoint($3, $4)::geography, now()) RETURNING id`,
        // Driver 1 is nearest the market; each next one further away.
        [id, userId, BORAMA_MARKET.lng + 0.01 * (i + 1), BORAMA_MARKET.lat],
      );
      drivers.push({ userId, id: d.rows[0].id as string });
    }
    return { id, name, admin, staff, drivers };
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

  const as = (userId: string) => ({
    get: async (path: string) =>
      request(app)
        .get(path)
        .set('Authorization', await bearer(userId)),
    post: async (path: string, body: object = {}, headers: Record<string, string> = {}) =>
      request(app)
        .post(path)
        .set('Authorization', await bearer(userId))
        .set(headers)
        .send(body),
    patch: async (path: string, body: object) =>
      request(app)
        .patch(path)
        .set('Authorization', await bearer(userId))
        .send(body),
    delete: async (path: string) =>
      request(app)
        .delete(path)
        .set('Authorization', await bearer(userId)),
  });

  const order = (companyId: string, overrides: Record<string, unknown> = {}) => ({
    companyId,
    pickup: { ...BORAMA_MARKET, text: 'Borama main market, shop 12', landmark: 'Near the mosque' },
    dropoff: { ...AMOUD_ROAD, text: 'Amoud road, blue gate' },
    recipientName: 'Faadumo Jaamac',
    recipientPhone: '+252634111222',
    parcelDescription: 'Two boxes of tea',
    sizeCategory: 'MEDIUM',
    ...overrides,
  });

  const statusOf = async (id: string) =>
    (await pool.query(`SELECT status, driver_id FROM deliveries WHERE id = $1`, [id])).rows[0] as {
      status: string;
      driver_id: string | null;
    };

  let fleet: Fleet;
  let customer: string;

  beforeEach(async () => {
    fleet = await newFleet();
    customer = await newUser('CUSTOMER', 'Amina Yusuf');
  });

  async function placeOrder(c = customer, f = fleet) {
    const res = await as(c).post('/api/v1/deliveries', order(f.id));
    expect(res.status).toBe(201);
    return res.body.delivery as { id: string; trackingCode: string; feeAmount: string };
  }

  async function assigned(driver = fleet.drivers[0]!) {
    const d = await placeOrder();
    const res = await as(fleet.staff).post(`/api/v1/company/deliveries/${d.id}/assign`, {
      driverId: driver.id,
    });
    expect(res.status).toBe(200);
    return d;
  }

  describe('companies and quotes (FR-CUS-01/02, BR-08, BR-10)', () => {
    it('lists ACTIVE companies only, and only to customers', async () => {
      const pending = await newFleet({ status: 'PENDING', drivers: 0 });
      const res = await as(customer).get('/api/v1/companies/available');
      expect(res.status).toBe(200);
      const names = (res.body.companies as Array<{ name: string }>).map((c) => c.name);
      expect(names).toContain(fleet.name);
      expect(names).not.toContain(pending.name);
      expect((await as(fleet.admin).get('/api/v1/companies/available')).status).toBe(403);
    });

    it('quotes base + per-km on the PostGIS distance, rounded to cents', async () => {
      const res = await as(customer).post('/api/v1/deliveries/quote', {
        companyId: fleet.id,
        pickup: BORAMA_MARKET,
        dropoff: AMOUD_ROAD,
      });
      expect(res.status).toBe(200);
      const { distanceM, feeAmount, currency } = res.body;
      expect(distanceM).toBeGreaterThan(2000);
      expect(distanceM).toBeLessThan(2400);
      expect(currency).toBe('USD');
      expect(feeAmount).toBe((1.5 + (0.4 * distanceM) / 1000).toFixed(2));
    });

    it('refuses suspended or pending companies, and points outside the service area', async () => {
      const suspended = await newFleet({ status: 'SUSPENDED', drivers: 0 });
      const quote = (companyId: string, dropoff = AMOUD_ROAD) =>
        as(customer).post('/api/v1/deliveries/quote', {
          companyId,
          pickup: BORAMA_MARKET,
          dropoff,
        });
      expect((await quote(suspended.id)).body.error.code).toBe('COMPANY_NOT_AVAILABLE');
      const nairobi = await quote(fleet.id, { lat: -1.29, lng: 36.82 });
      expect(nairobi.status).toBe(422);
      expect(nairobi.body.error.code).toBe('OUTSIDE_SERVICE_AREA');
    });
  });

  describe('creating deliveries (FR-CUS-01, FR-CMP-03, BR-03, BR-11)', () => {
    it('a customer creates one priced by the backend, with a random tracking code', async () => {
      const res = await as(customer).post('/api/v1/deliveries', order(fleet.id));
      expect(res.status).toBe(201);
      const d = res.body.delivery;
      expect(d).toMatchObject({
        status: 'PENDING',
        company: { id: fleet.id, name: fleet.name },
        customer: { fullName: 'Amina Yusuf' },
        pickupText: 'Borama main market, shop 12',
        pickupLandmark: 'Near the mosque',
        paymentMethod: 'CASH',
        driver: null,
        isDemo: false,
      });
      expect(d.trackingCode).toMatch(/^G[A-HJ-NP-Z2-9]{11}$/);
      const events = await as(customer).get(`/api/v1/deliveries/${d.id}/events`);
      expect(events.body.data).toMatchObject([{ fromStatus: null, toStatus: 'PENDING' }]);
      expect(changes.some((c) => c.deliveryId === d.id && c.status === 'PENDING')).toBe(true);
    });

    it('refuses a client-set fee or company for staff (strict body)', async () => {
      const withFee = await as(customer).post('/api/v1/deliveries', {
        ...order(fleet.id),
        feeAmount: '0.01',
      });
      expect(withFee.status).toBe(400);
    });

    it('the same Idempotency-Key returns the first delivery instead of a second', async () => {
      const key = { 'Idempotency-Key': `retry-${runId}-${seq}` };
      const first = await as(customer).post('/api/v1/deliveries', order(fleet.id), key);
      const again = await as(customer).post('/api/v1/deliveries', order(fleet.id), key);
      expect(first.status).toBe(201);
      expect(again.status).toBe(200);
      expect(again.body.delivery.id).toBe(first.body.delivery.id);
      const bad = await as(customer).post('/api/v1/deliveries', order(fleet.id), {
        'Idempotency-Key': 'no',
      });
      expect(bad.status).toBe(400);
    });

    it('staff enter one for a walk-in customer, in their own company, audited', async () => {
      const body: Record<string, unknown> = order(fleet.id);
      delete body.companyId; // staff never name a company (BR-03)
      const res = await as(fleet.staff).post('/api/v1/company/deliveries', {
        ...body,
        customer: { fullName: 'Cabdi Walk-in', phone: '+252634555666' },
      });
      expect(res.status).toBe(201);
      expect(res.body.delivery).toMatchObject({
        company: { id: fleet.id },
        customer: { fullName: 'Cabdi Walk-in', phone: '+252634555666' },
      });
      const audit = await pool.query(`SELECT action FROM audit_logs WHERE target_id = $1`, [
        res.body.delivery.id,
      ]);
      expect(audit.rows).toEqual([{ action: 'delivery.created' }]);
    });

    it('drivers and company staff cannot use the customer endpoint', async () => {
      for (const u of [fleet.admin, fleet.drivers[0]!.userId]) {
        expect((await as(u).post('/api/v1/deliveries', order(fleet.id))).status).toBe(403);
      }
    });
  });

  describe('reading (FR-CUS-03/05, FR-CMP-03)', () => {
    it('a customer sees only their own deliveries, newest first, a page at a time', async () => {
      const other = await newUser('CUSTOMER');
      const theirs = await placeOrder(other);
      const mine = [await placeOrder(), await placeOrder(), await placeOrder()];
      const first = await as(customer).get('/api/v1/deliveries/mine?limit=2');
      expect(first.status).toBe(200);
      expect(first.body.data.map((d: { id: string }) => d.id)).toEqual([mine[2]!.id, mine[1]!.id]);
      const next = await as(customer).get(
        `/api/v1/deliveries/mine?limit=2&cursor=${first.body.nextCursor}`,
      );
      expect(next.body.data.map((d: { id: string }) => d.id)).toEqual([mine[0]!.id]);
      expect(next.body.nextCursor).toBeNull();
      expect((await as(customer).get(`/api/v1/deliveries/${theirs.id}`)).status).toBe(404);
      expect((await as(customer).get('/api/v1/deliveries/mine?cursor=junk')).status).toBe(400);
    });

    it('the company searches by tracking code, recipient or customer', async () => {
      const d = await placeOrder();
      const byCode = await as(fleet.staff).get(
        `/api/v1/company/deliveries?q=${d.trackingCode.toLowerCase()}`,
      );
      expect(byCode.body.data.map((x: { id: string }) => x.id)).toEqual([d.id]);
      const byName = await as(fleet.staff).get('/api/v1/company/deliveries?q=Amina');
      expect(byName.body.data.length).toBeGreaterThanOrEqual(1);
      const pending = await as(fleet.staff).get('/api/v1/company/deliveries?status=DELIVERED');
      expect(pending.body.data).toEqual([]);
      // LIKE wildcards are literal.
      const wild = await as(fleet.staff).get('/api/v1/company/deliveries?q=%25');
      expect(wild.body.data).toEqual([]);
    });
  });

  describe('assignment (task 64, BR-04)', () => {
    it('lists online, active drivers under the limit, nearest first', async () => {
      const d = await placeOrder();
      await pool.query(`UPDATE drivers SET availability = 'OFFLINE' WHERE id = $1`, [
        fleet.drivers[1]!.id,
      ]);
      await newFleet(); // another company's online drivers never show
      const res = await as(fleet.staff).get(`/api/v1/company/deliveries/${d.id}/eligible-drivers`);
      expect(res.status).toBe(200);
      expect(res.body.data.map((x: { id: string }) => x.id)).toEqual([fleet.drivers[0]!.id]);
      expect(res.body.data[0]).toMatchObject({ activeDeliveries: 0, maxDeliveries: 3 });
      expect(res.body.data[0].distanceM).toBeGreaterThan(500);
    });

    it('assigns, then reassigns, auditing both; refuses offline drivers and full drivers', async () => {
      const f = await newFleet({ max: 1 });
      const c = await newUser('CUSTOMER');
      const d1 = await placeOrder(c, f);
      const d2 = await placeOrder(c, f);
      const assign = (id: string, driverId: string) =>
        as(f.admin).post(`/api/v1/company/deliveries/${id}/assign`, { driverId });

      const ok = await assign(d1.id, f.drivers[0]!.id);
      expect(ok.status).toBe(200);
      expect(ok.body.delivery).toMatchObject({
        status: 'ASSIGNED',
        driver: { id: f.drivers[0]!.id },
      });

      const full = await assign(d2.id, f.drivers[0]!.id);
      expect(full.status).toBe(409);
      expect(full.body.error.code).toBe('DRIVER_AT_CAPACITY');

      await pool.query(`UPDATE drivers SET availability = 'OFFLINE' WHERE id = $1`, [
        f.drivers[1]!.id,
      ]);
      const offline = await assign(d2.id, f.drivers[1]!.id);
      expect(offline.body.error.code).toBe('DRIVER_NOT_ELIGIBLE');
      await pool.query(`UPDATE drivers SET availability = 'ONLINE' WHERE id = $1`, [
        f.drivers[1]!.id,
      ]);

      const moved = await assign(d1.id, f.drivers[1]!.id);
      expect(moved.status).toBe(200);
      expect(moved.body.delivery.driver.id).toBe(f.drivers[1]!.id);
      const audit = await pool.query(
        `SELECT action FROM audit_logs WHERE target_id = $1 ORDER BY created_at`,
        [d1.id],
      );
      expect(audit.rows.map((r) => r.action)).toEqual(['delivery.assigned', 'delivery.reassigned']);

      const back = await as(f.admin).post(`/api/v1/company/deliveries/${d1.id}/unassign`);
      expect(back.body.delivery).toMatchObject({ status: 'PENDING', driver: null });
    });

    it('a deactivated driver is never eligible', async () => {
      const d = await placeOrder();
      await pool.query(`UPDATE company_members SET status = 'DISABLED' WHERE user_id = $1`, [
        fleet.drivers[0]!.userId,
      ]);
      const res = await as(fleet.staff).post(`/api/v1/company/deliveries/${d.id}/assign`, {
        driverId: fleet.drivers[0]!.id,
      });
      expect(res.body.error.code).toBe('DRIVER_NOT_ELIGIBLE');
    });
  });

  describe('the driver (FR-DRV-02 to FR-DRV-09, BR-01)', () => {
    it('runs the whole happy path, each step on the timeline with its actor', async () => {
      const driver = fleet.drivers[0]!;
      const d = await assigned(driver);
      const api = as(driver.userId);
      const mine = await api.get('/api/v1/driver/deliveries?scope=active');
      expect(mine.body.data.map((x: { id: string }) => x.id)).toEqual([d.id]);

      expect((await api.post(`/api/v1/driver/deliveries/${d.id}/accept`)).status).toBe(200);
      // No skipping ahead.
      const skip = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
        status: 'DELIVERED',
      });
      expect(skip.status).toBe(409);
      expect(skip.body.error.code).toBe('INVALID_TRANSITION');
      for (const status of ['PICKED_UP', 'IN_TRANSIT']) {
        const r = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
          status,
          location: AMOUD_ROAD,
        });
        expect(r.status).toBe(200);
      }
      const done = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
        status: 'DELIVERED',
        receivedBy: 'Faadumo',
      });
      expect(done.body.delivery).toMatchObject({ status: 'DELIVERED' });
      expect(done.body.delivery.deliveredAt).not.toBeNull();

      const events = await as(customer).get(`/api/v1/deliveries/${d.id}/events`);
      expect(events.body.data.map((e: { toStatus: string }) => e.toStatus)).toEqual([
        'PENDING',
        'ASSIGNED',
        'ACCEPTED',
        'PICKED_UP',
        'IN_TRANSIT',
        'DELIVERED',
      ]);
      // The customer sees the company, not the dispatcher's name; the driver's step has a place.
      expect(events.body.data[1].actor).toMatchObject({ fullName: fleet.name });
      expect(events.body.data[3].location).toMatchObject({ lat: AMOUD_ROAD.lat });
      expect(events.body.data[5].note).toBe('Received by Faadumo');

      const history = await api.get('/api/v1/driver/deliveries?scope=history');
      expect(history.body.data.map((x: { id: string }) => x.id)).toEqual([d.id]);
      const me = await api.get('/api/v1/driver/me');
      expect(me.body.driver).toMatchObject({ deliveredToday: 1, activeDeliveries: 0 });
    });

    it('a failure needs a reason, and is final', async () => {
      const driver = fleet.drivers[0]!;
      const d = await assigned(driver);
      const api = as(driver.userId);
      await api.post(`/api/v1/driver/deliveries/${d.id}/accept`);
      await api.post(`/api/v1/driver/deliveries/${d.id}/status`, { status: 'PICKED_UP' });
      const noReason = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
        status: 'FAILED',
      });
      expect(noReason.status).toBe(400);
      const failed = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
        status: 'FAILED',
        reason: 'Recipient not reachable by phone',
      });
      expect(failed.body.delivery).toMatchObject({
        status: 'FAILED',
        failureReason: 'Recipient not reachable by phone',
      });
      const after = await api.post(`/api/v1/driver/deliveries/${d.id}/status`, {
        status: 'DELIVERED',
      });
      expect(after.status).toBe(409);
    });

    it("declining sends it back to the queue; another driver's delivery is a 404", async () => {
      const [first, second] = fleet.drivers as [Fleet['drivers'][0], Fleet['drivers'][0]];
      const d = await assigned(first);
      const stranger = await as(second.userId).post(`/api/v1/driver/deliveries/${d.id}/accept`);
      expect(stranger.status).toBe(404);
      expect((await as(second.userId).get(`/api/v1/deliveries/${d.id}`)).status).toBe(404);
      const declined = await as(first.userId).post(`/api/v1/driver/deliveries/${d.id}/decline`, {
        reason: 'Motorbike has a flat tyre',
      });
      expect(declined.status).toBe(200);
      expect(await statusOf(d.id)).toEqual({ status: 'PENDING', driver_id: null });
    });

    it('updates their vehicle and goes online or offline', async () => {
      const api = as(fleet.drivers[0]!.userId);
      const saved = await api.patch('/api/v1/driver/me', {
        vehicleType: 'Bajaj',
        plateNumber: '',
      });
      expect(saved.body.driver).toMatchObject({ vehicleType: 'Bajaj', plateNumber: null });
      const off = await api.patch('/api/v1/driver/availability', { availability: 'OFFLINE' });
      expect(off.body.availability).toBe('OFFLINE');
      const renamed = await api.patch('/api/v1/driver/me', {
        vehicleType: 'Bajaj',
        fullName: 'Someone Else',
      });
      expect(renamed.status).toBe(400);
    });
  });

  describe('cancelling (BR-06)', () => {
    it('the customer cancels before pickup, never after', async () => {
      const driver = fleet.drivers[0]!;
      const early = await assigned(driver);
      const ok = await as(customer).post(`/api/v1/deliveries/${early.id}/cancel`, {
        reason: 'Changed my mind',
      });
      expect(ok.body.delivery).toMatchObject({ status: 'CANCELLED', cancelledBy: 'CUSTOMER' });

      const late = await assigned(driver);
      await as(driver.userId).post(`/api/v1/driver/deliveries/${late.id}/accept`);
      await as(driver.userId).post(`/api/v1/driver/deliveries/${late.id}/status`, {
        status: 'PICKED_UP',
      });
      const refused = await as(customer).post(`/api/v1/deliveries/${late.id}/cancel`);
      expect(refused.status).toBe(409);
      expect((await as(fleet.admin).post(`/api/v1/deliveries/${late.id}/cancel`)).status).toBe(409);
    });

    it('the company cancels, audited; another customer cannot', async () => {
      const d = await placeOrder();
      const other = await newUser('CUSTOMER');
      expect((await as(other).post(`/api/v1/deliveries/${d.id}/cancel`)).status).toBe(404);
      const res = await as(fleet.staff).post(`/api/v1/deliveries/${d.id}/cancel`, {
        reason: 'Customer called to cancel',
      });
      expect(res.body.delivery).toMatchObject({ status: 'CANCELLED', cancelledBy: 'COMPANY' });
      const audit = await pool.query(`SELECT action FROM audit_logs WHERE target_id = $1`, [d.id]);
      expect(audit.rows).toEqual([{ action: 'delivery.cancelled' }]);
    });
  });

  describe('assignment timeout (BR-05) and the open pool', () => {
    it('an assignment not accepted in time goes back to PENDING as a system event', async () => {
      const d = await assigned();
      await pool.query(
        `UPDATE deliveries SET assigned_at = now() - interval '11 minutes' WHERE id = $1`,
        [d.id],
      );
      expect(await deliveries.expireAssignments()).toBeGreaterThanOrEqual(1);
      expect(await statusOf(d.id)).toEqual({ status: 'PENDING', driver_id: null });
      const last = await pool.query(
        `SELECT actor_user_id, actor_role, note FROM delivery_events
         WHERE delivery_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [d.id],
      );
      expect(last.rows[0]).toMatchObject({ actor_user_id: null, actor_role: 'SYSTEM' });
    });

    it('a fresh assignment is left alone', async () => {
      const d = await assigned();
      await deliveries.expireAssignments();
      expect((await statusOf(d.id)).status).toBe('ASSIGNED');
    });

    it('drivers see and claim pool deliveries only when the company allows it', async () => {
      const closed = await as(fleet.drivers[0]!.userId).get('/api/v1/driver/pool');
      expect(closed.body).toEqual({ enabled: false, data: [] });

      const f = await newFleet({ openPool: true });
      const c = await newUser('CUSTOMER');
      const d = await placeOrder(c, f);
      const [first, second] = f.drivers as [Fleet['drivers'][0], Fleet['drivers'][0]];
      const open = await as(first.userId).get('/api/v1/driver/pool');
      expect(open.body.enabled).toBe(true);
      expect(open.body.data.map((x: { id: string }) => x.id)).toContain(d.id);

      const claimed = await as(first.userId).post(`/api/v1/driver/pool/${d.id}/claim`);
      expect(claimed.body.delivery).toMatchObject({ status: 'ACCEPTED', driver: { id: first.id } });
      const late = await as(second.userId).post(`/api/v1/driver/pool/${d.id}/claim`);
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('ALREADY_TAKEN');
    });
  });

  describe('saved places (FR-CUS-09)', () => {
    it('saves, lists and deletes the customer’s own places only', async () => {
      const api = as(customer);
      const saved = await api.post('/api/v1/me/places', {
        label: 'Home',
        lat: 9.94,
        lng: 43.18,
        landmark: 'Behind the hospital',
      });
      expect(saved.status).toBe(201);
      expect(saved.body.place).toMatchObject({ label: 'Home', lat: 9.94, lng: 43.18 });
      const dup = await api.post('/api/v1/me/places', { label: 'Home', lat: 9.9, lng: 43.1 });
      expect(dup.status).toBe(409);

      const other = await newUser('CUSTOMER');
      expect((await as(other).get('/api/v1/me/places')).body.places).toEqual([]);
      expect((await as(other).delete(`/api/v1/me/places/${saved.body.place.id}`)).status).toBe(404);
      expect((await api.delete(`/api/v1/me/places/${saved.body.place.id}`)).status).toBe(204);
      expect((await api.get('/api/v1/me/places')).body.places).toEqual([]);
    });
  });

  describe('dashboard and reports (FR-CMP-02, FR-CMP-07)', () => {
    /** Seeds a delivery directly, created `daysAgo` days back. */
    async function seed(
      f: Fleet,
      status: 'DELIVERED' | 'FAILED' | 'CANCELLED' | 'PENDING',
      driverIndex: number | null,
      daysAgo: number,
      extra: { reason?: string; fee?: number; recipient?: string } = {},
    ) {
      const driver =
        driverIndex === null || status === 'CANCELLED' || status === 'PENDING'
          ? null
          : f.drivers[driverIndex]!.id;
      await pool.query(
        `INSERT INTO deliveries (company_id, contact_name, contact_phone, tracking_code,
           pickup_point, pickup_text, dropoff_point, dropoff_text, recipient_name,
           recipient_phone, parcel_description, size_category, distance_m, fee_amount, currency,
           created_by, status, driver_id, assigned_at, delivered_at, failure_reason, cancelled_by,
           created_at)
         VALUES ($1, 'Report Contact', '+252634000300', $2, ST_MakePoint(43.18, 9.93)::geography,
           'Market', ST_MakePoint(43.19, 9.95)::geography, 'Airport road', $3,
           '+252634000301', 'Parcel', 'SMALL', 2000, $4, 'USD', $5, $6::text, $7::uuid,
           CASE WHEN $7::uuid IS NULL THEN NULL ELSE now() END,
           CASE WHEN $6::text = 'DELIVERED' THEN now() - make_interval(days => $8) END,
           $9, CASE WHEN $6::text = 'CANCELLED' THEN 'CUSTOMER' END,
           now() - make_interval(days => $8))`,
        [
          f.id,
          newTrackingCode(),
          extra.recipient ?? 'Report Recipient',
          extra.fee ?? 3,
          f.admin,
          status,
          driver,
          daysAgo,
          status === 'FAILED' ? (extra.reason ?? 'Recipient not reachable') : null,
        ],
      );
    }
    /** A local (UTC+3) date `daysAgo` days back, as YYYY-MM-DD. */
    const localDay = (daysAgo: number) =>
      new Date(Date.now() + 3 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);

    it('counts per day, completion rate, failure reasons and per-driver totals', async () => {
      const f = await newFleet();
      await seed(f, 'DELIVERED', 0, 2, { fee: 4.25 });
      await seed(f, 'DELIVERED', 0, 2, { fee: 3 });
      await seed(f, 'DELIVERED', 1, 1, { fee: 2.5 });
      await seed(f, 'FAILED', 1, 1, { reason: 'Wrong address' });
      await seed(f, 'CANCELLED', null, 1);
      await seed(f, 'DELIVERED', 0, 40); // outside the range
      const res = await as(f.staff).get(
        `/api/v1/company/reports/summary?from=${localDay(3)}&to=${localDay(0)}`,
      );
      expect(res.status).toBe(200);
      expect(res.body.totals).toEqual({
        deliveries: 5,
        delivered: 3,
        failed: 1,
        cancelled: 1,
        completionRate: 75,
        revenue: { amount: '9.75', currency: 'USD' },
      });
      expect(res.body.perDay).toHaveLength(4);
      expect(res.body.perDay.find((d: { date: string }) => d.date === localDay(2))).toMatchObject({
        total: 2,
        delivered: 2,
      });
      expect(res.body.failureReasons).toEqual([{ reason: 'Wrong address', count: 1 }]);
      expect(res.body.perDriver).toEqual([
        {
          driverId: f.drivers[0]!.id,
          fullName: expect.any(String),
          delivered: 2,
          failed: 0,
          total: 2,
        },
        {
          driverId: f.drivers[1]!.id,
          fullName: expect.any(String),
          delivered: 1,
          failed: 1,
          total: 2,
        },
      ]);
    });

    it('exports CSV: a header, one line per delivery, formulas neutralised', async () => {
      const f = await newFleet();
      await seed(f, 'DELIVERED', 0, 0, { recipient: '=cmd()' });
      await seed(f, 'FAILED', 0, 0, { reason: 'Gate closed, nobody home' });
      const res = await as(f.admin).get(
        `/api/v1/company/reports/summary?from=${localDay(1)}&to=${localDay(0)}&format=csv`,
      );
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      const lines = res.text
        .replace(/^\uFEFF/, '')
        .trim()
        .split('\r\n');
      expect(lines[0]).toMatch(/^Tracking code,Created,Status,/);
      expect(lines).toHaveLength(3);
      expect(res.text).toContain("'=cmd()");
      expect(res.text).toContain('"Gate closed, nobody home"');
    });

    it('refuses bad or too-long ranges', async () => {
      const report = (q: string) => as(fleet.staff).get(`/api/v1/company/reports/summary${q}`);
      expect((await report('?from=2026-12-10&to=2026-12-01')).status).toBe(400);
      expect((await report('?from=2024-01-01&to=2026-01-01')).status).toBe(400);
      expect((await report('')).status).toBe(400);
    });

    it('the dashboard shows today, drivers and alerts', async () => {
      const f = await newFleet();
      await seed(f, 'DELIVERED', 0, 0, { fee: 5 });
      await seed(f, 'PENDING', null, 0);
      await pool.query(
        `UPDATE deliveries SET created_at = now() - interval '30 minutes'
         WHERE company_id = $1 AND status = 'PENDING'`,
        [f.id],
      );
      await pool.query(`UPDATE drivers SET availability = 'OFFLINE' WHERE id = $1`, [
        f.drivers[1]!.id,
      ]);
      const res = await as(f.staff).get('/api/v1/company/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.today.byStatus).toMatchObject({ DELIVERED: 1, PENDING: 1 });
      expect(res.body.drivers).toEqual({ online: 1, total: 2 });
      expect(res.body.alerts).toMatchObject({ unassigned: 1, delayed: 0 });
      expect(res.body.revenueToday).toEqual({ amount: '5.00', currency: 'USD' });
    });

    it('the audit log lists only this company, for its admin only', async () => {
      const d = await placeOrder();
      await as(fleet.staff).post(`/api/v1/company/deliveries/${d.id}/assign`, {
        driverId: fleet.drivers[0]!.id,
      });
      const res = await as(fleet.admin).get('/api/v1/company/audit-logs?action=delivery');
      expect(res.status).toBe(200);
      expect(res.body.data.map((e: { action: string }) => e.action)).toEqual(['delivery.assigned']);
      expect(res.body.data[0]).not.toHaveProperty('ip');
      expect((await as(fleet.staff).get('/api/v1/company/audit-logs')).status).toBe(403);
    });
  });
});
