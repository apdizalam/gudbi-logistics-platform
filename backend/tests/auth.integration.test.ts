// Customer registration and login (task 51: FR-AUTH-01, FR-AUTH-02, SEC-01, SEC-02)
// through the real HTTP endpoints against gaarsi_test.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory, testAppDatabaseUrl } from './helpers.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

const tokens = createTokenService({
  accessSecret: 'test-access-secret-that-is-long-enough-123456',
  refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
});

// Unique per run: the users table persists between runs that skip db.integration.
const runId = newRunId();
const newPhone = phoneFactory('63');

describe.skipIf(!url)('auth: customer registration and login (integration)', () => {
  let pool: pg.Pool; // owner: fixtures and checks
  let appPool: pg.Pool; // gaarsi_app: what the API runs as
  let app: Express;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    // Many requests come from one test IP; rate limits are tested in rate-limit.test.ts.
    app = createApp({ auth: createAuthService(appPool, tokens), rateLimits: GENEROUS_LIMITS });
  });
  afterAll(async () => {
    await appPool?.end();
    await pool?.end();
  });

  const register = (body: Record<string, unknown>) =>
    request(app).post('/api/v1/auth/register').send(body);
  const login = (body: Record<string, unknown>) =>
    request(app).post('/api/v1/auth/login').send(body);

  describe('POST /api/v1/auth/register', () => {
    it('creates a CUSTOMER and returns tokens (201)', async () => {
      const phone = newPhone();
      const res = await register({
        fullName: 'Hodan Ali',
        phone,
        password: 'correct horse battery',
        email: 'Hodan.Ali@Example.com',
      });
      expect(res.status).toBe(201);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.user).toMatchObject({
        fullName: 'Hodan Ali',
        phone,
        email: 'hodan.ali@example.com',
        platformRole: 'CUSTOMER',
        preferredLanguage: 'so',
      });
      expect(res.body.user).not.toHaveProperty('passwordHash');
      expect(res.body.accessTokenExpiresIn).toBe(900);
      expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

      // The access token is valid, short-lived and names the user and role.
      const claims = await tokens.verifyAccessToken(res.body.accessToken);
      expect(claims).toEqual({ sub: res.body.user.id, role: 'CUSTOMER', tv: 0 });

      // Refresh token lasts 30 days.
      const days = (Date.parse(res.body.refreshTokenExpiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThanOrEqual(30);
    });

    it('stores an Argon2id hash and only a keyed hash of the refresh token', async () => {
      const res = await register({
        fullName: 'Ayan',
        phone: newPhone(),
        password: 'a-long-passphrase',
      });
      const id = res.body.user.id;
      const user = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [id]);
      expect(user.rows[0].password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(user.rows[0].password_hash).not.toContain('a-long-passphrase');

      const stored = await pool.query(`SELECT token_hash FROM refresh_tokens WHERE user_id = $1`, [
        id,
      ]);
      expect(stored.rows).toHaveLength(1);
      expect(stored.rows[0].token_hash).toBe(tokens.hashRefreshToken(res.body.refreshToken));
      expect(stored.rows[0].token_hash).not.toBe(res.body.refreshToken);
      // Keyed (HMAC), so a leaked table cannot be checked against tokens without the secret.
      expect(stored.rows[0].token_hash).not.toBe(
        createHash('sha256').update(res.body.refreshToken).digest('hex'),
      );
    });

    it('normalises a phone typed with spaces and dashes', async () => {
      const phone = newPhone();
      const spaced = `${phone.slice(0, 4)} ${phone.slice(4, 6)}-${phone.slice(6)}`;
      const res = await register({ fullName: 'Spaced', phone: spaced, password: 'password-123' });
      expect(res.status).toBe(201);
      expect(res.body.user.phone).toBe(phone);
    });

    it('rejects a duplicate phone (409 PHONE_IN_USE) and creates nothing', async () => {
      const phone = newPhone();
      await register({ fullName: 'First', phone, password: 'password-123' }).expect(201);
      const res = await register({ fullName: 'Second', phone, password: 'password-456' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PHONE_IN_USE');
      const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE phone = $1`, [
        phone,
      ]);
      expect(rows[0].n).toBe(1);
    });

    it('rejects a duplicate email in any letter case (409 EMAIL_IN_USE)', async () => {
      const email = `dup${runId}@example.com`;
      await register({ fullName: 'A', phone: newPhone(), password: 'password-123', email }).expect(
        201,
      );
      const res = await register({
        fullName: 'B',
        phone: newPhone(),
        password: 'password-123',
        email: email.toUpperCase(),
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_IN_USE');
    });

    it.each([
      ['missing name', { phone: '+252634999001', password: 'password-123' }, 'fullName'],
      [
        'local phone format',
        { fullName: 'X', phone: '0634000000', password: 'password-123' },
        'phone',
      ],
      ['short password', { fullName: 'X', phone: '+252634999002', password: 'short' }, 'password'],
      [
        'invalid email',
        { fullName: 'X', phone: '+252634999003', password: 'password-123', email: 'nope' },
        'email',
      ],
      [
        'unsupported language',
        {
          fullName: 'X',
          phone: '+252634999004',
          password: 'password-123',
          preferredLanguage: 'ar',
        },
        'preferredLanguage',
      ],
    ])('returns 400 VALIDATION_ERROR for %s', async (_label, body, field) => {
      const res = await register(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
      expect(res.body.error.requestId).toBeTruthy();
    });

    it('refuses attempts to choose a role or extra fields', async () => {
      const res = await register({
        fullName: 'Sneaky',
        phone: newPhone(),
        password: 'password-123',
        platformRole: 'SUPER_ADMIN',
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 for a malformed JSON body without leaking internals', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .set('content-type', 'application/json')
        .send('{bad');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|node_modules/);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    const password = 'my secret passphrase';
    let phone: string;
    let userId: string;

    beforeAll(async () => {
      phone = newPhone();
      const res = await register({ fullName: 'Login User', phone, password });
      userId = res.body.user.id;
    });

    it('logs in with phone and password and returns new tokens', async () => {
      const res = await login({ phone, password });
      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(userId);
      expect((await tokens.verifyAccessToken(res.body.accessToken)).sub).toBe(userId);
      // Each login starts its own refresh token family.
      const { rows } = await pool.query(
        `SELECT count(DISTINCT family_id)::int AS n FROM refresh_tokens WHERE user_id = $1`,
        [userId],
      );
      expect(rows[0].n).toBeGreaterThanOrEqual(2);
    });

    it('gives the same generic 401 for a wrong password and an unknown phone', async () => {
      const wrong = await login({ phone, password: 'not the password' });
      const unknown = await login({ phone: '+252630000001', password });
      for (const res of [wrong, unknown]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(res.body.error.message).toBe('Phone number or password is incorrect');
        expect(res.body).not.toHaveProperty('accessToken');
      }
    });

    it('refuses a disabled account with the same generic 401', async () => {
      const p = newPhone();
      const created = await register({ fullName: 'Disabled', phone: p, password });
      await pool.query(`UPDATE users SET status = 'DISABLED' WHERE id = $1`, [
        created.body.user.id,
      ]);
      const res = await login({ phone: p, password });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('records logins and failures in the audit log without storing the password', async () => {
      await login({ phone, password: 'wrong-again' });
      const { rows } = await pool.query(
        `SELECT action, metadata::text AS metadata FROM audit_logs
         WHERE actor_user_id = $1 ORDER BY created_at`,
        [userId],
      );
      const actions = rows.map((r) => r.action);
      expect(actions).toContain('auth.registered');
      expect(actions).toContain('auth.login');
      expect(actions).toContain('auth.login_failed');
      expect(JSON.stringify(rows)).not.toContain('wrong-again');
    });

    it('returns 400 when the phone or password is missing', async () => {
      const res = await login({ phone });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
