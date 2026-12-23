// Server only: platform users, statistics, configuration and audit log for the Super Admin
// (FR-ADM-05 to 08) from the backend.
import { backend } from './backend';

export interface PlatformStats {
  companies: Record<'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED', number>;
  customers: number;
  drivers: { total: number; online: number };
  /** null: not recorded yet (deliveries and AI arrive in later phases). */
  deliveriesPerDay: { date: string; count: number }[] | null;
  aiUsage: { today: number } | null;
}

export type UserRole = 'CUSTOMER' | 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'COMPANY_STAFF' | 'DRIVER';

export interface PlatformUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  platformRole: 'CUSTOMER' | 'SUPER_ADMIN' | 'NONE';
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  memberships: {
    companyId: string;
    companyName: string;
    companyStatus: string;
    role: 'COMPANY_ADMIN' | 'COMPANY_STAFF' | 'DRIVER';
    status: 'ACTIVE' | 'DISABLED';
  }[];
}

export interface PlatformUserDetail extends PlatformUser {
  activeSessions: number;
}

export interface ConfigEntry {
  key: string;
  label: string;
  value: unknown;
  isDefault: boolean;
  updatedAt: string | null;
  updatedBy: { fullName: string } | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  createdAt: string;
  actorRole: string | null;
  actor: { id: string; fullName: string; phone: string } | null;
  company: { id: string; name: string } | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
}

const query = (params: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const qs = p.toString();
  return qs ? `?${qs}` : '';
};

export async function getStats() {
  const result = await backend<PlatformStats>('GET', '/admin/stats');
  return result.ok ? { ok: true as const, stats: result.data } : result;
}

export async function listUsers(filter: { q?: string; role?: string; status?: string }) {
  const result = await backend<{ data: PlatformUser[] }>('GET', `/admin/users${query(filter)}`);
  return result.ok ? { ok: true as const, users: result.data.data } : result;
}

/** One person, or null when there is none with this id. */
export async function getUser(id: string) {
  const result = await backend<{ user: PlatformUserDetail }>('GET', `/admin/users/${id}`);
  if (result.ok) return { ok: true as const, user: result.data.user };
  if (result.error.status === 404) return { ok: true as const, user: null };
  return result;
}

export async function getConfig() {
  const result = await backend<{ data: ConfigEntry[] }>('GET', '/admin/config');
  return result.ok ? { ok: true as const, config: result.data.data } : result;
}

export async function listAuditLogs(filter: {
  action?: string;
  actor?: string;
  companyId?: string;
  from?: string;
  to?: string;
  cursor?: string;
}) {
  const result = await backend<{
    data: AuditEntry[];
    nextCursor: string | null;
    actions: Record<string, string>;
  }>('GET', `/admin/audit-logs${query(filter)}`);
  return result.ok ? { ok: true as const, ...result.data } : result;
}
