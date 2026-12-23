// Server only: the company's live map (FR-CMP-06) from GET /company/live.
import { backend } from './backend';

export interface LivePoint {
  lat: number;
  lng: number;
}

export interface LiveDriver {
  id: string;
  fullName: string;
  vehicleType: string;
  plateNumber: string | null;
  availability: 'ONLINE' | 'OFFLINE';
  /** Only online drivers are placed on the map (PRV-01). */
  location: (LivePoint & { recordedAt: string }) | null;
  activeDeliveries: number;
}

export interface LiveDelivery {
  id: string;
  trackingCode: string;
  status: string;
  driverId: string | null;
  pickup: LivePoint & { text: string };
  dropoff: LivePoint & { text: string };
  createdAt: string;
  isDemo: boolean;
}

export interface LiveSnapshot {
  drivers: LiveDriver[];
  deliveries: LiveDelivery[];
  /** When the backend answered. */
  at: string;
}

export const getLive = () => backend<LiveSnapshot>('GET', '/company/live');
