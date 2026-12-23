// Road routing without a database: building the graph from OpenStreetMap data, measuring a
// position against a route, and the delivery estimate rules (FR-CUS-04): only real positions,
// no estimate from stale data, recomputing on a detour, and the active leg.
import { describe, expect, it } from 'vitest';
import {
  createDeliveryRouteService,
  OFF_ROUTE_M,
  RECOMPUTE_EVERY_MS,
  STALE_AFTER_MS,
} from '../src/modules/routing/delivery-route.js';
import { project } from '../src/modules/routing/polyline.js';
import {
  buildRoadGraph,
  speedKmh,
  type OverpassResponse,
} from '../src/modules/routing/road-graph.js';
import type { LatLng, RoadRoute, RoutingService } from '../src/modules/routing/routing.service.js';
import type { DeliveryLocation } from '../src/modules/tracking/tracking.service.js';

describe('road graph from OpenStreetMap', () => {
  const node = (id: number, lat: number, lon: number) => ({ type: 'node' as const, id, lat, lon });
  // A main road 1-2-3 crossed at 2 by a side street 4-2-5, plus a one-way street 3-6.
  const data: OverpassResponse = {
    elements: [
      node(1, 9.94, 43.18),
      node(2, 9.94, 43.181),
      node(3, 9.94, 43.182),
      node(4, 9.939, 43.181),
      node(5, 9.941, 43.181),
      node(6, 9.941, 43.182),
      { type: 'way', id: 10, nodes: [1, 2, 3], tags: { highway: 'tertiary' } },
      { type: 'way', id: 11, nodes: [4, 2, 5], tags: { highway: 'residential' } },
      { type: 'way', id: 12, nodes: [3, 6], tags: { highway: 'residential', oneway: 'yes' } },
      { type: 'way', id: 13, nodes: [5, 6], tags: { highway: 'footway' } },
      { type: 'way', id: 14, nodes: [1, 4], tags: { highway: 'residential', access: 'private' } },
    ],
  };

  it('splits roads at junctions so a route can turn there', () => {
    const edges = buildRoadGraph(data).filter((e) => e.highway !== 'footway');
    const pairs = edges.map((e) => `${e.source}-${e.target}`).sort();
    expect(pairs).toEqual(['1-2', '2-3', '2-5', '3-6', '4-2']);
    const first = edges.find((e) => e.source === 1)!;
    expect(first.lengthM).toBeGreaterThan(105);
    expect(first.lengthM).toBeLessThan(115);
    expect(first.coords).toEqual([
      [43.18, 9.94],
      [43.181, 9.94],
    ]);
  });

  it('marks the forbidden direction of a one-way street and leaves out private roads', () => {
    const edges = buildRoadGraph(data);
    const oneWay = edges.find((e) => e.wayId === 12)!;
    expect(oneWay.cost).toBeGreaterThan(0);
    expect(oneWay.reverseCost).toBe(-1);
    expect(edges.some((e) => e.wayId === 14)).toBe(false);
  });

  it('costs each road by its class, capped by a posted limit', () => {
    expect(speedKmh({ highway: 'residential' })).toBe(25);
    expect(speedKmh({ highway: 'primary_link' })).toBe(50);
    expect(speedKmh({ highway: 'residential', maxspeed: '15' })).toBe(15);
    const edge = buildRoadGraph(data).find((e) => e.wayId === 10)!;
    expect(edge.cost).toBeCloseTo(edge.lengthM / (35 / 3.6), 5);
  });
});

describe('measuring a position against a route', () => {
  const path: LatLng[] = [
    { lat: 9.94, lng: 43.18 },
    { lat: 9.94, lng: 43.182 },
    { lat: 9.942, lng: 43.182 },
  ];

  it('gives the road distance left from the nearest point, not a straight line', () => {
    const p = project(path, { lat: 9.94, lng: 43.181 })!;
    expect(p.offRouteM).toBeLessThan(1);
    // Half of the first leg (~110 m) plus the whole second leg (~221 m).
    expect(p.remainingM).toBeGreaterThan(320);
    expect(p.remainingM).toBeLessThan(345);
    expect(p.totalM).toBeGreaterThan(430);
  });

  it('reports how far a position is from the route', () => {
    const p = project(path, { lat: 9.9405, lng: 43.181 })!;
    expect(p.offRouteM).toBeGreaterThan(50);
    expect(p.offRouteM).toBeLessThan(60);
  });
});

