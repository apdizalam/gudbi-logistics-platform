import { randomInt } from 'node:crypto';
import type { RateLimits } from '../src/middleware/rateLimit.js';

/** Limits high enough that tests making many requests from one IP never hit them. */
export const GENEROUS_LIMITS: RateLimits = {
  loginPerAccount: 1000,
  loginPerIp: 1000,
  registerPerIp: 1000,
  authPerIp: 1000,
  apiPerIp: 10_000,
  geocodePerUser: 1000,
};

/**
 * Phone numbers for test users: a random starting point per run, then sequential. The test
 * database keeps users between runs, so clock-based numbers (which repeat) could collide.
 */
export function phoneFactory(prefix: string): () => string {
  let n = randomInt(10_000_000);
  return () => {
    n = (n + 1) % 10_000_000;
    return `+252${prefix}${String(n).padStart(7, '0')}`;
  };
}

/** A random id per run for unique slugs and emails. */
export const newRunId = (): number => randomInt(1_000_000);

/**
 * The runtime role's test URL. Integration tests run the services as gudbi_app, like production,
 * so Row-Level Security applies; the owner URL is only for fixtures. Fails instead of skipping.
 */
export function testAppDatabaseUrl(): string {
  const url = process.env.TEST_APP_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_APP_DATABASE_URL is not set. Run node scripts/setup-local-db.mjs to create gudbi_app.',
    );
  }
  return url;
}
