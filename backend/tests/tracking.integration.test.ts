// Live tracking against gudbi_test (Phase 07, tasks 70-72): location ingest only for an active
// delivery (BR-07, PRV-01), throttling (PERF-03), who may read a position (PRV-02), the company
// live map (FR-CMP-06), 30-day retention (PRV-03) and the Socket.IO layer: token
// authentication, room authorization and tenant isolation (SEC-08). Runs as gudbi_app.
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createDeliveriesService } from '../src/modules/deliveries/deliveries.service.js';
import { createProfileService } from '../src/modules/deliveries/profile.service.js';
import {
  createTrackingService,
  type TrackingService,
} from '../src/modules/tracking/tracking.service.js';
import { createRealtime, type Realtime } from '../src/sockets/realtime.js';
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
const newPhone = phoneFactory('75');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const MARKET = { lat: 9.9356, lng: 43.1828 };
const AMOUD = { lat: 9.9512, lng: 43.1942 };

describe.skipIf(!url)('live tracking (integration)', () => {
  let pool: pg.Pool;
  let appPool: pg.Pool;
  let app: Express;
  let tracking: TrackingService;
  let server: Server;
  let realtime: Realtime;
  let base: string;
  let now = Date.now();
  const sockets: Socket[] = [];

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    const auth = createAuthService(appPool, tokens);
    const deliveries = createDeliveriesService(appPool);
    tracking = createTrackingService(appPool, { clock: () => now });
    app = createApp({
      auth,
      deliveries,
      profile: createProfileService(appPool),
      tracking,
      rateLimits: GENEROUS_LIMITS,
    });
    server = app.listen(0);
    realtime = createRealtime(server, { auth, deliveries, tracking, corsOrigins: [] });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    await realtime?.close();
    await new Promise((r) => server?.close(r));
    await appPool?.end();
    await pool?.end();
  });
  beforeEach(() => {
    now += 60_000; // each test starts outside the throttle window
    tracking.resetThrottle();
  });

  async function newUser(platformRole = 'NONE', fullName = 'Tracking Test') {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [fullName, newPhone(), HASH, platformRole],
    );
    return rows[0].id as string;
  }

  async function newFleet() {
    const approver = await newUser('SUPER_ADMIN');
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, 'ACTIVE', $3, now()) RETURNING id`,
      [`Tracking Co ${runId}-${++seq}`, `tracking-co-${runId}-${seq}`, approver],
    );
    const id = rows[0].id as string;
    await pool.query(
      `INSERT INTO company_settings (company_id, base_fee, per_km_fee) VALUES ($1, 1, 0.5)`,
      [id],
    );
    const member = async (role: string) => {
      const userId = await newUser('NONE', `${role} ${seq}`);
      await pool.query(
        `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`,
        [id, userId, role],
      );
      return userId;
    };
    const staff = await member('COMPANY_STAFF');
    const driverUser = await member('DRIVER');
    const d = await pool.query(
      `INSERT INTO drivers (company_id, user_id, vehicle_type, availability)
       VALUES ($1, $2, 'Motorbike', 'ONLINE') RETURNING id`,
      [id, driverUser],
    );
    return { id, staff, driver: { userId: driverUser, id: d.rows[0].id as string } };
  }

  const token = async (userId: string) => {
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
  const as = (userId: string) => ({
    get: async (path: string) =>
      request(app)
        .get(path)
        .set('Authorization', `Bearer ${await token(userId)}`),
    post: async (path: string, body: object = {}) =>
      request(app)
        .post(path)
        .set('Authorization', `Bearer ${await token(userId)}`)
        .send(body),
  });

  type Fleet = Awaited<ReturnType<typeof newFleet>>;

  /** A delivery from the customer, assigned to the fleet's driver; optionally accepted. */
  async function assigned(f: Fleet, customer: string, accept = true) {
    const res = await as(customer).post('/api/v1/deliveries', {
      companyId: f.id,
      pickup: { ...MARKET, text: 'Borama main market' },
      dropoff: { ...AMOUD, text: 'Amoud University gate' },
      recipientName: 'Ayaan Warsame',
      recipientPhone: '+252634111222',
      parcelDescription: 'Books',
      sizeCategory: 'SMALL',
    });
    expect(res.status).toBe(201);
    const id = res.body.delivery.id as string;
    expect(
      (await as(f.staff).post(`/api/v1/company/deliveries/${id}/assign`, { driverId: f.driver.id }))
        .status,
    ).toBe(200);
    if (accept)
      expect(
        (await as(f.driver.userId).post(`/api/v1/driver/deliveries/${id}/accept`)).status,
      ).toBe(200);
    return id;
  }

  const fix = (deliveryId: string, over: object = {}) => ({
    deliveryId,
    lat: 9.94,
    lng: 43.186,
    accuracy: 8,
    speed: 6.5,
    heading: 45,
    recordedAt: new Date(now).toISOString(),
    ...over,
  });

  describe('REST', () => {
    let fleet: Fleet;
    let customer: string;
    beforeEach(async () => {
      fleet = await newFleet();
      customer = await newUser('CUSTOMER', 'Amina Robleh');
    });

    it('accepts a position only while the delivery is active (BR-07, PRV-01)', async () => {
      const id = await assigned(fleet, customer, false);
      const driver = as(fleet.driver.userId);
      // Assigned but not yet accepted: refused.
      let res = await driver.post('/api/v1/driver/location', fix(id));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('NO_ACTIVE_DELIVERY');
      await driver.post(`/api/v1/driver/deliveries/${id}/accept`);
      res = await driver.post('/api/v1/driver/location', fix(id));
      expect(res.status).toBe(201);
      expect(res.body.location).toMatchObject({ deliveryId: id, lat: 9.94, lng: 43.186 });
      // Offline drivers share nothing.
      now += 5_000;
      await pool.query(`UPDATE drivers SET availability = 'OFFLINE' WHERE id = $1`, [
        fleet.driver.id,
      ]);
      res = await driver.post('/api/v1/driver/location', fix(id));
      expect(res.status).toBe(409);
      await pool.query(`UPDATE drivers SET availability = 'ONLINE' WHERE id = $1`, [
        fleet.driver.id,
      ]);
    });

    it('throttles fast updates and rejects stale or invalid fixes (PERF-03)', async () => {
      const id = await assigned(fleet, customer);
      const driver = as(fleet.driver.userId);
      expect((await driver.post('/api/v1/driver/location', fix(id))).status).toBe(201);
      now += 500;
      const fast = await driver.post('/api/v1/driver/location', fix(id));
      expect(fast.status).toBe(429);
      expect(fast.body.error.code).toBe('LOCATION_TOO_FREQUENT');
      now += 5_000;
      const old = await driver.post(
        '/api/v1/driver/location',
        fix(id, { recordedAt: new Date(now - 3_600_000).toISOString() }),
      );
      expect(old.status).toBe(400);
      expect((await driver.post('/api/v1/driver/location', fix(id, { lat: 120 }))).status).toBe(
        400,
      );
      expect((await driver.post('/api/v1/driver/location', fix(id, { extra: 1 }))).status).toBe(
        400,
      );
    });

    it('a driver cannot report for a delivery that is not theirs; customers cannot report', async () => {
      const id = await assigned(fleet, customer);
      const other = await newFleet();
      const res = await as(other.driver.userId).post('/api/v1/driver/location', fix(id));
      expect(res.status).toBe(404);
      expect((await as(customer).post('/api/v1/driver/location', fix(id))).status).toBe(403);
      expect((await as(fleet.staff).post('/api/v1/driver/location', fix(id))).status).toBe(403);
    });

    it('only the customer and the company see the position, and only while active (PRV-02)', async () => {
      const id = await assigned(fleet, customer);
      await as(fleet.driver.userId).post('/api/v1/driver/location', fix(id));
      const mine = await as(customer).get(`/api/v1/deliveries/${id}/location`);
      expect(mine.status).toBe(200);
      expect(mine.body).toMatchObject({ deliveryId: id, status: 'ACCEPTED' });
      expect(mine.body.location).toMatchObject({ lat: 9.94, lng: 43.186, heading: 45 });
      expect((await as(fleet.staff).get(`/api/v1/deliveries/${id}/location`)).status).toBe(200);
      // Another customer, another company: not found.
      const stranger = await newUser('CUSTOMER', 'Guled Hirsi');
      expect((await as(stranger).get(`/api/v1/deliveries/${id}/location`)).status).toBe(404);
      const other = await newFleet();
      expect((await as(other.staff).get(`/api/v1/deliveries/${id}/location`)).status).toBe(404);
      // Once delivered, the position is no longer shown.
      const driver = as(fleet.driver.userId);
      for (const status of ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'])
        expect(
          (
            await driver.post(`/api/v1/driver/deliveries/${id}/status`, {
              status,
              ...(status === 'DELIVERED' ? { receivedBy: 'Ayaan' } : {}),
            })
          ).status,
        ).toBe(200);
      const after = await as(customer).get(`/api/v1/deliveries/${id}/location`);
      expect(after.body).toMatchObject({ status: 'DELIVERED', location: null });
      now += 5_000;
      expect((await driver.post('/api/v1/driver/location', fix(id))).status).toBe(409);
    });

    it('the company live map shows its own fleet and deliveries only (FR-CMP-06)', async () => {
      const id = await assigned(fleet, customer);
      await as(fleet.driver.userId).post('/api/v1/driver/location', fix(id));
      const res = await as(fleet.staff).get('/api/v1/company/live');
      expect(res.status).toBe(200);
      expect(res.body.drivers).toHaveLength(1);
      expect(res.body.drivers[0]).toMatchObject({
        id: fleet.driver.id,
        availability: 'ONLINE',
        activeDeliveries: 1,
        location: { lat: 9.94, lng: 43.186 },
      });
      expect(res.body.deliveries.map((d: { id: string }) => d.id)).toEqual([id]);
      const other = await newFleet();
      const theirs = await as(other.staff).get('/api/v1/company/live');
      expect(theirs.body.drivers.map((d: { id: string }) => d.id)).toEqual([other.driver.id]);
      expect(theirs.body.deliveries).toEqual([]);
      expect((await as(fleet.driver.userId).get('/api/v1/company/live')).status).toBe(403);
      expect((await as(customer).get('/api/v1/company/live')).status).toBe(403);
    });

    it('keeps one latest record per driver and one history point a minute (task 135)', async () => {
      const id = await assigned(fleet, customer);
      const driver = as(fleet.driver.userId);
      const history = async () =>
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM location_points WHERE delivery_id = $1`,
            [id],
          )
        ).rows[0].n as number;
      // Three fixes 5 s apart: all accepted and shown live, one history point.
      for (let i = 0; i < 3; i++) {
        if (i) now += 5_000;
        const res = await driver.post('/api/v1/driver/location', fix(id, { lat: 9.94 + i / 1000 }));
        expect(res.status).toBe(201);
      }
      expect(await history()).toBe(1);
      const seen = await as(customer).get(`/api/v1/deliveries/${id}/location`);
      expect(seen.body.location).toMatchObject({
        lat: 9.942,
        recordedAt: new Date(now).toISOString(),
      });
      const { rows } = await pool.query(
        `SELECT last_location_delivery_id AS d, last_heading AS h, last_speed AS s,
                last_accuracy_m AS a, last_location_at AS at
           FROM drivers WHERE id = $1`,
        [fleet.driver.id],
      );
      expect(rows[0]).toMatchObject({ d: id, h: 45, s: 6.5, a: 8 });
      expect(rows[0].at.toISOString()).toBe(new Date(now).toISOString());
      // A minute after the stored point, the next fix is kept as history.
      now += 50_000;
      expect((await driver.post('/api/v1/driver/location', fix(id))).status).toBe(201);
      expect(await history()).toBe(2);
      // A late fix older than the latest record is still refused.
      now += 5_000;
      const late = await driver.post(
        '/api/v1/driver/location',
        fix(id, { recordedAt: new Date(now - 30_000).toISOString() }),
      );
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('LOCATION_OUT_OF_ORDER');
    });

    it('history older than the retention period is removed; the delivery stays (PRV-03)', async () => {
      const id = await assigned(fleet, customer);
      await as(fleet.driver.userId).post('/api/v1/driver/location', fix(id));
      const old = async (hours: number) =>
        pool.query(
          `INSERT INTO location_points (delivery_id, driver_id, company_id, point, recorded_at, created_at)
           VALUES ($1, $2, $3, ST_MakePoint(43.18, 9.93)::geography,
                   now() - make_interval(hours => $4), now() - make_interval(hours => $4))`,
          [id, fleet.driver.id, fleet.id, hours],
        );
      await old(25); // past the 24-hour default
      await old(23); // still inside it
      expect(await tracking.purge()).toBeGreaterThanOrEqual(1);
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM location_points WHERE delivery_id = $1`,
        [id],
      );
      expect(rows[0].n).toBe(2);
      // The delivery, its timeline and the driver's latest record are untouched.
      expect((await pool.query(`SELECT 1 FROM deliveries WHERE id = $1`, [id])).rowCount).toBe(1);
      expect(
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM delivery_events WHERE delivery_id = $1`,
            [id],
          )
        ).rows[0].n,
      ).toBeGreaterThan(0);
      expect(
        (await pool.query(`SELECT last_location_at FROM drivers WHERE id = $1`, [fleet.driver.id]))
          .rows[0].last_location_at,
      ).not.toBeNull();
      // The retention is bounded: under 1 hour or over 30 days is refused by the database.
      for (const bad of ['30 minutes', '31 days'])
        await expect(
          pool.query(`SELECT gudbi_purge_location_points($1::interval)`, [bad]),
        ).rejects.toMatchObject({ code: '22023' });
    });

    it('the retention setting is configurable (LOCATION_RETENTION_HOURS)', async () => {
      const id = await assigned(fleet, customer);
      await as(fleet.driver.userId).post('/api/v1/driver/location', fix(id));
      await pool.query(
        `INSERT INTO location_points (delivery_id, driver_id, company_id, point, recorded_at, created_at)
         VALUES ($1, $2, $3, ST_MakePoint(43.18, 9.93)::geography, now() - interval '3 days',
                 now() - interval '3 days')`,
        [id, fleet.driver.id, fleet.id],
      );
      const week = createTrackingService(appPool, { retentionHours: 7 * 24 });
      await week.purge();
      const count = async () =>
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM location_points WHERE delivery_id = $1`,
            [id],
          )
        ).rows[0].n;
      expect(await count()).toBe(2); // 3 days old, kept for a 7-day retention
      await createTrackingService(appPool, { retentionHours: 48 }).purge();
      expect(await count()).toBe(1);
    });

    it('the app role reads only its own company points (RLS)', async () => {
      const id = await assigned(fleet, customer);
      await as(fleet.driver.userId).post('/api/v1/driver/location', fix(id));
      const c = await appPool.connect();
      try {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.company_id', $1, true)`, [(await newFleet()).id]);
        const { rows } = await c.query(
          `SELECT count(*)::int AS n FROM location_points WHERE delivery_id = $1`,
          [id],
        );
        expect(rows[0].n).toBe(0);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    });
  });

  describe('Socket.IO (SEC-08)', () => {
    const open = (tok?: string) =>
      new Promise<Socket>((resolve, reject) => {
        const s = connect(base, {
          auth: tok ? { token: tok } : {},
          transports: ['websocket'],
          reconnection: false,
        });
        sockets.push(s);
        s.on('connect', () => resolve(s));
        s.on('connect_error', (err) => reject(err));
      });
    const ask = (s: Socket, event: string, payload?: object) =>
      new Promise<{ ok: boolean; code?: string; [k: string]: unknown }>((resolve) =>
        payload === undefined ? s.emit(event, resolve) : s.emit(event, payload, resolve),
      );
    const next = <T>(s: Socket, event: string, ms = 2_000) =>
      new Promise<T>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`no ${event}`)), ms);
        s.once(event, (data: T) => {
          clearTimeout(t);
          resolve(data);
        });
      });
    const silent = (s: Socket, event: string, ms = 400) =>
      new Promise<boolean>((resolve) => {
        const on = () => resolve(false);
        s.once(event, on);
        setTimeout(() => {
          s.off(event, on);
          resolve(true);
        }, ms);
      });

    it('refuses connections without a valid token', async () => {
      await expect(open()).rejects.toThrow('UNAUTHENTICATED');
      await expect(open('not.a.token')).rejects.toThrow('UNAUTHENTICATED');
    });

    it('streams positions and status to the delivery room and the company, and nobody else', async () => {
      const fleet = await newFleet();
      const customer = await newUser('CUSTOMER', 'Najma Ali');
      const id = await assigned(fleet, customer);
      const other = await newFleet();
      const stranger = await newUser('CUSTOMER', 'Bashir Mire');

      const mine = await open(await token(customer));
      const dispatch = await open(await token(fleet.staff));
      const rival = await open(await token(other.staff));
      const nosy = await open(await token(stranger));
      const driver = await open(await token(fleet.driver.userId));

      expect(await ask(mine, 'join:delivery', { deliveryId: id })).toMatchObject({
        ok: true,
        status: 'ACCEPTED',
      });
      expect(await ask(dispatch, 'join:company')).toMatchObject({ ok: true, companyId: fleet.id });
      expect(await ask(rival, 'join:company')).toMatchObject({ ok: true, companyId: other.id });
      // Tenant isolation: neither a stranger nor another company may follow this delivery.
      expect(await ask(nosy, 'join:delivery', { deliveryId: id })).toMatchObject({
        ok: false,
        code: 'NOT_FOUND',
      });
      expect(await ask(rival, 'join:delivery', { deliveryId: id })).toMatchObject({
        ok: false,
        code: 'NOT_FOUND',
      });
      expect(await ask(mine, 'join:company')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      expect(await ask(driver, 'join:company')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      expect(await ask(mine, 'join:delivery', { deliveryId: 'nope' })).toMatchObject({
        ok: false,
        code: 'VALIDATION_ERROR',
      });

      const seen = next<{ deliveryId: string; lat: number }>(mine, 'delivery:location');
      const fleetSeen = next<{ driverId: string }>(dispatch, 'fleet:location');
      const rivalQuiet = silent(rival, 'fleet:location');
      const nosyQuiet = silent(nosy, 'delivery:location');
      expect(await ask(driver, 'driver:location', fix(id))).toMatchObject({ ok: true });
      expect(await seen).toMatchObject({ deliveryId: id, lat: 9.94 });
      expect(await fleetSeen).toMatchObject({ driverId: fleet.driver.id });
      expect(await rivalQuiet).toBe(true);
      expect(await nosyQuiet).toBe(true);

      // Customers cannot send positions.
      expect(await ask(mine, 'driver:location', fix(id))).toMatchObject({
        ok: false,
        code: 'FORBIDDEN',
      });

      // Status changes reach the room, after commit.
      const status = next<{ status: string }>(mine, 'delivery:status');
      await as(fleet.driver.userId).post(`/api/v1/driver/deliveries/${id}/status`, {
        status: 'PICKED_UP',
      });
      expect(await status).toMatchObject({ status: 'PICKED_UP' });
    });
  });
});
