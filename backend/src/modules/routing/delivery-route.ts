// The road route, remaining distance and arrival estimate for an active delivery (FR-CUS-04).
//
// Only real data is used: the driver's latest stored fix, the delivery's own pickup and drop-off,
// and road routes from pgRouting. Nothing is estimated from a straight line or a fixed speed:
// when a part is missing the answer says which, so the app can say so instead of guessing.
import type { DeliveryLocation } from '../tracking/tracking.service.js';
import { project } from './polyline.js';
import type { LatLng, RoadRoute, RoutingService } from './routing.service.js';

export type RouteLeg = 'PICKUP' | 'DROPOFF';

export type RouteUnavailableReason =
  | 'NOT_ACTIVE' // not ACCEPTED, PICKED_UP or IN_TRANSIT: no driver position is shared
  | 'NO_POSITION' // the driver has not sent a position for this delivery yet
  | 'STALE_POSITION' // the last position is too old to estimate from
  | 'ROUTING_UNAVAILABLE' // pgRouting or the road network is not installed
  | 'NO_ROUTE'; // the position or the stop is off the covered road network

export type DeliveryRoute =
  | {
      available: true;
      leg: RouteLeg;
      /** Road distance left on this leg, from the driver's latest position. */
      distanceM: number;
      /** Travel time left on this leg at the road network's typical speeds. */
      durationS: number;
      etaAt: string;
      /** Share of this leg already driven (0–1), or null when not yet known. */
      progress: number | null;
      /** The road from the driver's position to the stop. */
      path: LatLng[];
      position: { lat: number; lng: number; heading: number | null; recordedAt: string };
      /** When the road route was last computed. */
      routedAt: string;
      /** True when this answer recomputed the route because the driver left it. */
      rerouted: boolean;
    }
  | {
      available: false;
      reason: RouteUnavailableReason;
      leg: RouteLeg | null;
      position: { lat: number; lng: number; heading: number | null; recordedAt: string } | null;
    };

export interface ActiveDelivery {
  id: string;
  status: string;
  pickup: LatLng;
  dropoff: LatLng;
}

/** Positions older than this are shown as last known, without an estimate. */
export const STALE_AFTER_MS = 2 * 60_000;
/** The route is recomputed at most this often while the driver stays on it... */
export const RECOMPUTE_EVERY_MS = 30_000;
/** ...or at once when the driver is this far from it (a different road was taken). */
export const OFF_ROUTE_M = 60;

interface Cached {
  leg: RouteLeg;
  route: RoadRoute;
  routedAt: number;
  /** The position the route was computed from, to ignore older fixes arriving late. */
  fromAt: number;
  /** Longest remaining distance seen on this leg: the leg's length when no fixed start exists. */
  longest: number;
}

export function legOf(status: string): RouteLeg | null {
  if (status === 'ACCEPTED') return 'PICKUP';
  if (status === 'PICKED_UP' || status === 'IN_TRANSIT') return 'DROPOFF';
  return null;
}

export function createDeliveryRouteService(
  routing: RoutingService,
  options: { clock?: () => number } = {},
) {
  const clock = options.clock ?? Date.now;
  const cache = new Map<string, Cached>();
  /** Pickup → drop-off road length per delivery: the length of the drop-off leg. */
  const legLength = new Map<string, number | null>();
  /** One computation per delivery at a time; callers in the meantime share it. */
  const inflight = new Map<string, Promise<RoadRoute | null>>();

  async function computed(key: string, from: LatLng, to: LatLng): Promise<RoadRoute | null> {
    const running = inflight.get(key);
    if (running) return running;
    const p = routing.route(from, to).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  return {
    /** Forgets a delivery (it ended, or was reassigned). */
    forget(deliveryId: string) {
      cache.delete(deliveryId);
      legLength.delete(deliveryId);
    },

    async forDelivery(delivery: ActiveDelivery, latest: DeliveryLocation): Promise<DeliveryRoute> {
      const leg = legOf(delivery.status);
      const position = latest.location;
      if (!leg) {
        cache.delete(delivery.id);
        return { available: false, reason: 'NOT_ACTIVE', leg: null, position: null };
      }
      if (!position) return { available: false, reason: 'NO_POSITION', leg, position: null };
      const now = clock();
      const fixAt = Date.parse(position.recordedAt);
      if (now - fixAt > STALE_AFTER_MS)
        return { available: false, reason: 'STALE_POSITION', leg, position };
      if (!(await routing.status()).ready)
        return { available: false, reason: 'ROUTING_UNAVAILABLE', leg, position };

      const stop = leg === 'PICKUP' ? delivery.pickup : delivery.dropoff;
      const here = { lat: position.lat, lng: position.lng };
      let entry = cache.get(delivery.id);
      if (entry && entry.leg !== leg) entry = undefined;

      let rerouted = false;
      let measured = entry ? project(entry.route.path, here) : null;
      const offRoute = measured !== null && measured.offRouteM > OFF_ROUTE_M;
      const due = !entry || (fixAt > entry.fromAt && now - entry.routedAt >= RECOMPUTE_EVERY_MS);
      if (!entry || offRoute || due) {
        const route = await computed(`${delivery.id}:${leg}`, here, stop);
        if (!route) {
          cache.delete(delivery.id);
          return { available: false, reason: 'NO_ROUTE', leg, position };
        }
        rerouted = entry !== undefined && offRoute;
        entry = {
          leg,
          route,
          routedAt: now,
          fromAt: fixAt,
          longest: Math.max(entry?.longest ?? 0, route.distanceM),
        };
        cache.set(delivery.id, entry);
        measured = project(route.path, here);
      }

      const share = measured && measured.totalM > 0 ? measured.remainingM / measured.totalM : 1;
      const distanceM = entry.route.distanceM * share;
      const durationS = entry.route.durationS * share;

      let total: number | null = entry.longest;
      if (leg === 'DROPOFF') {
        if (!legLength.has(delivery.id)) {
          const full = await computed(`${delivery.id}:leg`, delivery.pickup, delivery.dropoff);
          legLength.set(delivery.id, full ? full.distanceM : null);
        }
        total = legLength.get(delivery.id) ?? null;
      }
      const progress = total && total > 0 ? Math.min(1, Math.max(0, 1 - distanceM / total)) : null;

      return {
        available: true,
        leg,
        distanceM: Math.round(distanceM),
        durationS: Math.round(durationS),
        etaAt: new Date(now + durationS * 1000).toISOString(),
        progress: progress === null ? null : Math.round(progress * 1000) / 1000,
        path: trimmed(entry.route.path, here),
        position,
        routedAt: new Date(entry.routedAt).toISOString(),
        rerouted,
      };
    },
  };
}

/** The part of the route still ahead of the driver, starting at their position. */
function trimmed(path: LatLng[], here: LatLng): LatLng[] {
  let bestIndex = 0;
  let bestOff = Infinity;
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const off = Math.hypot(
      p.lat - here.lat,
      (p.lng - here.lng) * Math.cos((here.lat * Math.PI) / 180),
    );
    if (off < bestOff) {
      bestOff = off;
      bestIndex = i;
    }
  }
  return [here, ...path.slice(bestIndex + 1)];
}

export type DeliveryRouteService = ReturnType<typeof createDeliveryRouteService>;
