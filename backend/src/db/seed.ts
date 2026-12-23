// `pnpm db:seed`: creates the first Super Admin (FR-AUTH-05). Super Admins are never created by a
// public route: only by this script, or later by another Super Admin.
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { z } from 'zod';
import { ConfigError, loadConfig, loadDotEnv } from '../config/env.js';
import { password, phone } from '../modules/auth/auth.schemas.js';
import { recordAudit } from '../modules/audit/audit.js';
import { hashPassword } from '../modules/auth/password.js';
import { createPool } from './pool.js';

export const superAdminSchema = z.strictObject({
  fullName: z.string().trim().min(1, 'is required').max(120),
  phone,
  // Stricter than the general rule: this account controls the whole platform.
  password: password.pipe(z.string().min(12, 'must be at least 12 characters')),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email())
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type SuperAdminInput = z.input<typeof superAdminSchema>;

export type SeedResult =
  { outcome: 'created'; userId: string } | { outcome: 'already_exists'; userId: string };

export class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedError';
  }
}

/**
 * Creates the first Super Admin. Does nothing once any Super Admin exists, so re-running it (or
 * leaving the variables in .env) can never add or reset an admin. Refuses a phone or email that
 * already belongs to another account instead of promoting it.
 */
export async function seedSuperAdmin(pool: pg.Pool, raw: SuperAdminInput): Promise<SeedResult> {
  const parsed = superAdminSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SeedError(
      `Invalid Super Admin details:\n${parsed.error.issues
        .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
        .join('\n')}`,
    );
  }
  const input = parsed.data;
  const passwordHash = await hashPassword(input.password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialise concurrent seeds so two runs cannot both create a "first" admin.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('gaarsi.seed.super_admin'))`);
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE platform_role = 'SUPER_ADMIN' ORDER BY created_at LIMIT 1`,
    );
    if (existing.rows[0]) {
      await client.query('ROLLBACK');
      return { outcome: 'already_exists', userId: existing.rows[0].id };
    }
    const taken = await client.query(
      `SELECT 1 FROM users WHERE phone = $1 OR ($2::text IS NOT NULL AND lower(email) = $2)`,
      [input.phone, input.email ?? null],
    );
    if (taken.rowCount) {
      throw new SeedError(
        'That phone number or email already belongs to another account. Use different details: ' +
          'an existing account is never promoted to Super Admin.',
      );
    }
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, phone, email, password_hash, platform_role, preferred_language)
       VALUES ($1, $2, $3, $4, 'SUPER_ADMIN', 'en') RETURNING id`,
      [input.fullName, input.phone, input.email ?? null, passwordHash],
    );
    const userId = rows[0]!.id;
    await recordAudit(client, {
      action: 'admin.super_admin_seeded',
      actor: null,
      target: { type: 'user', id: userId },
      metadata: { source: 'db:seed' },
    });
    await client.query('COMMIT');
    return { outcome: 'created', userId };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Reads a line without echoing it (the password never appears on screen or in shell history). */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new SeedError('Set SUPER_ADMIN_PASSWORD or run this in an interactive terminal.'));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          reject(new SeedError('Cancelled.'));
          return;
        }
        if (ch === '\u0008' || ch === '\u007f') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  loadDotEnv();
  const config = loadConfig(process.env);
  if (!config.DATABASE_URL) {
    throw new SeedError(
      'DATABASE_URL is not set. Add it to the repo-root .env (see .env.example).',
    );
  }
  const env = process.env;
  if (!env['SUPER_ADMIN_PHONE'] || !env['SUPER_ADMIN_NAME']) {
    throw new SeedError('Set SUPER_ADMIN_NAME and SUPER_ADMIN_PHONE in the repo-root .env first.');
  }
  let secret = env['SUPER_ADMIN_PASSWORD'];
  if (!secret) {
    secret = await promptHidden('Choose the Super Admin password (min 12 characters, hidden): ');
    const again = await promptHidden('Type it again: ');
    if (again !== secret)
      throw new SeedError('The two passwords did not match. Nothing was created.');
  }
  const pool = createPool(config.DATABASE_URL);
  try {
    const result = await seedSuperAdmin(pool, {
      fullName: env['SUPER_ADMIN_NAME'],
      phone: env['SUPER_ADMIN_PHONE'],
      email: env['SUPER_ADMIN_EMAIL'],
      password: secret,
    });
    console.log(
      result.outcome === 'created'
        ? 'Super Admin created. Log in with that phone number and password.'
        : 'A Super Admin already exists. Nothing was changed.',
    );
    if (env['SUPER_ADMIN_PASSWORD']) {
      console.log('Now remove SUPER_ADMIN_PASSWORD from .env: it is no longer needed.');
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err: unknown) => {
    const known = err instanceof SeedError || err instanceof ConfigError;
    console.error(known ? (err as Error).message : `Seed failed: ${(err as Error).message}`);
    process.exit(1);
  });
}
