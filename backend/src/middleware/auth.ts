import type { RequestHandler } from 'express';
import type { AuthService } from '../modules/auth/auth.service.js';
import type { CompanyRole, PlatformRole } from '../types/request.js';
import { AppError } from '../utils/appError.js';

const unauthenticated = (message = 'Please log in to continue') =>
  new AppError(401, 'UNAUTHENTICATED', message);
const forbidden = () => new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');

/**
 * Verifies `Authorization: Bearer <access token>` and loads the caller from the database:
 * account status, current platform role, token version and active memberships (SEC-02, SEC-03).
 */
export function requireAuth(
  auth: AuthService,
  options: {
    /** Let a user with a temporary password through (only GET /me and change-password). */
    allowPasswordChangePending?: boolean;
  } = {},
): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    const match = typeof header === 'string' ? /^Bearer ([A-Za-z0-9._-]+)$/.exec(header) : null;
    if (!match) return next(unauthenticated());
    const context = await auth.resolveAccessToken(match[1]!);
    if (!context) return next(unauthenticated('Your session has expired. Please log in again.'));
    // FR-AUTH-03: a temporary password unlocks nothing until it is replaced.
    if (context.mustChangePassword && !options.allowPasswordChangePending) {
      return next(
        new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please set a new password to continue'),
      );
    }
    req.auth = context;
    next();
  };
}

/** Allows only the given platform roles (e.g. CUSTOMER, SUPER_ADMIN). Use after requireAuth. */
export function requirePlatformRole(...roles: PlatformRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(unauthenticated());
    next(roles.includes(req.auth.platformRole) ? undefined : forbidden());
  };
}

/**
 * Sets the tenant context from the caller's verified membership and allows only the given
 * company roles. Any companyId in the body, query, params or headers is ignored (SEC-03).
 * A company that is not ACTIVE (pending, suspended, rejected) is blocked: 403 COMPANY_SUSPENDED.
 */
export function requireCompanyRole(...roles: CompanyRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(unauthenticated());
    const memberships = req.auth.memberships;
    // MVP: one active company per account. Several would make the tenant ambiguous, so refuse
    // rather than guess.
    if (memberships.length !== 1) return next(forbidden());
    const membership = memberships[0]!;
    if (membership.companyStatus !== 'ACTIVE') {
      return next(new AppError(403, 'COMPANY_SUSPENDED', 'This company account is not active'));
    }
    if (!roles.includes(membership.role)) return next(forbidden());
    req.tenant = { companyId: membership.companyId, role: membership.role };
    next();
  };
}
