// Road routes from a self-hosted OSRM server (task 135): the same contract as pgRouting, chosen
// with ROUTING_PROVIDER=osrm. Only the two route ends are sent, never who the delivery is for.
// The public OSRM demo server is refused by configuration, because it would receive positions.
import {
  MAX_SNAP_M,
  type LatLng,
  type RoadRoute,
  type RoutingService,
  type RoutingStatus,
} from './routing.service.js';

type Fetch = typeof fetch;

interface OsrmResponse {
  code: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry: { type: string; coordinates: Array<[number, number]> };
  }>;
  waypoints?: Array<{ distance: number }>;
}

const STATUS_TTL_MS = 60_000;
const coord = (p: LatLng) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;

export function createOsrmRoutingService(options: {
  baseUrl: string;
  fetch?: Fetch;
  timeoutMs?: number;
  clock?: () => number;
}): RoutingService {
  const base = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 3_000;
  const clock = options.clock ?? Date.now;
  let known: { status: RoutingStatus; at: number } | null = null;

  async function call(from: LatLng, to: LatLng): Promise<OsrmResponse> {
    const res = await doFetch(
      `${base}/route/v1/driving/${coord(from)};${coord(to)}?overview=full&geometries=geojson&steps=false`,
      { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } },
    );
    // OSRM answers 400 with a code (NoRoute, NoSegment) for routes it cannot make.
    if (!res.ok && res.status !== 400) throw new Error(`OSRM answered ${res.status}`);
    return (await res.json()) as OsrmResponse;
  }

  function remember(status: RoutingStatus): RoutingStatus {
    known = { status, at: clock() };
    return status;
  }

  async function status(): Promise<RoutingStatus> {
    if (known && clock() - known.at < STATUS_TTL_MS) return known.status;
    try {
      // A zero-length route is the cheapest request that proves the server and its map work.
      const r = await call({ lat: 0, lng: 0 }, { lat: 0, lng: 0 });
      return remember(
        typeof r.code === 'string'
          ? { ready: true }
          : { ready: false, reason: 'PROVIDER_UNREACHABLE' },
      );
    } catch {
      return remember({ ready: false, reason: 'PROVIDER_UNREACHABLE' });
    }
  }

  async function route(from: LatLng, to: LatLng): Promise<RoadRoute | null> {
    let r: OsrmResponse;
    try {
      r = await call(from, to);
    } catch {
      remember({ ready: false, reason: 'PROVIDER_UNREACHABLE' });
      return null;
    }
    const best = r.code === 'Ok' ? r.routes?.[0] : undefined;
    if (!best || best.geometry.type !== 'LineString') return null;
    // Same coverage rule as pgRouting: an end far from any road is outside the routable area.
    if ((r.waypoints ?? []).some((w) => w.distance > MAX_SNAP_M)) return null;
    return {
      distanceM: best.distance,
      durationS: best.duration,
      path: best.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    };
  }

  return { status, route };
}
