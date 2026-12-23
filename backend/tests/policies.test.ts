import { describe, expect, it } from 'vitest';
import {
  assertVisible,
  belongsToTenant,
  canViewDelivery,
  isSuperAdmin,
  type DeliveryAccess,
} from '../src/policies/index.js';
import type { AuthContext, PlatformRole, TenantContext } from '../src/types/request.js';
import { AppError } from '../src/utils/appError.js';

const COMPANY_A = 'company-a';
const COMPANY_B = 'company-b';

const auth = (userId: string, platformRole: PlatformRole = 'NONE'): AuthContext => ({
  userId,
  platformRole,
  fullName: 'Test',
  phone: '+252634000000',
  email: null,
  preferredLanguage: 'so',
  mustChangePassword: false,
  memberships: [],
});
const tenant = (role: TenantContext['role'], companyId = COMPANY_A): TenantContext => ({
  companyId,
  role,
});

const delivery: DeliveryAccess = {
  companyId: COMPANY_A,
  customerId: 'customer-1',
  driverUserId: 'driver-1',
};

describe('isSuperAdmin', () => {
  it('is true only for SUPER_ADMIN', () => {
    expect(isSuperAdmin(auth('u', 'SUPER_ADMIN'))).toBe(true);
    expect(isSuperAdmin(auth('u', 'CUSTOMER'))).toBe(false);
    expect(isSuperAdmin(auth('u', 'NONE'))).toBe(false);
  });
});

describe('belongsToTenant', () => {
  it('matches only the same company', () => {
    expect(belongsToTenant(tenant('COMPANY_ADMIN'), { companyId: COMPANY_A })).toBe(true);
    expect(belongsToTenant(tenant('COMPANY_ADMIN'), { companyId: COMPANY_B })).toBe(false);
  });
  it('is false without a tenant context', () => {
    expect(belongsToTenant(undefined, { companyId: COMPANY_A })).toBe(false);
  });
});

describe('canViewDelivery', () => {
  it.each([
    ['the customer who requested it', auth('customer-1', 'CUSTOMER'), undefined, true],
    ['another customer', auth('customer-2', 'CUSTOMER'), undefined, false],
    ['an admin of the company', auth('admin-a'), tenant('COMPANY_ADMIN'), true],
    ['staff of the company', auth('staff-a'), tenant('COMPANY_STAFF'), true],
    ['the assigned driver', auth('driver-1'), tenant('DRIVER'), true],
    ['another driver of the same company', auth('driver-2'), tenant('DRIVER'), false],
    ['an admin of another company', auth('admin-b'), tenant('COMPANY_ADMIN', COMPANY_B), false],
    ['the driver id, but in another company', auth('driver-1'), tenant('DRIVER', COMPANY_B), false],
    ['a super admin', auth('root', 'SUPER_ADMIN'), undefined, true],
    ['a signed-in user with no role', auth('nobody'), undefined, false],
  ])('%s → %s', (_label, who, ctx, expected) => {
    expect(canViewDelivery(who, ctx, delivery)).toBe(expected);
  });

  it('does not let a customer see an unassigned delivery of someone else', () => {
    expect(
      canViewDelivery(auth('customer-2', 'CUSTOMER'), undefined, {
        ...delivery,
        customerId: null,
      }),
    ).toBe(false);
  });

  it('does not treat an unassigned delivery as the driver’s', () => {
    expect(
      canViewDelivery(auth('driver-1'), tenant('DRIVER'), { ...delivery, driverUserId: null }),
    ).toBe(false);
  });
});

describe('assertVisible', () => {
  it('throws the same 404 as a missing resource', () => {
    expect(() => assertVisible(false)).toThrow(AppError);
    try {
      assertVisible(false);
    } catch (e) {
      expect(e).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
    }
    expect(() => assertVisible(true)).not.toThrow();
  });
});
