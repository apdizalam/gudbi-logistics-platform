// Rate limiting (SEC-07), security headers and CORS allowlist (SEC-11): task 53.
// A stand-in auth service is used: these tests are about the HTTP layer, not the database.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AuthService } from '../src/modules/auth/auth.service.js';
import { AppError } from '../src/utils/appError.js';

const fakeAuth = {
  login: async () => {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Phone number or password is incorrect');
  },
  register: async () => {
    throw new AppError(409, 'PHONE_IN_USE', 'An account with this phone number already exists');
  },
  refresh: async () => {
    throw new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Please log in again.');
  },
  logout: async () => undefined,
} as unknown as AuthService;

const login = (app: ReturnType<typeof createApp>, phone: string, ip = '203.0.113.10') =>
  request(app)
    .post('/api/v1/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ phone, password: 'guess' });

describe('rate limiting (SEC-07)', () => {
  it('returns 429 on the 6th login attempt in a minute for the same account', async () => {
    const app = createApp({ auth: fakeAuth, trustProxy: 1 });
    for (let i = 1; i <= 5; i++) {
      const res = await login(app, '+252634000001');
      expect(res.status, `attempt ${i}`).toBe(401);
      expect(res.headers['ratelimit-limit']).toBeDefined();
    }
    const sixth = await login(app, '+252634000001');
    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait and try again.',
    });
    expect(sixth.body.error.requestId).toBeTruthy();
    expect(sixth.headers['retry-after']).toBeDefined();
    expect(sixth.headers['ratelimit-remaining']).toBe('0');
  });

  it('counts the same phone typed differently as one account', async () => {
    const app = createApp({ auth: fakeAuth, trustProxy: 1 });
    for (let i = 0; i < 5; i++) await login(app, i % 2 ? '+252 63 400 0002' : '+252-634-000-002');
    expect((await login(app, '+252634000002')).status).toBe(429);
  });

  it('keeps other accounts and other visitors unaffected', async () => {
    const app = createApp({ auth: fakeAuth, trustProxy: 1 });
    for (let i = 0; i < 6; i++) await login(app, '+252634000003');
    expect((await login(app, '+252634000004')).status).toBe(401); // other phone, same IP
    expect((await login(app, '+252634000003', '198.51.100.7')).status).toBe(401); // other IP
  });

  it('limits one IP trying many phone numbers (credential stuffing)', async () => {
    const app = createApp({ auth: fakeAuth, trustProxy: 1, rateLimits: { loginPerIp: 3 } });
    for (let i = 0; i < 3; i++) await login(app, `+25263400010${i}`);
    expect((await login(app, '+252634000199')).status).toBe(429);
  });

  it('limits registrations per IP', async () => {
    const app = createApp({ auth: fakeAuth, rateLimits: { registerPerIp: 2 } });
    const register = () =>
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'X', phone: '+252634000500', password: 'password-123' });
    await register().expect(409);
    await register().expect(409);
    expect((await register()).status).toBe(429);
  });

  it('limits refresh and logout per IP', async () => {
    const app = createApp({ auth: fakeAuth, rateLimits: { authPerIp: 2 } });
    const refresh = () => request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'x' });
    await refresh().expect(401);
    await refresh().expect(401);
    expect((await refresh()).status).toBe(429);
  });

  it('applies a general limit to every /api route, but not to /health', async () => {
    const app = createApp({ rateLimits: { apiPerIp: 2 } });
    await request(app).get('/api/v1/nothing').expect(404);
    await request(app).get('/api/v1/nothing').expect(404);
    expect((await request(app).get('/api/v1/nothing')).status).toBe(429);
    for (let i = 0; i < 5; i++) await request(app).get('/health').expect(200);
  });

  it('ignores X-Forwarded-For unless trust proxy is configured (no spoofing)', async () => {
    const app = createApp({ auth: fakeAuth }); // trustProxy not set
    for (let i = 0; i < 5; i++) await login(app, '+252634000300', `192.0.2.${i}`);
    // Different forged IPs, but the real IP is the same: still blocked.
    expect((await login(app, '+252634000300', '192.0.2.99')).status).toBe(429);
  });
});

describe('security headers (SEC-11)', () => {
  it('sets Helmet headers on every response, including errors', async () => {
    const app = createApp();
    for (const path of ['/health', '/api/v1/missing']) {
      const res = await request(app).get(path);
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
      expect(res.headers).not.toHaveProperty('x-powered-by');
    }
  });
});

describe('CORS allowlist (SEC-11)', () => {
  const allowed = 'http://localhost:3001';
  const app = createApp({ corsOrigins: [allowed, 'http://localhost:3002/'] });

  it('allows a listed dashboard origin', async () => {
    const res = await request(app).get('/health').set('Origin', allowed);
    expect(res.headers['access-control-allow-origin']).toBe(allowed);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('accepts an origin listed with a trailing slash', async () => {
    const res = await request(app).get('/health').set('Origin', 'http://localhost:3002');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3002');
  });

  it('gives no CORS headers to any other site', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight from a listed origin with the allowed methods and headers', async () => {
    const res = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', allowed)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(allowed);
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    expect(res.headers['access-control-allow-headers']).toMatch(/authorization/i);
  });

  it('allows nothing cross-origin when no origins are configured', async () => {
    const res = await request(createApp()).get('/health').set('Origin', allowed);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not affect requests without an Origin (mobile app, servers)', async () => {
    await request(app).get('/health').expect(200);
  });
});
