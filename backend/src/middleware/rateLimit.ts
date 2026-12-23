import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/appError.js';

/** Requests allowed per window. Defaults follow SEC-07; tests may raise them. */
export interface RateLimits {
  /** Login attempts per IP + phone number, per minute (SEC-07: 5). */
  loginPerAccount: number;
  /** Login attempts per IP across all phone numbers, per minute (credential stuffing). */
  loginPerIp: number;
  /** Registrations per IP, per hour (bulk fake accounts). */
  registerPerIp: number;
  /** All other auth calls (refresh, logout) per IP, per minute. */
  authPerIp: number;
  /** Every /api request per IP, per minute. */
  apiPerIp: number;
  /** Address searches per signed-in user, per minute (task 135; the provider allows 1/s). */
  geocodePerUser: number;
}

export const DEFAULT_RATE_LIMITS: RateLimits = {
  loginPerAccount: 5,
  loginPerIp: 30,
  registerPerIp: 20,
  authPerIp: 60,
  apiPerIp: 300,
  geocodePerUser: 20,
};

const MINUTE = 60_000;

/** IPv6 addresses are grouped by /56 so one host cannot rotate addresses to escape the limit. */
const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

/** The phone as typed, normalised the same way as validation does, so "+252 63..." is one account. */
function phoneKey(req: Request): string {
  const raw = (req.body as { phone?: unknown } | undefined)?.phone;
  return typeof raw === 'string' ? raw.trim().replace(/[\s\-()]/g, '') : '';
}

function limiter(
  limit: number,
  windowMs: number,
  keyGenerator: (req: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator,
    // RateLimit-Limit / RateLimit-Remaining / RateLimit-Reset plus Retry-After (API conventions).
    standardHeaders: 'draft-6',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Please wait and try again.')),
  });
}

export function createRateLimiters(overrides: Partial<RateLimits> = {}) {
  const l = { ...DEFAULT_RATE_LIMITS, ...overrides };
  return {
    api: limiter(l.apiPerIp, MINUTE, ipKey),
    login: [
      limiter(l.loginPerIp, MINUTE, ipKey),
      limiter(l.loginPerAccount, MINUTE, (req) => `${ipKey(req)}|${phoneKey(req)}`),
    ],
    register: limiter(l.registerPerIp, 60 * MINUTE, ipKey),
    auth: limiter(l.authPerIp, MINUTE, ipKey),
    // After requireAuth: keyed by account so one user cannot use up the shared search budget.
    geocode: limiter(l.geocodePerUser, MINUTE, (req) => req.auth?.userId ?? ipKey(req)),
  };
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;
