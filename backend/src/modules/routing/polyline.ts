// Measuring a position against a road route: how far off it is, and how much road is left.
import type { LatLng } from './routing.service.js';

const R = 6_371_008.8;
const RAD = Math.PI / 180;

/** Metres east/north of an origin (equirectangular; exact enough within a city). */
function local(p: LatLng, origin: LatLng): [number, number] {
  return [
    (p.lng - origin.lng) * RAD * R * Math.cos(origin.lat * RAD),
    (p.lat - origin.lat) * RAD * R,
  ];
}

export function distanceM(a: LatLng, b: LatLng): number {
  const [x, y] = local(b, a);
  return Math.hypot(x, y);
}

export interface Projection {
  /** Distance from the position to the nearest point of the route. */
  offRouteM: number;
  /** Road distance from that nearest point to the end of the route. */
  remainingM: number;
  /** Length of the whole route, measured the same way. */
  totalM: number;
}

export function project(path: LatLng[], p: LatLng): Projection | null {
  if (path.length === 0) return null;
  if (path.length === 1) return { offRouteM: distanceM(path[0]!, p), remainingM: 0, totalM: 0 };
  const lengths: number[] = [];
  for (let i = 0; i < path.length - 1; i++) lengths.push(distanceM(path[i]!, path[i + 1]!));
  const total = lengths.reduce((s, l) => s + l, 0);
  let best = { off: Infinity, along: 0 };
  let before = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const [bx, by] = local(path[i + 1]!, a);
    const [px, py] = local(p, a);
    const len2 = bx * bx + by * by;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
    const off = Math.hypot(px - t * bx, py - t * by);
    if (off < best.off) best = { off, along: before + t * lengths[i]! };
    before += lengths[i]!;
  }
  return { offRouteM: best.off, remainingM: Math.max(0, total - best.along), totalM: total };
}
