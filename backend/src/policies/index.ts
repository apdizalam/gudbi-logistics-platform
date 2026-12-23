// Resource policies (SEC-04). Pure functions: given the verified caller and a resource, may the
// caller see it? Services load resources scoped by tenant first; policies are the second check.
import { AppError } from '../utils/appError.js';
import type { AuthContext, TenantContext } from '../types/request.js';

export const isSuperAdmin = (auth: AuthContext): boolean => auth.platformRole === 'SUPER_ADMIN';

/** A company-owned resource is visible only inside that company's tenant context. */
export const belongsToTenant = (
  tenant: TenantContext | undefined,
  resource: { companyId: string },
): boolean => tenant !== undefined && tenant.companyId === resource.companyId;

/** Who may see a delivery (used by the delivery module from Phase 04). */
export interface DeliveryAccess {
  companyId: string;
  customerId: string | null;
  driverUserId: string | null;
}

export function canViewDelivery(
  auth: AuthContext,
  tenant: TenantContext | undefined,
  delivery: DeliveryAccess,
): boolean {
  if (isSuperAdmin(auth)) return true;
  // The customer who requested it.
  if (auth.platformRole === 'CUSTOMER' && delivery.customerId === auth.userId) return true;
  if (!belongsToTenant(tenant, delivery)) return false;
  // Company admins and staff see every delivery of their company; drivers only their own.
  if (tenant!.role === 'COMPANY_ADMIN' || tenant!.role === 'COMPANY_STAFF') return true;
  return tenant!.role === 'DRIVER' && delivery.driverUserId === auth.userId;
}

/**
 * Not found, or not visible to the caller: the same 404 either way, so other tenants' IDs
 * cannot be probed (API conventions).
 */
export const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found');

export function assertVisible(visible: boolean): asserts visible {
  if (!visible) throw notFound();
}
