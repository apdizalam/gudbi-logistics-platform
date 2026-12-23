// Server only: reads the session cookies through next/headers.
import { companyOf, companyPolicy, type Me, type Membership } from '@gaarsi/web-auth';
import { requireSession } from '@gaarsi/web-auth/next';
import { cache } from 'react';

export interface CompanyUser {
  me: Me;
  company: Membership;
  roleLabel: string;
}

/**
 * The signed-in company user, checked on the server (defence in depth: the proxy checked
 * first). Asked once per request, however many components need it. Redirects to the login
 * page when the session is missing or not allowed here.
 */
export const currentUser = cache(async (): Promise<CompanyUser> => {
  const me = await requireSession(companyPolicy);
  // companyPolicy only lets in users with exactly one active company membership.
  const company = companyOf(me)!;
  return {
    me,
    company,
    roleLabel: company.role === 'COMPANY_ADMIN' ? 'Company Admin' : 'Staff',
  };
});
