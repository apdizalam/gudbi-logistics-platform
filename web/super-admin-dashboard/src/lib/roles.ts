// Labels for people's roles. Safe for client components (no server code).
export const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: 'Customer',
  SUPER_ADMIN: 'Super Admin',
  COMPANY_ADMIN: 'Company Admin',
  COMPANY_STAFF: 'Staff',
  DRIVER: 'Driver',
};

/** Someone's roles in words: their platform role and each company role. */
export function rolesOf(user: {
  platformRole: string;
  memberships: { role: string; companyName: string }[];
}): string[] {
  const roles = user.memberships.map((m) => `${ROLE_LABELS[m.role] ?? m.role}, ${m.companyName}`);
  if (user.platformRole !== 'NONE')
    roles.unshift(ROLE_LABELS[user.platformRole] ?? user.platformRole);
  return roles.length ? roles : ['No role'];
}
