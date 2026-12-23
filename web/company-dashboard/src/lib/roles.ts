// Company roles shown in the dashboard. Safe for client components (no server code).
export type StaffRole = 'COMPANY_ADMIN' | 'COMPANY_STAFF';

export const ROLE_LABELS: Record<StaffRole, string> = {
  COMPANY_ADMIN: 'Company Admin',
  COMPANY_STAFF: 'Staff (dispatcher)',
};

export const ROLE_OPTIONS = [
  { value: 'COMPANY_STAFF', label: ROLE_LABELS.COMPANY_STAFF },
  { value: 'COMPANY_ADMIN', label: ROLE_LABELS.COMPANY_ADMIN },
];
