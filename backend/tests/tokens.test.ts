import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createTokenService } from '../src/modules/auth/tokens.js';

const secrets = {
  accessSecret: 'unit-access-secret-that-is-long-enough-0001',
  refreshSecret: 'unit-refresh-secret-that-is-long-enough-001',
};
const tokens = createTokenService(secrets);

describe('access tokens', () => {
  it('round-trips the claims', async () => {
    const t = await tokens.signAccessToken({ sub: 'user-1', role: 'CUSTOMER', tv: 2 });
    expect(await tokens.verifyAccessToken(t)).toEqual({ sub: 'user-1', role: 'CUSTOMER', tv: 2 });
  });

  it('rejects a token signed with another secret', async () => {
    const other = createTokenService({ ...secrets, accessSecret: 'x'.repeat(40) });
    const t = await other.signAccessToken({ sub: 'user-1', role: 'SUPER_ADMIN', tv: 0 });
    await expect(tokens.verifyAccessToken(t)).rejects.toThrow();
  });

  it('rejects a tampered payload', async () => {
    const t = await tokens.signAccessToken({ sub: 'user-1', role: 'CUSTOMER', tv: 0 });
    const [h, , s] = t.split('.');
    const forged = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        role: 'SUPER_ADMIN',
        tv: 0,
        iss: 'gudbi-api',
        aud: 'gudbi',
      }),
    ).toString('base64url');
    await expect(tokens.verifyAccessToken(`${h}.${forged}.${s}`)).rejects.toThrow();
  });

  it('rejects an expired token', async () => {
    const key = new TextEncoder().encode(secrets.accessSecret);
    const expired = await new SignJWT({ role: 'CUSTOMER', tv: 0 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('gudbi-api')
      .setAudience('gudbi')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);
    await expect(tokens.verifyAccessToken(expired)).rejects.toThrow();
  });

  it('rejects the "none" algorithm', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        role: 'SUPER_ADMIN',
        iss: 'gudbi-api',
        aud: 'gudbi',
        exp: 9e9,
      }),
    ).toString('base64url');
    await expect(tokens.verifyAccessToken(`${header}.${body}.`)).rejects.toThrow();
  });

  it('expires after 15 minutes', async () => {
    const t = await tokens.signAccessToken({ sub: 'u', role: 'CUSTOMER', tv: 0 });
    const payload = JSON.parse(Buffer.from(t.split('.')[1]!, 'base64url').toString());
    expect(payload.exp - payload.iat).toBe(900);
  });
});

describe('refresh tokens', () => {
  it('are random, 256-bit and stored only as a keyed hash', () => {
    const a = tokens.newRefreshToken();
    const b = tokens.newRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(Buffer.from(a.token, 'base64url')).toHaveLength(32);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens.hashRefreshToken(a.token)).toBe(a.hash);
    const otherKey = createTokenService({ ...secrets, refreshSecret: 'y'.repeat(40) });
    expect(otherKey.hashRefreshToken(a.token)).not.toBe(a.hash);
  });
});
