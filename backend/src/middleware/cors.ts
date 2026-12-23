import cors from 'cors';
import type { RequestHandler } from 'express';

/**
 * SEC-11: strict CORS allowlist. Only the listed dashboard origins get CORS headers; browsers
 * block every other site. Requests without an Origin (the mobile app, curl, server-to-server) are
 * not affected by CORS. No cookies are used (tokens travel in the Authorization header), so
 * credentials stay off.
 */
export function createCors(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins.map((o) => o.replace(/\/$/, '')));
  return cors({
    origin: (origin, done) => done(null, origin !== undefined && allowed.has(origin)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: [
      'X-Request-Id',
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'Retry-After',
    ],
    maxAge: 600,
  });
}
