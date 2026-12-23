import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTIONS,
  recordAudit,
  redactMetadata,
  type AuditAction,
} from '../src/modules/audit/audit.js';

describe('redactMetadata', () => {
  it('drops secret-looking keys at any depth and keeps the rest', () => {
    expect(
      redactMetadata({
        reason: 'Unpaid fees',
        password: 'x',
        newPassword: 'y',
        refreshToken: 'z',
        nested: { apiKey: 'k', webhook_secret: 's', plate: 'BRM 1' },
        list: [{ accessToken: 't', step: 1 }],
        authorization: 'Bearer abc',
        passwordHash: '$argon2id$...',
      }),
    ).toEqual({ reason: 'Unpaid fees', nested: { plate: 'BRM 1' }, list: [{ step: 1 }] });
  });

  it('leaves plain values alone', () => {
    expect(redactMetadata('text')).toBe('text');
    expect(redactMetadata(null)).toBeNull();
    expect(redactMetadata([1, 2])).toEqual([1, 2]);
  });
});

describe('recordAudit', () => {
  const fakeDb = () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    return {
      calls,
      query: async (sql: string, params: unknown[]) => {
        calls.push({ sql, params });
        return { rows: [], rowCount: 1 };
      },
    };
  };

  it('writes one INSERT with redacted metadata', async () => {
    const db = fakeDb();
    await recordAudit(db as never, {
      action: 'company.suspended',
      actor: { userId: 'admin-1', role: 'SUPER_ADMIN' },
      companyId: 'company-1',
      target: { type: 'company', id: 'company-1' },
      metadata: { reason: 'Unpaid fees', token: 'secret' },
      ip: '203.0.113.5',
    });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.sql).toMatch(/^INSERT INTO audit_logs/);
    expect(db.calls[0]!.params).toEqual([
      'admin-1',
      'SUPER_ADMIN',
      'company-1',
      'company.suspended',
      'company',
      'company-1',
      JSON.stringify({ reason: 'Unpaid fees' }),
      '203.0.113.5',
    ]);
  });

  it('refuses an action that is not in the catalogue', async () => {
    const db = fakeDb();
    await expect(
      recordAudit(db as never, { action: 'made.up' as AuditAction, actor: null }),
    ).rejects.toThrow(/Unknown audit action/);
    expect(db.calls).toHaveLength(0);
  });

  it('covers the SEC-09 categories: logins, approvals, suspensions, role and assignment changes', () => {
    for (const action of [
      'auth.login',
      'auth.login_failed',
      'company.approved',
      'company.suspended',
      'member.role_changed',
      'delivery.assigned',
      'delivery.reassigned',
      'api_key.created',
    ]) {
      expect(AUDIT_ACTIONS).toHaveProperty(action);
    }
  });

  it('uses action names the database accepts (lowercase dotted)', () => {
    for (const action of Object.keys(AUDIT_ACTIONS)) {
      expect(action).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    }
  });
});
