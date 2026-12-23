// Turns OpenStreetMap ways into a routable graph: one edge per stretch of road between two
// junctions, costed in travel seconds for its road class (or its posted maxspeed).

export interface OverpassResponse {
  elements: Array<
    | { type: 'node'; id: number; lat: number; lon: number }
    | { type: 'way'; id: number; nodes: number[]; tags?: Record<string, string> }
  >;
}

export interface RoadEdge {
  source: number;
  target: number;
  /** Seconds to drive source → target; -1 when that direction is not allowed. */
  cost: number;
  /** Seconds to drive target → source; -1 when that direction is not allowed. */
  reverseCost: number;
  lengthM: number;
  highway: string;
  wayId: number;
  /** GeoJSON order: [lng, lat]. */
  coords: Array<[number, number]>;
}

/** Typical urban driving speeds (km/h) by road class, used when no maxspeed is posted. */
export const ROAD_SPEED_KMH: Record<string, number> = {
  motorway: 80,
  trunk: 60,
  primary: 50,
  secondary: 40,
  tertiary: 35,
  unclassified: 30,
  residential: 25,
  road: 25,
  service: 15,
  living_street: 10,
  track: 15,
};

export function speedKmh(tags: Record<string, string>): number {
  const posted = Number.parseFloat(tags.maxspeed ?? '');
  const base = (tags.highway ?? '').replace(/_link$/, '');
  const typical = ROAD_SPEED_KMH[base] ?? 20;
  // A posted limit is an upper bound; in town traffic rarely reaches it.
  return Number.isFinite(posted) && posted > 0 ? Math.min(posted, typical * 1.25) : typical;
}

/** Great-circle distance in metres. */
export function haversineM(a: [number, number], b: [number, number]): number {
  const R = 6_371_008.8;
  const toRad = Math.PI / 180;
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function oneway(tags: Record<string, string>): 0 | 1 | -1 {
  const v = tags.oneway;
  if (v === '-1' || v === 'reverse') return -1;
  if (v === 'yes' || v === 'true' || v === '1') return 1;
  if (v === 'no') return 0;
  if (tags.junction === 'roundabout' || tags.highway === 'motorway') return 1;
  return 0;
}

export function buildRoadGraph(data: OverpassResponse): RoadEdge[] {
  const nodes = new Map<number, [number, number]>();
  const ways: Array<{ id: number; nodes: number[]; tags: Record<string, string> }> = [];
  for (const el of data.elements) {
    if (el.type === 'node') nodes.set(el.id, [el.lon, el.lat]);
    else if (
      el.type === 'way' &&
      el.tags?.highway &&
      el.tags.access !== 'no' &&
      el.tags.access !== 'private'
    )
      ways.push({ id: el.id, nodes: el.nodes, tags: el.tags });
  }

  // A node shared by two ways (or used twice by one) is a junction where routes can turn.
  const uses = new Map<number, number>();
  for (const way of ways) for (const id of way.nodes) uses.set(id, (uses.get(id) ?? 0) + 1);

  const edges: RoadEdge[] = [];
  for (const way of ways) {
    const kmh = speedKmh(way.tags);
    const dir = oneway(way.tags);
    let coords: Array<[number, number]> = [];
    let start = way.nodes[0];
    let length = 0;
    for (let i = 0; i < way.nodes.length; i++) {
      const id = way.nodes[i]!;
      const point = nodes.get(id);
      if (!point) {
        // A node outside the download: the road leaves the area here.
        coords = [];
        length = 0;
        start = way.nodes[i + 1];
        continue;
      }
      if (coords.length > 0) length += haversineM(coords[coords.length - 1]!, point);
      coords.push(point);
      const last = i === way.nodes.length - 1;
      if (coords.length > 1 && (last || (uses.get(id) ?? 0) > 1) && start !== undefined) {
        if (length > 0) {
          const seconds = length / (kmh / 3.6);
          edges.push({
            source: start,
            target: id,
            cost: dir === -1 ? -1 : seconds,
            reverseCost: dir === 1 ? -1 : seconds,
            lengthM: length,
            highway: way.tags.highway!,
            wayId: way.id,
            coords,
          });
        }
        coords = [point];
        length = 0;
        start = id;
      }
    }
  }
  return edges;
}
