import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/** Secrets must be long enough to resist brute force (32+ chars, e.g. `openssl rand -base64 48`). */
const secret = z.string().min(32, 'must be at least 32 characters');

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

/** Treats a blank value (e.g. `LOG_LEVEL=` copied from .env.example) as unset. */
const blankAsUnset = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const schema = z
  .object({
    NODE_ENV: z.preprocess(
      blankAsUnset,
      z.enum(['development', 'test', 'production']).default('development'),
    ),
    PORT: z.preprocess(blankAsUnset, z.coerce.number().int().min(1).max(65535).default(4000)),
    LOG_LEVEL: z.preprocess(
      blankAsUnset,
      z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    ),
    DATABASE_URL: optionalString.pipe(
      z
        .string()
        .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// URL')
        .optional(),
    ),
    // The runtime role gudbi_app (not the table owner, so Row-Level Security applies to it).
    // DATABASE_URL (the owner) is for migrations and the seed.
    APP_DATABASE_URL: optionalString.pipe(
      z
        .string()
        .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// URL')
        .optional(),
    ),
    JWT_ACCESS_SECRET: optionalString.pipe(secret.optional()),
    JWT_REFRESH_SECRET: optionalString.pipe(secret.optional()),
    CORS_ORIGINS: z
      .string()
      .optional()
      .transform((v) =>
        (v ?? '')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url({ protocol: /^https?$/ }))),
    // Number of proxies in front of the API (0 = direct). Rate limits need the real client IP.
    TRUST_PROXY: z.preprocess(blankAsUnset, z.coerce.number().int().min(0).max(10).default(0)),
    GEMINI_API_KEY: optionalString,
    // Road routing for estimates (task 135): self-hosted pgRouting (default), a self-hosted OSRM
    // server, or none. The public OSRM demo server is refused: it would receive driver positions.
    ROUTING_PROVIDER: z.preprocess(
      blankAsUnset,
      z.enum(['pgrouting', 'osrm', 'none']).default('pgrouting'),
    ),
    ROUTING_OSRM_URL: optionalString.pipe(
      z
        .url({ protocol: /^https?$/ })
        .refine((u) => !/router\.project-osrm\.org/i.test(u), 'must be your own OSRM server')
        .optional(),
    ),
    // Address and landmark search (task 135). Off by default: the app then asks for a map pin.
    // Nominatim's usage policy requires an identifying User-Agent and at most 1 request a second.
    GEOCODER: z.preprocess(blankAsUnset, z.enum(['nominatim', 'none']).default('none')),
    GEOCODER_URL: optionalString.pipe(z.url({ protocol: /^https?$/ }).optional()),
    GEOCODER_USER_AGENT: optionalString.pipe(z.string().min(8).max(200).optional()),
    WEBHOOK_ENCRYPTION_KEY: optionalString.pipe(secret.optional()),
    // GPS storage (task 135). Live positions (every 5 s) always reach Socket.IO and the
    // driver's latest record; the history keeps at most one point per interval and is removed
    // after the retention period. Demo defaults: 60 s and 24 hours. PRV-03 caps it at 30 days.
    LOCATION_HISTORY_INTERVAL_S: z.preprocess(
      blankAsUnset,
      z.coerce.number().int().min(5).max(3600).default(60),
    ),
    LOCATION_RETENTION_HOURS: z.preprocess(
      blankAsUnset,
      z.coerce.number().int().min(1).max(720).default(24),
    ),
  })
  .superRefine((env, ctx) => {
    if (env.ROUTING_PROVIDER === 'osrm' && !env.ROUTING_OSRM_URL)
      ctx.addIssue({
        code: 'custom',
        path: ['ROUTING_OSRM_URL'],
        message: 'is required when ROUTING_PROVIDER is osrm',
      });
    if (env.GEOCODER === 'nominatim' && !env.GEOCODER_USER_AGENT)
      ctx.addIssue({
        code: 'custom',
        path: ['GEOCODER_USER_AGENT'],
        message: 'is required when GEOCODER is nominatim (Nominatim usage policy)',
      });
    // Production cannot start without a database or auth secrets.
    if (env.NODE_ENV !== 'production') return;
    for (const key of [
      'DATABASE_URL',
      'APP_DATABASE_URL',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
    ] as const) {
      if (!env[key])
        ctx.addIssue({ code: 'custom', path: [key], message: 'is required in production' });
    }
    if (env.APP_DATABASE_URL && env.APP_DATABASE_URL === env.DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['APP_DATABASE_URL'],
        message: 'must use the app role, not the table owner of DATABASE_URL',
      });
    }
    if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must differ from JWT_ACCESS_SECRET',
      });
    }
  });

export type Config = z.infer<typeof schema>;

/** Thrown when the environment is invalid. The message names variables only, never their values. */
export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** Validates an environment object. Pure: pass `process.env` in production, a plain object in tests. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((i) => `${i.path.join('.') || 'environment'}: ${i.message}`),
    );
  }
  return result.data;
}

/**
 * Loads the repo-root `.env` into `process.env` if it exists (variables already set win).
 * The path is resolved from this file, so it works from `src/` (tsx) and `dist/` (node).
 */
export function loadDotEnv(): void {
  const path = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}
