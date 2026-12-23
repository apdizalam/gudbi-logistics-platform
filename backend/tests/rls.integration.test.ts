// Task 59 (SEC-05): Row-Level Security. Every query here runs as gaarsi_app WITHOUT the
// application's own company filter (no WHERE company_id = ...), so only the database can be what
// keeps company B's rows away from company A.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { withScope, type DbScope } from '../src/db/scope.js';
import { phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const ownerUrl = process.env.TEST_DATABASE_URL;

const newPhone = phoneFactory('68');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const TENANT_TABLES = [
  'companies',
  'company_members',
  'company_settings',
  'drivers',
  'audit_logs',
  'deliveries',
  'delivery_events',
  'api_keys',
  'webhook_deliveries',
  'location_points',
];

interface Tenant {
  companyId: string;
  adminId: string;
  driverUserId: string;
  driverId: string;
}

describe.skipIf(!ownerUrl)('Row-Level Security on tenant tables (integration)', () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let a: Tenant;
  let b: Tenant;

  /** Fixtures are written by the owner, which RLS does not apply to. */
  async function newTenant(label: string): Promise<Tenant> {
    const user = async (role = 'NONE') =>
      (
        await owner.query(
          `INSERT INTO users (full_name, phone, password_hash, platform_role)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [`RLS ${label}`, newPhone(), HASH, role],
        )
      ).rows[0].id as string;
    const adminId = await user();
    const driverUserId = await user();
    const companyId = (
      await owner.query(`INSERT INTO companies (name, slug) VALUES ($1, $2) RETURNING id`, [
        `RLS Co ${label}`,
        `rls-${label.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ])
    ).rows[0].id as string;
    await owner.query(
      `INSERT INTO company_members (company_id, user_id, role)
       VALUES ($1, $2, 'COMPANY_ADMIN'), ($1, $3, 'DRIVER')`,
      [companyId, adminId, driverUserId],
    );
    await owner.query(`INSERT INTO company_settings (company_id) VALUES ($1)`, [companyId]);
    const driverId = (
      await owner.query(
        `INSERT INTO drivers (company_id, user_id, vehicle_type) VALUES ($1, $2, 'Motorbike')
         RETURNING id`,
        [companyId, driverUserId],
      )
    ).rows[0].id as string;
    await owner.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, company_id, action, target_type, target_id)
       VALUES ($1, 'COMPANY_ADMIN', $2, 'driver.created', 'driver', $3)`,
      [adminId, companyId, driverId],
    );
    const deliveryId = (
      await owner.query(
        `INSERT INTO deliveries (company_id, contact_name, contact_phone, tracking_code,
           pickup_point, pickup_text, dropoff_point, dropoff_text, recipient_name,
           recipient_phone, parcel_description, size_category, distance_m, fee_amount, currency,
           created_by)
         VALUES ($1, 'RLS Contact', '+252634000100', $2, ST_MakePoint(43.18, 9.93)::geography,
           'Pickup', ST_MakePoint(43.19, 9.95)::geography, 'Dropoff', 'RLS Recipient',
           '+252634000101', 'Parcel', 'SMALL', 2000, 2.5, 'USD', $3)
         RETURNING id`,
        [companyId, `RLS${Date.now().toString(36)}${label}`.toUpperCase().slice(0, 16), adminId],
      )
    ).rows[0].id as string;
    await owner.query(
      `INSERT INTO delivery_events (delivery_id, company_id, actor_user_id, actor_role, to_status)
       VALUES ($1, $2, $3, 'COMPANY_ADMIN', 'PENDING')`,
      [deliveryId, companyId, adminId],
    );
    await owner.query(
      `INSERT INTO api_keys (company_id, name, prefix, key_hash, created_by)
       VALUES ($1, 'RLS key', 'rlskey22', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), $2)`,
      [companyId, adminId],
    );
    await owner.query(
      `INSERT INTO webhook_deliveries (company_id, delivery_id, event_type, payload)
       VALUES ($1, $2, 'delivery.created', '{}')`,
      [companyId, deliveryId],
    );
    await owner.query(
      `INSERT INTO location_points (delivery_id, driver_id, company_id, point, recorded_at)
       VALUES ($1, $2, $3, ST_MakePoint(43.185, 9.94)::geography, now())`,
      [deliveryId, driverId, companyId],
    );
    return { companyId, adminId, driverUserId, driverId };
  }

  /** All rows of a table that the app role can see in the given scope, with no WHERE clause. */
  async function companiesSeen(table: string, scope: DbScope): Promise<string[]> {
    const column = table === 'companies' ? 'id' : 'company_id';
    const { rows } = await withScope(app, scope, (c) =>
      c.query<{ company: string }>(`SELECT DISTINCT ${column}::text AS company FROM ${table}`),
    );
    return rows.map((r) => r.company);
  }

  beforeAll(async () => {
    await migrate(ownerUrl!, 'up');
    owner = createPool(ownerUrl!);
    app = createPool(testAppDatabaseUrl());
    a = await newTenant('A');
    b = await newTenant('B');
  });
  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  it('is enabled on every table that holds company data (catches a new table without RLS)', async () => {
    const { rows } = await owner.query<{ table: string; rls: boolean }>(
      `SELECT c.relname AS table, c.relrowsecurity AS rls
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND (c.relname = 'companies' OR EXISTS (
               SELECT 1 FROM pg_attribute a
               WHERE a.attrelid = c.oid AND a.attname = 'company_id' AND NOT a.attisdropped))`,
    );
    expect(rows.map((r) => r.table).sort()).toEqual([...TENANT_TABLES].sort());
    expect(rows.filter((r) => !r.rls).map((r) => r.table)).toEqual([]);
  });

  it.each(TENANT_TABLES)('%s: without a tenant context, no company rows at all', async (table) => {
    expect(await companiesSeen(table, {})).toEqual([]);
    // Also outside any transaction (a plain query on the pool).
    const { rows } = await app.query(`SELECT count(*)::int AS n FROM ${table}`);
    expect(rows[0].n).toBe(0);
  });

  it.each(TENANT_TABLES)(
    '%s: with the filter removed, company A sees only its own rows',
    async (table) => {
      expect(await companiesSeen(table, { companyId: a.companyId })).toEqual([a.companyId]);
      expect(await companiesSeen(table, { companyId: b.companyId })).toEqual([b.companyId]);
    },
  );

  it('company A cannot read B rows even by their exact id', async () => {
    const { rows } = await withScope(app, { companyId: a.companyId }, (c) =>
      c.query(`SELECT id FROM drivers WHERE id = $1`, [b.driverId]),
    );
    expect(rows).toEqual([]);
  });

  it('company A cannot change B rows (0 rows updated) and B is untouched', async () => {
    const counts = await withScope(app, { companyId: a.companyId }, async (c) => [
      (await c.query(`UPDATE drivers SET plate_number = 'HACKED' WHERE id = $1`, [b.driverId]))
        .rowCount,
      (
        await c.query(`UPDATE company_settings SET base_fee = 999 WHERE company_id = $1`, [
          b.companyId,
        ])
      ).rowCount,
      (await c.query(`UPDATE companies SET name = 'Hacked' WHERE id = $1`, [b.companyId])).rowCount,
      (
        await c.query(`UPDATE company_members SET role = 'COMPANY_ADMIN' WHERE company_id = $1`, [
          b.companyId,
        ])
      ).rowCount,
    ]);
    expect(counts).toEqual([0, 0, 0, 0]);
    const check = await owner.query(
      `SELECT d.plate_number, s.base_fee::text, c.name
       FROM companies c JOIN company_settings s ON s.company_id = c.id
       JOIN drivers d ON d.company_id = c.id WHERE c.id = $1`,
      [b.companyId],
    );
    expect(check.rows[0]).toEqual({ plate_number: null, base_fee: '0.00', name: 'RLS Co B' });
  });

  it.each([
    [
      'a member',
      `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'COMPANY_ADMIN')`,
    ],
    [
      'an audit entry',
      `INSERT INTO audit_logs (company_id, action, actor_user_id) VALUES ($1, 'auth.login', $2)`,
    ],
  ])('company A cannot write %s into company B (42501)', async (_label, sql) => {
    await expect(
      withScope(app, { companyId: a.companyId }, (c) => c.query(sql, [b.companyId, a.adminId])),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('company A cannot move its own driver into company B', async () => {
    await expect(
      withScope(app, { companyId: a.companyId }, (c) =>
        c.query(`UPDATE drivers SET company_id = $2 WHERE id = $1`, [a.driverId, b.companyId]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('a signed-in user sees their own memberships and companies, not their colleagues', async () => {
    const scope = { userId: b.driverUserId };
    const members = await withScope(app, scope, (c) =>
      c.query(`SELECT user_id, company_id FROM company_members`),
    );
    expect(members.rows).toEqual([{ user_id: b.driverUserId, company_id: b.companyId }]);
    expect(await companiesSeen('companies', scope)).toEqual([b.companyId]);
    for (const table of ['drivers', 'company_settings', 'audit_logs']) {
      expect(await companiesSeen(table, scope), table).toEqual([]);
    }
  });

  it('the context ends with its transaction: a reused connection sees nothing', async () => {
    const single = new pg.Pool({ connectionString: testAppDatabaseUrl(), max: 1 });
    try {
      await withScope(single, { companyId: a.companyId }, (c) => c.query('SELECT 1'));
      const { rows } = await single.query(
        `SELECT current_setting('app.company_id', true) AS ctx, (SELECT count(*)::int FROM drivers) AS n`,
      );
      expect(rows[0]).toEqual({ ctx: '', n: 0 });
    } finally {
      await single.end();
    }
  });

  it('platform counts for the Super Admin come from an aggregate-only function', async () => {
    const { rows } = await app.query('SELECT gaarsi_platform_stats() AS s');
    expect(rows[0].s.drivers).toBeGreaterThanOrEqual(2);
    expect(rows[0].s.companies.PENDING).toBeGreaterThanOrEqual(2);
  });
});
