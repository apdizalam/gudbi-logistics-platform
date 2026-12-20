// Road routes over the imported OpenStreetMap network with pgRouting (self-hosted: no address or
// position leaves this database). Each end is snapped onto its nearest road segment, so the route
// starts and ends on the road where the driver or the stop actually is.
import type pg from 'pg';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RoadRoute {
  distanceM: number;
  durationS: number;
  /** The road geometry from the start to the end, in driving order. */
  path: LatLng[];
}

export type RoutingStatus =
  | { ready: true }
  | {
      ready: false;
      reason: 'NO_PGROUTING' | 'NO_ROADS' | 'DISABLED' | 'PROVIDER_UNREACHABLE';
    };

/** One road-routing backend. Swapped by configuration (ROUTING_PROVIDER), never by code. */
export interface RoutingService {
  status(): Promise<RoutingStatus>;
  /** Null when either end is off the covered road network or no drivable route exists. */
  route(from: LatLng, to: LatLng): Promise<RoadRoute | null>;
}

/** A point further than this from any road is outside the area GUDBI can route in. */
export const MAX_SNAP_M = 400;
const STATUS_TTL_MS = 60_000;

interface Snap {
  id: number;
  source: number;
  target: number;
  cost: number;
  reverse_cost: number;
  length_m: number;
  f: number;
  d: number;
  /** [lng, lat] pairs of the part before and after the snapped point, in edge order. */
  before: Array<[number, number]>;
  after: Array<[number, number]>;
}

/** One way to get on or off the network from a snapped point. */
interface Access {
  vertex: number;
  cost: number;
  length: number;
  coords: Array<[number, number]>;
}

const toLatLng = (c: [number, number]): LatLng => ({ lat: c[1], lng: c[0] });

function parseLine(json: string | null): Array<[number, number]> {
  if (!json) return [];
  const g = JSON.parse(json) as { type: string; coordinates: unknown };
  if (g.type === 'LineString') return g.coordinates as Array<[number, number]>;
  if (g.type === 'Point') return [g.coordinates as [number, number]];
  return [];
}

function dedupe(coords: Array<[number, number]>): Array<[number, number]> {
  return coords.filter(
    (c, i) => i === 0 || c[0] !== coords[i - 1]![0] || c[1] !== coords[i - 1]![1],
  );
}