describe('delivery route and estimate', () => {
  const pickup = { lat: 9.94, lng: 43.18 };
  const dropoff = { lat: 9.95, lng: 43.19 };
  const start = Date.parse('2026-12-19T10:00:00Z');

  /** A router that returns a straight two-point road and records each request. */
  function fakeRouting(ready = true) {
    const calls: Array<{ from: LatLng; to: LatLng }> = [];
    let answer: ((from: LatLng, to: LatLng) => RoadRoute | null) | null = null;
    const routing: RoutingService = {
      status: async () => (ready ? { ready: true } : { ready: false, reason: 'NO_PGROUTING' }),
      route: async (from, to) => {
        calls.push({ from, to });
        if (answer) return answer(from, to);
        const lengthM = project([from, to], to)!.totalM;
        return { distanceM: lengthM, durationS: lengthM / 7, path: [from, to] };
      },
    };
    return { routing, calls, answerWith: (f: typeof answer) => (answer = f) };
  }

  const at = (
    ms: number,
    p: LatLng = { lat: 9.945, lng: 43.185 },
    status = 'IN_TRANSIT',
  ): DeliveryLocation => ({
    deliveryId: 'd1',
    status,
    location: { ...p, heading: 90, recordedAt: new Date(ms).toISOString() },
  });
  const delivery = (status = 'IN_TRANSIT') => ({ id: 'd1', status, pickup, dropoff });

  it('gives no estimate before acceptance or after delivery (PRV-02)', async () => {
    const { routing, calls } = fakeRouting();
    const s = createDeliveryRouteService(routing, { clock: () => start });
    for (const status of ['ASSIGNED', 'DELIVERED', 'CANCELLED']) {
      const r = await s.forDelivery(delivery(status), { deliveryId: 'd1', status, location: null });
      expect(r).toMatchObject({ available: false, reason: 'NOT_ACTIVE' });
    }
    expect(calls).toHaveLength(0);
  });

  it('says so when there is no position yet, or only an old one, instead of guessing', async () => {
    const { routing, calls } = fakeRouting();
    let now = start;
    const s = createDeliveryRouteService(routing, { clock: () => now });
    expect(
      await s.forDelivery(delivery(), { deliveryId: 'd1', status: 'IN_TRANSIT', location: null }),
    ).toMatchObject({ available: false, reason: 'NO_POSITION', leg: 'DROPOFF' });
    now = start + STALE_AFTER_MS + 1_000;
    const stale = await s.forDelivery(delivery(), at(start));
    expect(stale).toMatchObject({ available: false, reason: 'STALE_POSITION' });
    expect(stale.available === false && stale.position?.recordedAt).toBe(
      new Date(start).toISOString(),
    );
    expect(calls).toHaveLength(0);
  });

  it('says routing is unavailable rather than inventing an estimate', async () => {
    const { routing } = fakeRouting(false);
    const s = createDeliveryRouteService(routing, { clock: () => start });
    expect(await s.forDelivery(delivery(), at(start))).toMatchObject({
      available: false,
      reason: 'ROUTING_UNAVAILABLE',
    });
  });

  it('estimates to the pickup before collection, and to the recipient after it', async () => {
    const { routing, calls } = fakeRouting();
    const s = createDeliveryRouteService(routing, { clock: () => start });
    const toPickup = await s.forDelivery(delivery('ACCEPTED'), at(start, undefined, 'ACCEPTED'));
    expect(toPickup).toMatchObject({ available: true, leg: 'PICKUP' });
    expect(calls[0]!.to).toEqual(pickup);
    const toRecipient = await s.forDelivery(
      delivery('PICKED_UP'),
      at(start + 1, undefined, 'PICKED_UP'),
    );
    expect(toRecipient).toMatchObject({ available: true, leg: 'DROPOFF' });
    expect(calls.some((c) => c.to === dropoff && c.from.lat === 9.945)).toBe(true);
    if (toRecipient.available) {
      expect(toRecipient.distanceM).toBeGreaterThan(0);
      expect(toRecipient.durationS).toBeCloseTo(toRecipient.distanceM / 7, -1);
      expect(Date.parse(toRecipient.etaAt)).toBeGreaterThan(start);
      // Progress on the drop-off leg is measured against the pickup → drop-off road.
      expect(toRecipient.progress).toBeGreaterThan(0.3);
      expect(toRecipient.progress).toBeLessThan(0.7);
      expect(toRecipient.path[0]).toEqual({ lat: 9.945, lng: 43.185 });
    }
  });

  it('follows the driver along the route without asking the router on every position', async () => {
    const { routing, calls } = fakeRouting();
    let now = start;
    const s = createDeliveryRouteService(routing, { clock: () => now });
    const first = await s.forDelivery(delivery(), at(now, { lat: 9.941, lng: 43.181 }));
    const before = calls.length;
    now += 5_000;
    const next = await s.forDelivery(delivery(), at(now, { lat: 9.943, lng: 43.183 }));
    expect(calls.length).toBe(before); // still on the route and not yet due: no new request
    expect(first.available && next.available).toBe(true);
    if (first.available && next.available) {
      expect(next.distanceM).toBeLessThan(first.distanceM);
      expect(next.rerouted).toBe(false);
    }
    now += RECOMPUTE_EVERY_MS;
    await s.forDelivery(delivery(), at(now, { lat: 9.944, lng: 43.184 }));
    expect(calls.length).toBe(before + 1); // due again: refreshed
  });

  it('recomputes at once when the driver leaves the route (rerouting)', async () => {
    const { routing, calls } = fakeRouting();
    let now = start;
    const s = createDeliveryRouteService(routing, { clock: () => now });
    await s.forDelivery(delivery(), at(now, { lat: 9.941, lng: 43.181 }));
    const before = calls.length;
    now += 5_000;
    // About 300 m east of the straight road: well over the off-route limit.
    const detour = await s.forDelivery(delivery(), at(now, { lat: 9.941, lng: 43.184 }));
    expect(OFF_ROUTE_M).toBeLessThan(300);
    expect(calls.length).toBe(before + 1);
    expect(detour).toMatchObject({ available: true, rerouted: true });
  });

  it('reports a position off the road network as having no route', async () => {
    const { routing, answerWith } = fakeRouting();
    answerWith(() => null);
    const s = createDeliveryRouteService(routing, { clock: () => start });
    expect(await s.forDelivery(delivery(), at(start))).toMatchObject({
      available: false,
      reason: 'NO_ROUTE',
    });
  });
});
