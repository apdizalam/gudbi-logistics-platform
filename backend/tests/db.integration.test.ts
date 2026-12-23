// Runs against a real PostgreSQL + PostGIS test database (gudbi_test).
// Set TEST_DATABASE_URL in the repo-root .env (see .env.example). Skipped when it is not set.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabaseHealthCheck } from '../src/db/health.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('database (integration, gudbi_test)', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = createPool(url!);
    await migrate(url!, 'down', Infinity); // start from a clean migration state
  });

  afterAll(async () => {
    await migrate(url!, 'up');
    await pool.end();
  });

  const applied = async () =>
    (await pool.query<{ name: string }>('SELECT name FROM pgmigrations ORDER BY run_on')).rows.map(
      (r) => r.name,
    );

  // Runs every migration up, down and up again (DDL with a commit each): 3-4 s on an idle
  // Windows laptop, over 5 s while an Android emulator loads the CPU. Measured 2026-12-20.
  it(
    'applies all migrations, rolls them back, and re-applies them',
    { timeout: 30_000 },
    async () => {
      const up = await migrate(url!, 'up');
      expect(up).toContain('1797292800000_enable-postgis');
      expect(await applied()).toContain('1797292800000_enable-postgis');

      const down = await migrate(url!, 'down', Infinity);
      expect(down).toEqual([...up].reverse());
      expect(await applied()).toEqual([]);

      expect(await migrate(url!, 'up')).toEqual(up);
      expect(await migrate(url!, 'up')).toEqual([]); // idempotent: nothing left to run
    },
  );

  it('has PostGIS working with SRID 4326 geography', async () => {
    const { rows } = await pool.query<{ meters: number }>(
      `SELECT ST_Distance(
         'SRID=4326;POINT(45.3182 2.0469)'::geography,
         'SRID=4326;POINT(45.3254 2.0371)'::geography) AS meters`,
    );
    expect(rows[0]!.meters).toBeGreaterThan(1000);
    expect(rows[0]!.meters).toBeLessThan(1500);
  });

  it('GET /health reports the real database as ok', async () => {
    const res = await request(createApp({ checkDatabase: createDatabaseHealthCheck(pool) })).get(
      '/health',
    );
    expect(res.status).toBe(200);
    expect(res.body.database.status).toBe('ok');
    expect(res.body.database.postgres).toMatch(/^16\./);
    expect(res.body.database.postgis).toMatch(/^3\./);
  });

  it('GET /health returns 503 when the database is unreachable', async () => {
    const dead = new URL(url!);
    dead.port = '1'; // nothing listens there
    const deadPool = createPool(dead.toString());
    try {
      const res = await request(
        createApp({ checkDatabase: createDatabaseHealthCheck(deadPool) }),
      ).get('/health');
      expect(res.status).toBe(503);
      expect(res.body.database).toEqual({ status: 'error', reason: 'unreachable' });
      expect(JSON.stringify(res.body)).not.toMatch(/password|ECONNREFUSED|localhost/i);
    } finally {
      await deadPool.end();
    }
  });
});