export function createRoutingService(
  pool: pg.Pool,
  options: { timeoutMs?: number; clock?: () => number } = {},
): RoutingService {
  const timeoutMs = options.timeoutMs ?? 3_000;
  const clock = options.clock ?? Date.now;
  let known: { status: RoutingStatus; at: number } | null = null;

  async function status(): Promise<RoutingStatus> {
    if (known && clock() - known.at < STATUS_TTL_MS) return known.status;
    const { rows } = await pool.query<{ ext: boolean; roads: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgrouting') AS ext,
              EXISTS (SELECT 1 FROM road_edges) AS roads`,
    );
    const r = rows[0]!;
    const s: RoutingStatus = !r.ext
      ? { ready: false, reason: 'NO_PGROUTING' }
      : !r.roads
        ? { ready: false, reason: 'NO_ROADS' }
        : { ready: true };
    known = { status: s, at: clock() };
    return s;
  }

  async function snap(db: pg.PoolClient, p: LatLng): Promise<Snap | null> {
    const { rows } = await db.query<{
      id: string;
      source: string;
      target: string;
      cost: number;
      reverse_cost: number;
      length_m: number;
      f: number;
      d: number;
      before: string | null;
      after: string | null;
    }>(
      `WITH q AS (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326) AS p),
            e AS (SELECT r.*, ST_LineLocatePoint(r.geom, q.p) AS f,
                         ST_Distance(r.geom::geography, q.p::geography) AS d
                    FROM road_edges r, q
                   ORDER BY r.geom <-> q.p
                   LIMIT 8)
       SELECT id, source, target, cost, reverse_cost, length_m, f, d,
              ST_AsGeoJSON(ST_LineSubstring(geom, 0, f)) AS before,
              ST_AsGeoJSON(ST_LineSubstring(geom, f, 1)) AS after
         FROM e
        ORDER BY d
        LIMIT 1`,
      [p.lat, p.lng],
    );
    const r = rows[0];
    if (!r || r.d > MAX_SNAP_M) return null;
    return {
      id: Number(r.id),
      source: Number(r.source),
      target: Number(r.target),
      cost: r.cost,
      reverse_cost: r.reverse_cost,
      length_m: r.length_m,
      f: r.f,
      d: r.d,
      before: parseLine(r.before),
      after: parseLine(r.after),
    };
  }

  /** Leaving the start point: along its edge to either end, where that direction is allowed. */
  function departures(s: Snap): Access[] {
    const out: Access[] = [];
    if (s.cost >= 0)
      out.push({
        vertex: s.target,
        cost: (1 - s.f) * s.cost,
        length: (1 - s.f) * s.length_m,
        coords: s.after,
      });
    if (s.reverse_cost >= 0)
      out.push({
        vertex: s.source,
        cost: s.f * s.reverse_cost,
        length: s.f * s.length_m,
        coords: [...s.before].reverse(),
      });
    return out;
  }

  /** Reaching the end point: from either end of its edge, where that direction is allowed. */
  function arrivals(s: Snap): Access[] {
    const out: Access[] = [];
    if (s.cost >= 0)
      out.push({
        vertex: s.source,
        cost: s.f * s.cost,
        length: s.f * s.length_m,
        coords: s.before,
      });
    if (s.reverse_cost >= 0)
      out.push({
        vertex: s.target,
        cost: (1 - s.f) * s.reverse_cost,
        length: (1 - s.f) * s.length_m,
        coords: [...s.after].reverse(),
      });
    return out;
  }

  async function route(from: LatLng, to: LatLng): Promise<RoadRoute | null> {
    if (!(await status()).ready) return null;
    const db = await pool.connect();
    try {
      await db.query('BEGIN READ ONLY');
      await db.query(`SET LOCAL statement_timeout = ${Math.max(100, Math.floor(timeoutMs))}`);
      const a = await snap(db, from);
      const b = await snap(db, to);
      if (!a || !b) return null;

      // Both on the same stretch of road, in a drivable direction: no junction needed.
      if (a.id === b.id) {
        const forward = a.f <= b.f && a.cost >= 0;
        const backward = a.f > b.f && a.reverse_cost >= 0;
        if (forward || backward) {
          const { rows } = await db.query<{ g: string }>(
            `SELECT ST_AsGeoJSON(ST_LineSubstring(geom, LEAST($2::float8, $3::float8), GREATEST($2::float8, $3::float8))) AS g
               FROM road_edges WHERE id = $1`,
            [a.id, a.f, b.f],
          );
          let coords = parseLine(rows[0]?.g ?? null);
          if (backward) coords = coords.reverse();
          const share = Math.abs(b.f - a.f);
          return {
            distanceM: share * a.length_m,
            durationS: share * (forward ? a.cost : a.reverse_cost),
            path: dedupe(coords).map(toLatLng),
          };
        }
      }

      const starts = departures(a);
      const ends = arrivals(b);
      if (starts.length === 0 || ends.length === 0) return null;
      const { rows } = await db.query<{
        path_seq: number;
        start_vid: string;
        end_vid: string;
        node: string;
        edge: string;
        agg_cost: number;
      }>(
        `SELECT path_seq, start_vid, end_vid, node, edge, agg_cost
           FROM pgr_dijkstra(
             'SELECT id, source, target, cost, reverse_cost FROM road_edges',
             $1::bigint[], $2::bigint[], true)
          ORDER BY start_vid, end_vid, path_seq`,
        [starts.map((s) => s.vertex), ends.map((e) => e.vertex)],
      );

      // Total for each (departure, arrival) pair; pgRouting omits pairs with no path and pairs
      // where both vertices are the same (cost 0).
      const paths = new Map<
        string,
        { agg: number; steps: Array<{ node: number; edge: number }> }
      >();
      for (const r of rows) {
        const key = `${r.start_vid}>${r.end_vid}`;
        const entry = paths.get(key) ?? { agg: 0, steps: [] };
        entry.steps.push({ node: Number(r.node), edge: Number(r.edge) });
        if (Number(r.edge) === -1) entry.agg = r.agg_cost;
        paths.set(key, entry);
      }
      let best: {
        s: Access;
        e: Access;
        total: number;
        steps: Array<{ node: number; edge: number }>;
      } | null = null;
      for (const s of starts)
        for (const e of ends) {
          const p =
            s.vertex === e.vertex ? { agg: 0, steps: [] } : paths.get(`${s.vertex}>${e.vertex}`);
          if (!p) continue;
          const total = s.cost + p.agg + e.cost;
          if (!best || total < best.total) best = { s, e, total, steps: p.steps };
        }
      if (!best) return null;

      const edgeIds = best.steps.filter((st) => st.edge !== -1).map((st) => st.edge);
      const geoms = new Map<
        number,
        { source: number; length: number; coords: Array<[number, number]> }
      >();
      if (edgeIds.length > 0) {
        const { rows: er } = await db.query<{
          id: string;
          source: string;
          length_m: number;
          g: string;
        }>(
          `SELECT id, source, length_m, ST_AsGeoJSON(geom) AS g FROM road_edges WHERE id = ANY($1::bigint[])`,
          [edgeIds],
        );
        for (const r of er)
          geoms.set(Number(r.id), {
            source: Number(r.source),
            length: r.length_m,
            coords: parseLine(r.g),
          });
      }
      let coords: Array<[number, number]> = [...best.s.coords];
      let length = best.s.length + best.e.length;
      for (const st of best.steps) {
        if (st.edge === -1) continue;
        const g = geoms.get(st.edge);
        if (!g) return null;
        length += g.length;
        // Each step leaves `node` along `edge`: keep the edge's order if it starts there.
        coords = coords.concat(g.source === st.node ? g.coords : [...g.coords].reverse());
      }
      coords = coords.concat(best.e.coords);
      return { distanceM: length, durationS: best.total, path: dedupe(coords).map(toLatLng) };
    } finally {
      await db.query('ROLLBACK').catch(() => undefined);
      db.release();
    }
  }

  return { status, route };
}
