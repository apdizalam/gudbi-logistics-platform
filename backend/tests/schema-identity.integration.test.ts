// Constraint tests for migration 002 (identity and tenancy) against gudbi_test.
// Every test runs in a transaction that is rolled back, so no rows are left behind.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

const HASH = '$argon2id$v=19$m=65536,t=3,p=4$placeholder-hash-for-tests';
let seq = 0;
const phone = () => `+25263${String(1_000_000 + ++seq).padStart(7, '0')}`;

type Client = pg.PoolClient;

/** Runs `sql` expecting it to fail with the given SQLSTATE, without aborting the transaction. */
async function expectSqlError(c: Client, sql: string, params: unknown[], code: string) {
  await c.query('SAVEPOINT expect_error');
  try {
    await c.query(sql, params);
  } catch (err) {
    await c.query('ROLLBACK TO SAVEPOINT expect_error');
    expect((err as { code?: string }).code, (err as Error).message).toBe(code);
    return;
  }
  throw new Error(`Expected SQLSTATE ${code}, but the statement succeeded: ${sql}`);
}

const UNIQUE = '23505';
const CHECK = '23514';
const FOREIGN_KEY = '23503';
const RESTRICT = '23001';

async function user(c: Client, fields: Record<string, unknown> = {}): Promise<string> {
  const row = { full_name: 'Test User', phone: phone(), password_hash: HASH, ...fields };
  const cols = Object.keys(row);
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO users (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(row),
  );
  return rows[0]!.id;
}

