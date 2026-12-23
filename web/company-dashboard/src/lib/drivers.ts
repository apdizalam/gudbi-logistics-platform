// Server only: the company's drivers (FR-CMP-04) from the backend.
import { backend } from './backend';

export interface Driver {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  plateNumber: string | null;
  availability: 'ONLINE' | 'OFFLINE';
  membershipStatus: 'ACTIVE' | 'DISABLED';
  /** Still on the temporary password the admin was given. */
  awaitingFirstLogin: boolean;
}

/** Active drivers first (online before offline), then deactivated ones; by name within each. */
function byStatus(a: Driver, b: Driver): number {
  const rank = (d: Driver) =>
    d.membershipStatus === 'DISABLED' ? 2 : d.availability === 'ONLINE' ? 0 : 1;
  return rank(a) - rank(b) || a.fullName.localeCompare(b.fullName);
}

export async function listDrivers() {
  const result = await backend<{ data: Driver[] }>('GET', '/company/drivers');
  return result.ok ? { ok: true as const, drivers: [...result.data.data].sort(byStatus) } : result;
}

/** One driver, or null when it is not this company's (the backend shows only its own). */
export async function findDriver(id: string) {
  const list = await listDrivers();
  if (!list.ok) return list;
  return { ok: true as const, driver: list.drivers.find((d) => d.id === id) ?? null };
}

/** The vehicle types offered in the forms; the backend accepts any 2 to 40 characters. */
export const VEHICLE_TYPES = ['Motorbike', 'Tuk-tuk', 'Car', 'Van', 'Bicycle'];
