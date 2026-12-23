// Road routing against gudbi_test (FR-CUS-04): pgRouting over a small street grid (one-way
// streets, partial segments, coverage) and the /deliveries/:id/route endpoint: who may read it,
// which leg it estimates and that it never estimates without a fresh driver position.
// The pgRouting cases need the extension (installed in CI; locally by scripts/setup-local-db.mjs).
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
import { createDeliveriesService } from '../src/modules/deliveries/deliveries.service.js';
import { createProfileService } from '../src/modules/deliveries/profile.service.js';
import { createDeliveryRouteService } from '../src/modules/routing/delivery-route.js';
import {
  createRoutingService,
  type RoutingService,
} from '../src/modules/routing/routing.service.js';
import {
  createTrackingService,
  type TrackingService,
} from '../src/modules/tracking/tracking.service.js';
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
const newPhone = phoneFactory('76');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';

/** A 3 x 3 street grid near Borama, 0.001° apart (about 110 m). Node id = row * 3 + col + 1. */
const LAT0 = 9.94;
const LNG0 = 43.18;
const STEP = 0.001;
const at = (row: number, col: number) => ({ lat: LAT0 + row * STEP, lng: LNG0 + col * STEP });
const KMH = 25;

describe.skipIf(!url)('road routing (integration)', () => {
  let pool: pg.Pool;
  let appPool: pg.Pool;
  let routing: RoutingService;
  let tracking: TrackingService;
  let app: Express;
  let hasPgRouting = false;
  let now = Date.now();

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    hasPgRouting =
      (await pool.query(`SELECT 1 FROM pg_extension WHERE extname = 'pgrouting'`)).rowCount === 1;

    await pool.query('TRUNCATE road_edges RESTART IDENTITY');
    const edges: Array<[number, number, number, number, boolean]> = [];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        if (c < 2) edges.push([r, c, r, c + 1, false]);
        if (r < 2) edges.push([r, c, r + 1, c, false]);
      }
    // The street from node 1 east to node 2 is one-way westbound.
    edges[0] = [0, 0, 0, 1, true];
    for (const [r1, c1, r2, c2, westOnly] of edges) {
      const a = at(r1, c1);
      const b = at(r2, c2);
      await pool.query(
        `WITH g AS (SELECT ST_SetSRID(ST_MakeLine(ST_MakePoint($2, $1), ST_MakePoint($4, $3)), 4326) AS geom)
         INSERT INTO road_edges (source, target, cost, reverse_cost, length_m, highway, osm_way_id, geom)
         SELECT $5, $6,
                CASE WHEN $7 THEN -1 ELSE ST_Length(geom::geography) / ($8 / 3.6) END,
                ST_Length(geom::geography) / ($8 / 3.6),
                ST_Length(geom::geography), 'residential', 1, geom
           FROM g`,
        [a.lat, a.lng, b.lat, b.lng, r1 * 3 + c1 + 1, r2 * 3 + c2 + 1, westOnly, KMH],
      );
    }

    routing = createRoutingService(appPool);
    tracking = createTrackingService(appPool, { clock: () => now });
    const deliveries = createDeliveriesService(appPool);
    app = createApp({
      auth: createAuthService(appPool, tokens),
      deliveries,
      profile: createProfileService(appPool),
      tracking,
      routes: createDeliveryRouteService(routing, { clock: () => now }),
      rateLimits: GENEROUS_LIMITS,
    });
  });
  afterAll(async () => {
    await pool?.query('TRUNCATE road_edges RESTART IDENTITY');
    await appPool?.end();
    await pool?.end();
  });
  beforeEach(() => {
    now += 60_000;
    tracking.resetThrottle();
  });

  describe('pgRouting over the street grid', () => {
    it('follows the streets between two points, as the runtime role', async ({ skip }) => {
      if (!hasPgRouting) skip();
      const from = { lat: LAT0 + 0.00002, lng: LNG0 + 0.0005 }; // on the top-left street
      const to = { lat: LAT0 + 2 * STEP - 0.00002, lng: LNG0 + 2 * STEP - 0.0005 }; // bottom-right
      const r = (await routing.route(from, to))!;
      expect(r).not.toBeNull();
      // East along the top street is one-way the other way, so the route goes west to node 1,
      // down two blocks and east 1.5 blocks: 55 + 221 + 165 = ~440 m. A straight line is ~280 m.
      expect(r.distanceM).toBeGreaterThan(420);
      expect(r.distanceM).toBeLessThan(460);
      expect(r.durationS).toBeCloseTo(r.distanceM / (KMH / 3.6), 0);
      expect(r.path[0]!.lat).toBeCloseTo(LAT0, 4);
      expect(r.path.at(-1)!.lng).toBeCloseTo(LNG0 + 1.5 * STEP, 4);
      // Every point is on a grid line (no shortcut across a block).
      for (const p of r.path) {
        const onRow =
          Math.abs(((p.lat - LAT0) / STEP) % 1) < 0.02 ||
          Math.abs(((p.lat - LAT0) / STEP) % 1) > 0.98;
        const onCol =
          Math.abs(((p.lng - LNG0) / STEP) % 1) < 0.02 ||
          Math.abs(((p.lng - LNG0) / STEP) % 1) > 0.98;
        expect(onRow || onCol).toBe(true);
      }
    });

    it('does not drive the wrong way down a one-way street', async ({ skip }) => {
      if (!hasPgRouting) skip();
      // From just east of node 1 to node 3: the direct way east is forbidden, so the route
      // goes back to node 1, round the block (1 → 4 → 5 → 2) and on to 3:
      // 22 + 111 + 110 + 111 + 110 = ~462 m, against ~198 m the direct (forbidden) way.
      const r = (await routing.route({ lat: LAT0, lng: LNG0 + 0.0002 }, at(0, 2)))!;
      expect(r).not.toBeNull();
      expect(r.distanceM).toBeGreaterThan(440);
      expect(r.distanceM).toBeLessThan(480);
      const back = (await routing.route(at(0, 2), { lat: LAT0, lng: LNG0 + 0.0002 }))!;
      // Westbound is allowed and direct.
      expect(back.distanceM).toBeLessThan(220);
    });

    it('routes along a single street without a junction', async ({ skip }) => {
      if (!hasPgRouting) skip();
      const r = (await routing.route(
        { lat: LAT0 + 0.0002, lng: LNG0 + 2 * STEP },
        { lat: LAT0 + 0.0008, lng: LNG0 + 2 * STEP },
      ))!;
      expect(r.distanceM).toBeGreaterThan(60);
      expect(r.distanceM).toBeLessThan(70);
    });

    it('refuses points away from the covered roads', async ({ skip }) => {
      if (!hasPgRouting) skip();
      expect(await routing.route(at(0, 0), { lat: LAT0 + 0.05, lng: LNG0 })).toBeNull();
    });

    it('says it is not ready when pgRouting is missing', async ({ skip }) => {
      if (hasPgRouting) skip();
      expect(await routing.status()).toEqual({ ready: false, reason: 'NO_PGROUTING' });
      expect(await routing.route(at(0, 0), at(2, 2))).toBeNull();
    });
  });

  describe('GET /deliveries/:id/route', () => {
    async function newUser(platformRole = 'NONE', fullName = 'Route Test') {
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
        [`Route Co ${runId}-${++seq}`, `route-co-${runId}-${seq}`, approver],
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

    let fleet: Awaited<ReturnType<typeof newFleet>>;
    let customer: string;
    let id: string;
    beforeEach(async () => {
      fleet = await newFleet();
      customer = await newUser('CUSTOMER', 'Hodan Ali');
      const res = await as(customer).post('/api/v1/deliveries', {
        companyId: fleet.id,
        pickup: { ...at(0, 2), text: 'Grid pickup' },
        dropoff: { ...at(2, 0), text: 'Grid drop-off' },
        recipientName: 'Ayaan Warsame',
        recipientPhone: '+252634111222',
        parcelDescription: 'Documents',
        sizeCategory: 'SMALL',
      });
      expect(res.status).toBe(201);
      id = res.body.delivery.id as string;
      await as(fleet.staff).post(`/api/v1/company/deliveries/${id}/assign`, {
        driverId: fleet.driver.id,
      });
    });
    const fix = (p: { lat: number; lng: number }) => ({
      deliveryId: id,
      ...p,
      accuracy: 6,
      heading: 90,
      recordedAt: new Date(now).toISOString(),
    });

    it('gives nothing before the driver accepts, and waits for a first position', async () => {
      let res = await as(customer).get(`/api/v1/deliveries/${id}/route`);
      expect(res.status).toBe(200);
      expect(res.body.route).toMatchObject({ available: false, reason: 'NOT_ACTIVE' });
      await as(fleet.driver.userId).post(`/api/v1/driver/deliveries/${id}/accept`);
      res = await as(customer).get(`/api/v1/deliveries/${id}/route`);
      expect(res.body.route).toMatchObject({
        available: false,
        reason: 'NO_POSITION',
        leg: 'PICKUP',
      });
    });

    it('estimates the pickup leg from the driver’s real position', async () => {
      const driver = as(fleet.driver.userId);
      await driver.post(`/api/v1/driver/deliveries/${id}/accept`);
      expect((await driver.post('/api/v1/driver/location', fix(at(1, 0)))).status).toBe(201);
      const res = await as(customer).get(`/api/v1/deliveries/${id}/route`);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      if (!hasPgRouting) {
        expect(res.body.route).toMatchObject({
          available: false,
          reason: 'ROUTING_UNAVAILABLE',
          leg: 'PICKUP',
        });
        expect(res.body.route.position.lat).toBeCloseTo(at(1, 0).lat, 6);
        return;
      }
      expect(res.body.route).toMatchObject({ available: true, leg: 'PICKUP', rerouted: false });
      // Node 4 to node 3 on the grid: three blocks (~330 m).
      expect(res.body.route.distanceM).toBeGreaterThan(300);
      expect(res.body.route.distanceM).toBeLessThan(360);
      expect(res.body.route.durationS).toBeGreaterThan(30);
      expect(res.body.route.path[0]).toEqual({ lat: at(1, 0).lat, lng: at(1, 0).lng });
    });

    it('switches to the recipient leg after pickup, with progress on that leg', async ({
      skip,
    }) => {
      if (!hasPgRouting) skip();
      const driver = as(fleet.driver.userId);
      await driver.post(`/api/v1/driver/deliveries/${id}/accept`);
      expect(
        (await driver.post(`/api/v1/driver/deliveries/${id}/status`, { status: 'PICKED_UP' }))
          .status,
      ).toBe(200);
      await driver.post('/api/v1/driver/location', fix(at(1, 1)));
      const res = await as(customer).get(`/api/v1/deliveries/${id}/route`);
      expect(res.body.route).toMatchObject({ available: true, leg: 'DROPOFF' });
      expect(res.body.route.progress).toBeGreaterThan(0.3);
      expect(res.body.route.progress).toBeLessThan(0.7);
    });

    it('stops estimating when the position goes stale', async () => {
      const driver = as(fleet.driver.userId);
      await driver.post(`/api/v1/driver/deliveries/${id}/accept`);
      await driver.post('/api/v1/driver/location', fix(at(1, 0)));
      now += 3 * 60_000;
      const res = await as(customer).get(`/api/v1/deliveries/${id}/route`);
      expect(res.body.route).toMatchObject({ available: false, reason: 'STALE_POSITION' });
    });

    it('is not available to another customer or another company (PRV-02)', async () => {
      await as(fleet.driver.userId).post(`/api/v1/driver/deliveries/${id}/accept`);
      const stranger = await newUser('CUSTOMER', 'Other Customer');
      expect((await as(stranger).get(`/api/v1/deliveries/${id}/route`)).status).toBe(404);
      const rival = await newFleet();
      expect((await as(rival.staff).get(`/api/v1/deliveries/${id}/route`)).status).toBe(404);
      expect((await as(rival.driver.userId).get(`/api/v1/deliveries/${id}/route`)).status).toBe(
        404,
      );
      expect((await as(fleet.staff).get(`/api/v1/deliveries/${id}/route`)).status).toBe(200);
    });

    it('refuses a position older than one already stored', async () => {
      const driver = as(fleet.driver.userId);
      await driver.post(`/api/v1/driver/deliveries/${id}/accept`);
      expect((await driver.post('/api/v1/driver/location', fix(at(1, 0)))).status).toBe(201);
      now += 60_000;
      tracking.resetThrottle();
      const late = await driver.post('/api/v1/driver/location', {
        ...fix(at(1, 1)),
        recordedAt: new Date(now - 90_000).toISOString(),
      });
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('LOCATION_OUT_OF_ORDER');
    });
  });
});