async function company(c: Client, slug = `co-${++seq}`): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO companies (name, slug) VALUES ('Test Company', $1) RETURNING id`,
    [slug],
  );
  return rows[0]!.id;
}

async function member(c: Client, companyId: string, userId: string, role = 'DRIVER') {
  await c.query(`INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`, [
    companyId,
    userId,
    role,
  ]);
}

describe.skipIf(!url)('identity and tenancy schema (integration, gudbi_test)', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
  });
  afterAll(async () => {
    await pool?.end();
  });

  /** Runs a test body in a transaction that is always rolled back. */
  async function inTx(fn: (c: Client) => Promise<void>) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await fn(c);
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  }

  it('creates all seven tables', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1) ORDER BY table_name`,
      [
        [
          'users',
          'companies',
          'company_members',
          'company_settings',
          'drivers',
          'refresh_tokens',
          'audit_logs',
        ],
      ],
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      'audit_logs',
      'companies',
      'company_members',
      'company_settings',
      'drivers',
      'refresh_tokens',
      'users',
    ]);
  });

  it('has the planned indexes, including GiST on driver locations', async () => {
    const { rows } = await pool.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const byName = new Map(rows.map((r) => [r.indexname, r.indexdef]));
    expect(byName.get('drivers_last_location_gist')).toMatch(/USING gist \(last_location\)/);
    expect(byName.get('audit_logs_company_created_idx')).toMatch(/company_id, created_at DESC/);
    expect(byName.get('audit_logs_actor_created_idx')).toMatch(/actor_user_id, created_at DESC/);
    expect(byName.get('users_email_lower_key')).toMatch(/UNIQUE INDEX.*lower\(email\)/);
    expect(byName.has('company_members_company_user_key')).toBe(true);
  });

  describe('users', () => {
    it('applies defaults', () =>
      inTx(async (c) => {
        const id = await user(c);
        const { rows } = await c.query(
          `SELECT platform_role, status, preferred_language, token_version FROM users WHERE id = $1`,
          [id],
        );
        expect(rows[0]).toEqual({
          platform_role: 'NONE',
          status: 'ACTIVE',
          preferred_language: 'so',
          token_version: 0,
        });
      }));

    it('rejects a duplicate phone', () =>
      inTx(async (c) => {
        const p = phone();
        await user(c, { phone: p });
        await expectSqlError(
          c,
          `INSERT INTO users (full_name, phone, password_hash) VALUES ('Dup', $1, $2)`,
          [p, HASH],
          UNIQUE,
        );
      }));

    it('rejects a duplicate email regardless of case, but allows many users without email', () =>
      inTx(async (c) => {
        await user(c, { email: 'amina@example.com' });
        await user(c);
        await user(c);
        await expectSqlError(
          c,
          `INSERT INTO users (full_name, phone, password_hash, email) VALUES ('Dup', $1, $2, $3)`,
          [phone(), HASH, 'AMINA@example.com'],
          UNIQUE,
        );
      }));

    it.each([
      ['phone not in E.164', { phone: '0634000000' }],
      ['unknown platform role', { platform_role: 'COMPANY_ADMIN' }],
      ['unknown status', { status: 'BANNED' }],
      ['unsupported language', { preferred_language: 'ar' }],
      ['blank name', { full_name: '   ' }],
      ['invalid email', { email: 'not-an-email' }],
    ])('rejects %s', (_label, fields) =>
      inTx(async (c) => {
        const row = { full_name: 'X', phone: phone(), password_hash: HASH, ...fields };
        const cols = Object.keys(row);
        await expectSqlError(
          c,
          `INSERT INTO users (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
          Object.values(row),
          CHECK,
        );
      }),
    );

    it('updates updated_at automatically', () =>
      inTx(async (c) => {
        const id = await user(c);
        // now() is fixed inside a transaction, so backdate first to observe the trigger.
        await c.query(`ALTER TABLE users DISABLE TRIGGER users_set_updated_at`);
        await c.query(`UPDATE users SET updated_at = now() - interval '1 day' WHERE id = $1`, [id]);
        await c.query(`ALTER TABLE users ENABLE TRIGGER users_set_updated_at`);
        await c.query(`UPDATE users SET full_name = 'Renamed' WHERE id = $1`, [id]);
        const { rows } = await c.query(
          `SELECT updated_at >= now() - interval '1 minute' AS fresh FROM users WHERE id = $1`,
          [id],
        );
        expect(rows[0].fresh).toBe(true);
      }));
  });

  describe('companies', () => {
    it('defaults to PENDING and rejects a duplicate or malformed slug', () =>
      inTx(async (c) => {
        const id = await company(c, 'borama-express');
        const { rows } = await c.query(`SELECT status FROM companies WHERE id = $1`, [id]);
        expect(rows[0].status).toBe('PENDING');
        await expectSqlError(
          c,
          `INSERT INTO companies (name, slug) VALUES ('Again', 'borama-express')`,
          [],
          UNIQUE,
        );
        await expectSqlError(
          c,
          `INSERT INTO companies (name, slug) VALUES ('Bad', 'Borama Express')`,
          [],
          CHECK,
        );
      }));

    it('cannot be ACTIVE without a recorded approval', () =>
      inTx(async (c) => {
        const id = await company(c);
        await expectSqlError(
          c,
          `UPDATE companies SET status = 'ACTIVE' WHERE id = $1`,
          [id],
          CHECK,
        );
        const admin = await user(c, { platform_role: 'SUPER_ADMIN' });
        await c.query(
          `UPDATE companies SET status = 'ACTIVE', approved_by = $2, approved_at = now() WHERE id = $1`,
          [id, admin],
        );
      }));

    it('stores a PostGIS service area polygon', () =>
      inTx(async (c) => {
        const id = await company(c);
        await c.query(
          `UPDATE companies SET service_area = ST_GeogFromText(
             'SRID=4326;POLYGON((43.0 9.9, 43.1 9.9, 43.1 10.0, 43.0 10.0, 43.0 9.9))') WHERE id = $1`,
          [id],
        );
        const { rows } = await c.query(
          `SELECT ST_Covers(service_area, ST_GeogFromText('SRID=4326;POINT(43.05 9.95)')) AS inside
           FROM companies WHERE id = $1`,
          [id],
        );
        expect(rows[0].inside).toBe(true);
      }));

    it('cannot be deleted while it has members (ON DELETE RESTRICT)', () =>
      inTx(async (c) => {
        const co = await company(c);
        await member(c, co, await user(c), 'COMPANY_ADMIN');
        await expectSqlError(c, `DELETE FROM companies WHERE id = $1`, [co], FOREIGN_KEY);
      }));
  });

  describe('company_members', () => {
    it('allows one membership per user per company, with a known role', () =>
      inTx(async (c) => {
        const co = await company(c);
        const u = await user(c);
        await member(c, co, u, 'COMPANY_STAFF');
        await expectSqlError(
          c,
          `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'DRIVER')`,
          [co, u],
          UNIQUE,
        );
        await expectSqlError(
          c,
          `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'SUPER_ADMIN')`,
          [await company(c), u],
          CHECK,
        );
      }));
  });

  describe('company_settings', () => {
    it('applies the documented defaults', () =>
      inTx(async (c) => {
        const co = await company(c);
        await c.query(`INSERT INTO company_settings (company_id) VALUES ($1)`, [co]);
        const { rows } = await c.query(
          `SELECT base_fee, per_km_fee, currency, max_concurrent_per_driver, assignment_timeout_min,
                  open_pool_enabled
           FROM company_settings WHERE company_id = $1`,
          [co],
        );
        expect(rows[0]).toEqual({
          base_fee: '0.00',
          per_km_fee: '0.00',
          currency: 'USD',
          max_concurrent_per_driver: 3,
          assignment_timeout_min: 10,
          open_pool_enabled: false,
        });
      }));

    it.each([
      ['a negative fee', `base_fee = -1`],
      ['a lowercase currency', `currency = 'usd'`],
      ['an http webhook', `webhook_url = 'http://partner.example/hook'`],
      ['zero concurrent deliveries', `max_concurrent_per_driver = 0`],
    ])('rejects %s', (_label, assignment) =>
      inTx(async (c) => {
        const co = await company(c);
        await c.query(`INSERT INTO company_settings (company_id) VALUES ($1)`, [co]);
        await expectSqlError(
          c,
          `UPDATE company_settings SET ${assignment} WHERE company_id = $1`,
          [co],
          CHECK,
        );
      }),
    );
  });

  describe('drivers', () => {
    const insertDriver = `INSERT INTO drivers (company_id, user_id, vehicle_type) VALUES ($1, $2, 'MOTORCYCLE') RETURNING id`;

    it('requires the driver to be a member of the same company', () =>
      inTx(async (c) => {
        const coA = await company(c);
        const coB = await company(c);
        const u = await user(c);
        await member(c, coA, u);
        // Not a member of company B: rejected by the composite foreign key.
        await expectSqlError(c, insertDriver, [coB, u], FOREIGN_KEY);
        await c.query(insertDriver, [coA, u]);
      }));

    it('allows a user to be a driver only once', () =>
      inTx(async (c) => {
        const coA = await company(c);
        const coB = await company(c);
        const u = await user(c);
        await member(c, coA, u);
        await member(c, coB, u);
        await c.query(insertDriver, [coA, u]);
        await expectSqlError(c, insertDriver, [coB, u], UNIQUE);
      }));

    it('defaults to OFFLINE and stores location with its timestamp', () =>
      inTx(async (c) => {
        const co = await company(c);
        const u = await user(c);
        await member(c, co, u);
        const { rows } = await c.query<{ id: string }>(insertDriver, [co, u]);
        const id = rows[0]!.id;
        await expectSqlError(
          c,
          `UPDATE drivers SET last_location = ST_GeogFromText('SRID=4326;POINT(43.18 9.94)') WHERE id = $1`,
          [id],
          CHECK,
        );
        await c.query(
          `UPDATE drivers SET availability = 'ONLINE',
             last_location = ST_GeogFromText('SRID=4326;POINT(43.18 9.94)'), last_location_at = now()
           WHERE id = $1`,
          [id],
        );
        const near = await c.query(
          `SELECT count(*)::int AS n FROM drivers
           WHERE ST_DWithin(last_location, ST_GeogFromText('SRID=4326;POINT(43.185 9.94)'), 5000)
             AND id = $1`,
          [id],
        );
        expect(near.rows[0].n).toBe(1);
      }));
  });

  describe('refresh_tokens', () => {
    it('stores unique hashes and is removed with its user (ON DELETE CASCADE)', () =>
      inTx(async (c) => {
        const u = await user(c);
        const hash = 'a'.repeat(64);
        const insert = `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
                        VALUES ($1, $2, gen_random_uuid(), now() + interval '30 days')`;
        await c.query(insert, [u, hash]);
        await expectSqlError(c, insert, [u, hash], UNIQUE);
        await c.query(`DELETE FROM users WHERE id = $1`, [u]);
        const { rows } = await c.query(
          `SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = $1`,
          [u],
        );
        expect(rows[0].n).toBe(0);
      }));

    it('rejects a token that expires before it was created', () =>
      inTx(async (c) => {
        await expectSqlError(
          c,
          `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
           VALUES ($1, $2, gen_random_uuid(), now() - interval '1 second')`,
          [await user(c), 'b'.repeat(64)],
          CHECK,
        );
      }));
  });

  describe('audit_logs', () => {
    it('is append-only: UPDATE, DELETE and TRUNCATE are refused', () =>
      inTx(async (c) => {
        const actor = await user(c);
        const { rows } = await c.query<{ id: string }>(
          `INSERT INTO audit_logs (actor_user_id, actor_role, action, target_type, target_id, ip)
           VALUES ($1, 'SUPER_ADMIN', 'company.approved', 'company', 'x', '127.0.0.1') RETURNING id`,
          [actor],
        );
        const id = rows[0]!.id;
        await expectSqlError(
          c,
          `UPDATE audit_logs SET action = 'company.rejected' WHERE id = $1`,
          [id],
          RESTRICT,
        );
        await expectSqlError(c, `DELETE FROM audit_logs WHERE id = $1`, [id], RESTRICT);
        await expectSqlError(c, `TRUNCATE audit_logs`, [], RESTRICT);
      }));

    it('keeps the actor: a user with audit history cannot be deleted', () =>
      inTx(async (c) => {
        const actor = await user(c);
        await c.query(`INSERT INTO audit_logs (actor_user_id, action) VALUES ($1, 'user.login')`, [
          actor,
        ]);
        await expectSqlError(c, `DELETE FROM users WHERE id = $1`, [actor], FOREIGN_KEY);
      }));

    it('requires a dotted action name', () =>
      inTx(async (c) => {
        await expectSqlError(
          c,
          `INSERT INTO audit_logs (action) VALUES ('Approved Company')`,
          [],
          CHECK,
        );
      }));
  });
});
