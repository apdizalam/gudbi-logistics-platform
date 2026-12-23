import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env.js';

const secretA = 'a'.repeat(32);
const secretB = 'b'.repeat(32);
const validProd = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/gaarsi',
  APP_DATABASE_URL: 'postgresql://app:pass@localhost:5432/gaarsi',
  JWT_ACCESS_SECRET: secretA,
  JWT_REFRESH_SECRET: secretB,
};

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) return err.problems;
    throw err;
  }
  throw new Error('expected loadConfig to throw');
}

describe('loadConfig', () => {
  it('applies development defaults with an empty environment', () => {
    const config = loadConfig({});
    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.CORS_ORIGINS).toEqual([]);
    expect(config.DATABASE_URL).toBeUndefined();
  });

  it('treats blank values (as in .env.example) as unset', () => {
    const config = loadConfig({ JWT_ACCESS_SECRET: '', GEMINI_API_KEY: '  ', CORS_ORIGINS: '' });
    expect(config.JWT_ACCESS_SECRET).toBeUndefined();
    expect(config.GEMINI_API_KEY).toBeUndefined();
  });

  it('treats blank NODE_ENV, PORT and LOG_LEVEL as unset (defaults apply)', () => {
    const config = loadConfig({ NODE_ENV: '', PORT: ' ', LOG_LEVEL: '' });
    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.LOG_LEVEL).toBeUndefined();
  });

  it('reads TRUST_PROXY as a small whole number, 0 when unset or blank', () => {
    expect(loadConfig({}).TRUST_PROXY).toBe(0);
    expect(loadConfig({ TRUST_PROXY: '' }).TRUST_PROXY).toBe(0);
    expect(loadConfig({ TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(() => loadConfig({ TRUST_PROXY: 'true' })).toThrow(ConfigError);
    expect(() => loadConfig({ TRUST_PROXY: '99' })).toThrow(ConfigError);
  });

  it('parses PORT and a comma-separated CORS list', () => {
    const config = loadConfig({
      PORT: '5000',
      CORS_ORIGINS: 'http://localhost:3001, http://localhost:3002',
    });
    expect(config.PORT).toBe(5000);
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3001', 'http://localhost:3002']);
  });

  it('accepts a complete production environment', () => {
    expect(loadConfig(validProd).NODE_ENV).toBe('production');
  });

  it('stops production when required variables are missing, naming each one', () => {
    const problems = problemsOf({ NODE_ENV: 'production' });
    expect(problems).toEqual(
      expect.arrayContaining([
        'DATABASE_URL: is required in production',
        'APP_DATABASE_URL: is required in production',
        'JWT_ACCESS_SECRET: is required in production',
        'JWT_REFRESH_SECRET: is required in production',
      ]),
    );
  });

  it('refuses to run production as the table owner (RLS would not apply)', () => {
    expect(problemsOf({ ...validProd, APP_DATABASE_URL: validProd.DATABASE_URL })).toContain(
      'APP_DATABASE_URL: must use the app role, not the table owner of DATABASE_URL',
    );
  });

  it('rejects malformed values', () => {
    const problems = problemsOf({
      PORT: 'abc',
      NODE_ENV: 'staging',
      DATABASE_URL: 'mysql://x',
      CORS_ORIGINS: 'not-a-url',
    });
    const keys = problems.map((p) => p.split(':')[0]);
    expect(keys).toEqual(
      expect.arrayContaining(['PORT', 'NODE_ENV', 'DATABASE_URL', 'CORS_ORIGINS.0']),
    );
  });

  it('rejects short or identical JWT secrets', () => {
    expect(problemsOf({ JWT_ACCESS_SECRET: 'short' })[0]).toMatch(/JWT_ACCESS_SECRET: .*32/);
    const same = problemsOf({ ...validProd, JWT_REFRESH_SECRET: secretA });
    expect(same).toContain('JWT_REFRESH_SECRET: must differ from JWT_ACCESS_SECRET');
  });

  it('never includes secret values in the error message', () => {
    const leaked = 'super-secret-value-that-is-too-short';
    try {
      loadConfig({ NODE_ENV: 'production', JWT_ACCESS_SECRET: leaked.slice(0, 10) });
    } catch (err) {
      expect((err as Error).message).not.toContain(leaked.slice(0, 10));
    }
  });
});
