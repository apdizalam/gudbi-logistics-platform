// Picks the road-routing backend from configuration (task 135). Every provider implements the
// same RoutingService contract, so estimates, the API and the apps do not change with it.
import type pg from 'pg';
import { createOsrmRoutingService } from './osrm.js';
import { createRoutingService, type RoutingService } from './routing.service.js';

export type RoutingProviderName = 'pgrouting' | 'osrm' | 'none';

/** Routing switched off: every estimate is reported as unavailable, never guessed. */
export const disabledRouting: RoutingService = {
  status: async () => ({ ready: false, reason: 'DISABLED' }),
  route: async () => null,
};

export function createRoutingProvider(
  name: RoutingProviderName,
  deps: { pool?: pg.Pool; osrmUrl?: string; fetch?: typeof fetch },
): RoutingService {
  if (name === 'osrm') {
    if (!deps.osrmUrl) throw new Error('ROUTING_OSRM_URL is required for the osrm provider');
    return createOsrmRoutingService({ baseUrl: deps.osrmUrl, fetch: deps.fetch });
  }
  if (name === 'pgrouting' && deps.pool) return createRoutingService(deps.pool);
  return disabledRouting;
}
