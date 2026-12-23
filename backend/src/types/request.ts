export type PlatformRole = 'CUSTOMER' | 'SUPER_ADMIN' | 'NONE';
export type CompanyRole = 'COMPANY_ADMIN' | 'COMPANY_STAFF' | 'DRIVER';
export type CompanyStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

/** An active membership, as stored in the database (never as claimed by the client). */
export interface Membership {
  companyId: string;
  companyName: string;
  role: CompanyRole;
  companyStatus: CompanyStatus;
}

/** The verified caller: loaded from the database on every request (SEC-03). */
export interface AuthContext {
  userId: string;
  platformRole: PlatformRole;
  fullName: string;
  phone: string;
  email: string | null;
  preferredLanguage: string;
  /** Set while a temporary password is in use: only change-password and GET /me are allowed. */
  mustChangePassword: boolean;
  memberships: Membership[];
}

/** The company a request acts for. Set only by the tenant guard, from a verified membership. */
export interface TenantContext {
  companyId: string;
  role: CompanyRole;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      tenant?: TenantContext;
    }
  }
}
