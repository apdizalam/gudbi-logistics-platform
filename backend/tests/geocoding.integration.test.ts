// Address search against gudbi_test (task 135): the PostgreSQL cache as the runtime role, the
// POST /api/v1/geocode endpoints (signed-in only, per-user limit, no address in the URL) and the
// map-pin fallback. The provider is a fake: tests never call the public Nominatim service.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import {
  GeocoderUnavailable,
  type Geocoder,
  type Place,
} from '../src/modules/geocoding/geocoder.js';
import {
  createGeocodingService,
  createPgGeocodeCache,
} from '../src/modules/geocoding/geocoding.service.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

const tokens = createTokenService({
  accessSecret: 'test-access-secret-that-is-long-enough-123456',
  refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
});
const runId = newRunId();
const newPhone = phoneFactory('77');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';

const stadium: Place = {
  name: 'Hajji Dahir Stadium',
  displayName: 'Hajji Dahir Stadium, Borama',
  lat: 9.9472,
  lng: 43.1836,
  category: 'leisure',
  type: 'stadium',
  address: { city: 'Borama' },
};

describe.skipIf(!url)('address search (integration)', () => {
  let pool: pg.Pool;
  let appPool: pg.Pool;
  let now = Date.now();
  const search = vi.fn<Geocoder['search']>();
  const geocoder: Geocoder = {
    name: 'fake',
    attribution: '© OpenStreetMap contributors (ODbL) · fake',
    search,
    reverse: async () => stadium,
  };

  const appWith = (g: Geocoder | null, geocodePerUser = 1000): Express =>
    createApp({
      auth: createAuthService(appPool, tokens),
      geocoding: createGeocodingService({
        geocoder: g,
        cache: createPgGeocodeCache(appPool, () => now),
      }),
      rateLimits: { ...GENEROUS_LIMITS, geocodePerUser },
    });

  async function tokenFor(role = 'CUSTOMER') {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ($1, $2, $3, $4) RETURNING id, platform_role, token_version`,
      [`Geocode ${runId}`, newPhone(), HASH, role],
    );
    return tokens.signAccessToken({
      sub: rows[0].id,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    });
  }

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    await pool.query('TRUNCATE geocode_cache');
  });
  afterAll(async () => {
    await pool?.query('TRUNCATE geocode_cache');
    await appPool?.end();
    await pool?.end();
  });

  it('needs a signed-in user', async () => {
    const res = await request(appWith(geocoder))
      .post('/api/v1/geocode/search')
      .send({ q: 'Hajji Dahir Stadium' });
    expect(res.status).toBe(401);
  });

  it('caches answers in PostgreSQL as the runtime role, without phone numbers', async () => {
    search.mockResolvedValue([stadium]);
    const app = appWith(geocoder);
    const token = await tokenFor();
    const body = { q: 'Hajji Dahir Stadium, call 0634123456', lang: 'en' };
    const first = await request(app)
      .post('/api/v1/geocode/search')
      .set('authorization', `Bearer ${token}`)
      .send(body);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ cached: false, results: [stadium] });
    expect(first.body.attribution).toContain('OpenStreetMap');
    const second = await request(app)
      .post('/api/v1/geocode/search')
      .set('authorization', `Bearer ${token}`)
      .send(body);
    expect(second.body.cached).toBe(true);
    expect(search).toHaveBeenCalledTimes(1);
    const { rows } = await pool.query<{ key: string }>('SELECT key FROM geocode_cache');
    expect(rows.map((r) => r.key)).toEqual(['s|en|5|hajji dahir stadium, call']);
  });

  it('asks again once a cached answer expires', async () => {
    search.mockClear();
    search.mockResolvedValue([stadium]);
    const app = appWith(geocoder);
    const token = await tokenFor();
    const send = () =>
      request(app)
        .post('/api/v1/geocode/search')
        .set('authorization', `Bearer ${token}`)
        .send({ q: 'Stadium Borama' });
    await send();
    now += 31 * 24 * 60 * 60 * 1000;
    expect((await send()).body.cached).toBe(false);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('reverse geocodes a pin sent in the body', async () => {
    const res = await request(appWith(geocoder))
      .post('/api/v1/geocode/reverse')
      .set('authorization', `Bearer ${await tokenFor()}`)
      .send({ lat: 9.9472, lng: 43.1836 });
    expect(res.status).toBe(200);
    expect(res.body.results[0].type).toBe('stadium');
  });

  it('tells the app to use a map pin when search is unavailable', async () => {
    const down: Geocoder = {
      ...geocoder,
      search: async () => {
        throw new GeocoderUnavailable();
      },
    };
    for (const g of [down, null]) {
      const res = await request(appWith(g))
        .post('/api/v1/geocode/search')
        .set('authorization', `Bearer ${await tokenFor()}`)
        .send({ q: `Somewhere new ${runId}` });
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({
        code: 'GEOCODING_UNAVAILABLE',
        details: { fallback: 'MANUAL_PIN' },
      });
    }
  });

  it('limits searches per user', async () => {
    search.mockResolvedValue([]);
    const app = appWith(geocoder, 2);
    const token = await tokenFor();
    const codes: number[] = [];
    for (let i = 0; i < 3; i++)
      codes.push(
        (
          await request(app)
            .post('/api/v1/geocode/search')
            .set('authorization', `Bearer ${token}`)
            .send({ q: `Place number ${i} ${runId}` })
        ).status,
      );
    expect(codes).toEqual([200, 200, 429]);
    // Another user is not affected.
    const other = await request(app)
      .post('/api/v1/geocode/search')
      .set('authorization', `Bearer ${await tokenFor()}`)
      .send({ q: `Other place ${runId}` });
    expect(other.status).toBe(200);
  });

  it('validates input', async () => {
    const token = await tokenFor();
    const app = appWith(geocoder);
    for (const body of [{}, { q: 'x' }, { q: 'Borama', limit: 50 }, { q: 'Borama', lang: 'fr' }])
      expect(
        (
          await request(app)
            .post('/api/v1/geocode/search')
            .set('authorization', `Bearer ${token}`)
            .send(body)
        ).status,
      ).toBe(400);
  });
});
