// Refresh token rotation, reuse detection and logout (task 52: SEC-02, FR-AUTH-06)
// through the real HTTP endpoints against gaarsi_test.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { GENEROUS_LIMITS, phoneFactory, testAppDatabaseUrl } from './helpers.js';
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

const newPhone = phoneFactory('65');
const PASSWORD = 'refresh test passphrase';

describe.skipIf(!url)('auth: refresh rotation, reuse detection and logout (integration)', () => {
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

  const post = (path: string, body: Record<string, unknown>) =>
    request(app).post(`/api/v1/auth/${path}`).send(body);
  const refresh = (refreshToken: string) => post('refresh', { refreshToken });

  /** Registers a fresh customer and returns their first session. */
  async function newSession() {
    const phone = newPhone();
    const res = await post('register', { fullName: 'Refresh User', phone, password: PASSWORD });
    expect(res.status).toBe(201);
    return {
      phone,
      userId: res.body.user.id as string,
      refreshToken: res.body.refreshToken as string,
    };
  }

  const row = async (token: string) =>
    (
      await pool.query(
        `SELECT id, family_id, revoked_at, replaced_by FROM refresh_tokens WHERE token_hash = $1`,
        [tokens.hashRefreshToken(token)],
      )
    ).rows[0];

  const tokenVersion = async (userId: string) =>
    (await pool.query(`SELECT token_version FROM users WHERE id = $1`, [userId])).rows[0]
      .token_version;

  it('rotates: returns a new pair, revokes the old token and links it to the new one', async () => {
    const s = await newSession();
    const res = await refresh(s.refreshToken);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.user.id).toBe(s.userId);
    expect(res.body.refreshToken).not.toBe(s.refreshToken);
    expect(res.body).not.toHaveProperty('refreshTokenId');
    expect((await tokens.verifyAccessToken(res.body.accessToken)).sub).toBe(s.userId);

    const oldRow = await row(s.refreshToken);
    const newRow = await row(res.body.refreshToken);
    expect(oldRow.revoked_at).not.toBeNull();
    expect(oldRow.replaced_by).toBe(newRow.id);
    expect(newRow.family_id).toBe(oldRow.family_id); // same login session
    expect(newRow.revoked_at).toBeNull();

    // The new token keeps working, again and again.
    const again = await refresh(res.body.refreshToken);
    expect(again.status).toBe(200);
  });

  it('detects reuse of a stolen token: revokes the whole session and bumps token_version', async () => {
    const s = await newSession();
    // The attacker copied the token; the real user refreshes first.
    const victim = await refresh(s.refreshToken);
    expect(victim.status).toBe(200);
    const versionBefore = await tokenVersion(s.userId);

    // The attacker now presents the copied (already used) token.
    const attacker = await refresh(s.refreshToken);
    expect(attacker.status).toBe(401);
    expect(attacker.body.error.code).toBe('UNAUTHENTICATED');
    expect(attacker.body).not.toHaveProperty('accessToken');

    // The whole family is revoked, so the victim's current token stops working too...
    const familyId = (await row(s.refreshToken)).family_id;
    const { rows } = await pool.query(
      `SELECT count(*)::int AS live FROM refresh_tokens WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId],
    );
    expect(rows[0].live).toBe(0);
    expect((await refresh(victim.body.refreshToken)).status).toBe(401);
    // ...every access token issued so far is invalidated (enforced by the auth middleware, task 54)...
    expect(await tokenVersion(s.userId)).toBe(versionBefore + 1);
    // ...and it is audited.
    const audit = await pool.query(
      `SELECT count(*)::int AS n FROM audit_logs
       WHERE actor_user_id = $1 AND action = 'auth.refresh_reuse_detected'`,
      [s.userId],
    );
    expect(audit.rows[0].n).toBe(1);

    // Logging in again works and starts a clean session with the new version.
    const relogin = await post('login', { phone: s.phone, password: PASSWORD });
    expect(relogin.status).toBe(200);
    expect((await tokens.verifyAccessToken(relogin.body.accessToken)).tv).toBe(versionBefore + 1);
  });

  it('lets only one of two simultaneous refreshes with the same token succeed', async () => {
    const s = await newSession();
    const results = await Promise.all([refresh(s.refreshToken), refresh(s.refreshToken)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('does not affect the user’s other sessions (other devices)', async () => {
    const s = await newSession();
    const otherDevice = await post('login', { phone: s.phone, password: PASSWORD });
    await refresh(s.refreshToken);
    await refresh(s.refreshToken); // reuse on the first session → that family is revoked
    expect((await refresh(otherDevice.body.refreshToken)).status).toBe(200);
  });

  it('rejects an unknown, expired or disabled-user token with the same 401', async () => {
    const unknown = await refresh('x'.repeat(43));

    const expiredSession = await newSession();
    // Backdate created_at too, so the expiry-after-creation check still holds.
    await pool.query(
      `UPDATE refresh_tokens SET created_at = now() - interval '31 days', expires_at = now() - interval '1 second'
       WHERE token_hash = $1`,
      [tokens.hashRefreshToken(expiredSession.refreshToken)],
    );
    const expired = await refresh(expiredSession.refreshToken);

    const disabledSession = await newSession();
    await pool.query(`UPDATE users SET status = 'DISABLED' WHERE id = $1`, [
      disabledSession.userId,
    ]);
    const disabled = await refresh(disabledSession.refreshToken);

    for (const res of [unknown, expired, disabled]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toMatchObject({
        code: 'UNAUTHENTICATED',
        message: 'Your session has expired. Please log in again.',
      });
    }
  });

  it('returns 400 when the refresh token is missing', async () => {
    const res = await post('refresh', {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  describe('POST /api/v1/auth/logout', () => {
    it('ends the session: 204, then the refresh token no longer works', async () => {
      const s = await newSession();
      const rotated = await refresh(s.refreshToken); // logout must also cover rotated tokens
      const res = await post('logout', { refreshToken: rotated.body.refreshToken });
      expect(res.status).toBe(204);
      expect((await refresh(rotated.body.refreshToken)).status).toBe(401);

      const audit = await pool.query(
        `SELECT count(*)::int AS n FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.logout'`,
        [s.userId],
      );
      expect(audit.rows[0].n).toBe(1);
    });

    it('keeps other devices signed in', async () => {
      const s = await newSession();
      const otherDevice = await post('login', { phone: s.phone, password: PASSWORD });
      await post('logout', { refreshToken: s.refreshToken }).expect(204);
      expect((await refresh(otherDevice.body.refreshToken)).status).toBe(200);
    });

    it('always answers 204, even for an unknown or already-revoked token', async () => {
      const s = await newSession();
      await post('logout', { refreshToken: s.refreshToken }).expect(204);
      await post('logout', { refreshToken: s.refreshToken }).expect(204);
      await post('logout', { refreshToken: 'not-a-real-token' }).expect(204);
    });
  });
});
