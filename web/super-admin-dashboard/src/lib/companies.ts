// Server only: companies for the Super Admin (FR-ADM-02 to 04) from the backend.
import { backend } from './backend';

export type CompanyStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';
export type CompanyAction = 'approve' | 'reject' | 'suspend' | 'activate';

export interface CompanyListItem {
  id: string;
  name: string;
  slug: string;
  status: CompanyStatus;
  statusReason: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  createdAt: string;
  approvedAt: string | null;
  /** The first Company Admin: for an application, the person who applied. */
  admin: { fullName: string; phone: string } | null;
  drivers: number;
  staff: number;
}

export interface CompanyDetail extends Omit<CompanyListItem, 'drivers' | 'staff'> {
  approvedBy: { fullName: string } | null;
  members: { drivers: number; staff: number; admins: number };
  history: {
    action: string;
    at: string;
    actor: { fullName: string; role: string } | null;
    reason: string | null;
  }[];
}

export async function listCompanies(q?: string) {
  const query = q ? `?q=${encodeURIComponent(q)}` : '';
  const result = await backend<{ data: CompanyListItem[] }>('GET', `/admin/companies${query}`);
  return result.ok ? { ok: true as const, companies: result.data.data } : result;
}

/** One company, or null when there is none with this id. */
export async function getCompany(id: string) {
  const result = await backend<{ company: CompanyDetail }>('GET', `/admin/companies/${id}`);
  if (result.ok) return { ok: true as const, company: result.data.company };
  if (result.error.status === 404) return { ok: true as const, company: null };
  return result;
}
