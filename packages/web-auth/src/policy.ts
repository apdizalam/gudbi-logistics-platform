// Who may use each dashboard. Decided only from the backend's GET /api/v1/me answer.

export interface Membership {
  companyId: string;
  companyName: string;
  role: 'COMPANY_ADMIN' | 'COMPANY_STAFF' | 'DRIVER';
  companyStatus: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';
}

export interface Me {
  user: {
    id: string;
    fullName: string;
    phone: string;
    platformRole: 'CUSTOMER' | 'NONE' | 'SUPER_ADMIN';
    mustChangePassword: boolean;
  };
  memberships: Membership[];
}

export interface DashboardPolicy {
  /** Short id, also used in cookie names so the two dashboards never share a session. */
  id: 'company' | 'admin';
  /** Null when the user may enter; otherwise the reason shown on the login page. */
  refuse(me: Me): string | null;
}

const TEMPORARY_PASSWORD =
  'Your account still has a temporary password. Set your own password before using the dashboard.';

/** Super Admin dashboard: platform Super Admins only. Company accounts are rejected. */
export const superAdminPolicy: DashboardPolicy = {
  id: 'admin',
  refuse(me) {
    if (me.user.platformRole !== 'SUPER_ADMIN') {
      return 'This dashboard is only for GAARSI Super Admins. Company accounts use the Company Dashboard.';
    }
    if (me.user.mustChangePassword) return TEMPORARY_PASSWORD;
    return null;
  },
};

/** Company dashboard: the admin or staff of exactly one active company. */
export const companyPolicy: DashboardPolicy = {
  id: 'company',
  refuse(me) {
    if (me.user.platformRole === 'SUPER_ADMIN') {
      return 'Super Admins use the GAARSI Super Admin dashboard.';
    }
    const active = me.memberships.filter((m) => m.role !== 'DRIVER');
    if (active.length === 0) {
      return me.memberships.some((m) => m.role === 'DRIVER')
        ? 'Drivers use the GAARSI mobile app.'
        : 'This dashboard is for delivery companies. Customers use the GAARSI mobile app.';
    }
    if (active.length > 1) {
      return 'Your account belongs to more than one company. Contact GAARSI support.';
    }
    if (active[0]!.companyStatus !== 'ACTIVE') {
      return 'Your company account is not active.';
    }
    if (me.user.mustChangePassword) return TEMPORARY_PASSWORD;
    return null;
  },
};

/** The one company a company-dashboard user acts for (after companyPolicy allowed them). */
export const companyOf = (me: Me): Membership | undefined =>
  me.memberships.find((m) => m.role !== 'DRIVER');
