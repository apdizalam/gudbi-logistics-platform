// Server only: the company's settings and staff accounts (FR-CMP-08, FR-CMP-10).
import { backend } from './backend';
import type { StaffRole } from './roles';

export { ROLE_LABELS, type StaffRole } from './roles';

export interface CompanySettings {
  company: {
    id: string;
    name: string;
    slug: string;
    contactPhone: string | null;
    contactEmail: string | null;
    status: string;
  };
  settings: {
    /** Money as the backend sends it: a string such as "2.50". */
    baseFee: string;
    perKmFee: string;
    currency: string;
    maxConcurrentPerDriver: number;
    assignmentTimeoutMin: number;
    openPoolEnabled: boolean;
  };
}

/** What the database starts a company with, for a company whose settings row is not there yet. */
const DEFAULTS: CompanySettings['settings'] = {
  baseFee: '0.00',
  perKmFee: '0.00',
  currency: 'USD',
  maxConcurrentPerDriver: 3,
  assignmentTimeoutMin: 10,
  openPoolEnabled: false,
};

export async function getSettings() {
  const result = await backend<{
    company: CompanySettings['company'];
    settings: CompanySettings['settings'] | null;
  }>('GET', '/company/settings');
  if (!result.ok) return result;
  return {
    ok: true as const,
    data: { company: result.data.company, settings: result.data.settings ?? DEFAULTS },
  };
}

export interface StaffMember {
  /** The membership's id. */
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  role: StaffRole;
  status: 'ACTIVE' | 'DISABLED';
  /** Still on the temporary password the admin was given. */
  awaitingFirstLogin: boolean;
  /** The signed-in admin: they cannot change their own role or deactivate themselves. */
  isYou: boolean;
}

/** Active first, admins before staff, then by name. */
function byStatus(a: StaffMember, b: StaffMember): number {
  const rank = (m: StaffMember) =>
    m.status === 'DISABLED' ? 2 : m.role === 'COMPANY_ADMIN' ? 0 : 1;
  return rank(a) - rank(b) || a.fullName.localeCompare(b.fullName);
}

export async function listStaff() {
  const result = await backend<{ data: StaffMember[] }>('GET', '/company/staff');
  return result.ok ? { ok: true as const, staff: [...result.data.data].sort(byStatus) } : result;
}

/** One member, or null when it is not one of this company's admins or staff. */
export async function findStaff(id: string) {
  const list = await listStaff();
  if (!list.ok) return list;
  return { ok: true as const, member: list.staff.find((m) => m.id === id) ?? null };
}
