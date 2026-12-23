// Replaceable road routing (task 135): the OSRM adapter follows the same contract as pgRouting
// (real road geometry, coverage limit, null instead of a guess), and the provider is chosen by
// configuration only.
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createOsrmRoutingService } from '../src/modules/routing/osrm.js';
import { createRoutingProvider, disabledRouting } from '../src/modules/routing/provider.js';

const from = { lat: 9.94, lng: 43.18 };
const to = { lat: 9.945, lng: 43.185 };

function osrm(body: unknown, status = 200) {
  const fetch = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status }),
  );
  return { fetch, service: createOsrmRoutingService({ baseUrl: 'http://osrm.local/', fetch }) };
}

describe('OSRM provider', () => {
  it('returns the road route, distance and time OSRM computed', async () => {
    const { fetch, service } = osrm({
      code: 'Ok',
      routes: [
        {
          distance: 812.4,
          duration: 101.2,
          geometry: {
            type: 'LineString',
            coordinates: [
              [43.18, 9.94],
              [43.183, 9.942],
              [43.185, 9.945],
            ],
          },
        },
      ],
      waypoints: [{ distance: 3 }, { distance: 12 }],
    });
    const r = await service.route(from, to);
    expect(r).toEqual({
      distanceM: 812.4,
      durationS: 101.2,
      path: [
        { lat: 9.94, lng: 43.18 },
        { lat: 9.942, lng: 43.183 },
        { lat: 9.945, lng: 43.185 },
      ],
    });
    expect(String(fetch.mock.calls[0]![0])).toBe(
      'http://osrm.local/route/v1/driving/43.180000,9.940000;43.185000,9.945000?overview=full&geometries=geojson&steps=false',
    );
  });

  it('gives no route when an end is far from any road, or OSRM finds none', async () => {
    const far = osrm({
      code: 'Ok',
      routes: [{ distance: 1, duration: 1, geometry: { type: 'LineString', coordinates: [] } }],
      waypoints: [{ distance: 3 }, { distance: 2_500 }],
    });
    expect(await far.service.route(from, to)).toBeNull();
    expect(await osrm({ code: 'NoRoute' }, 400).service.route(from, to)).toBeNull();
  });

  it('reports itself unreachable instead of guessing', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const service = createOsrmRoutingService({ baseUrl: 'http://osrm.local', fetch });
    expect(await service.route(from, to)).toBeNull();
    expect(await service.status()).toEqual({ ready: false, reason: 'PROVIDER_UNREACHABLE' });
  });

  it('is ready when the server answers', async () => {
    expect(await osrm({ code: 'NoSegment' }, 400).service.status()).toEqual({ ready: true });
  });
});

describe('choosing the provider', () => {
  it('switches off honestly', async () => {
    const r = createRoutingProvider('none', {});
    expect(r).toBe(disabledRouting);
    expect(await r.status()).toEqual({ ready: false, reason: 'DISABLED' });
    expect(await r.route(from, to)).toBeNull();
  });

  it('needs a server address for OSRM', () => {
    expect(() => createRoutingProvider('osrm', {})).toThrow(/ROUTING_OSRM_URL/);
  });

  it('is configured by environment, refusing the public OSRM demo server', () => {
    expect(loadConfig({}).ROUTING_PROVIDER).toBe('pgrouting');
    expect(loadConfig({}).GEOCODER).toBe('none');
    expect(() => loadConfig({ ROUTING_PROVIDER: 'osrm' })).toThrow(/ROUTING_OSRM_URL/);
    expect(() =>
      loadConfig({
        ROUTING_PROVIDER: 'osrm',
        ROUTING_OSRM_URL: 'https://router.project-osrm.org',
      }),
    ).toThrow(/own OSRM server/);
    expect(
      loadConfig({ ROUTING_PROVIDER: 'osrm', ROUTING_OSRM_URL: 'http://localhost:5000' })
        .ROUTING_OSRM_URL,
    ).toBe('http://localhost:5000');
  });

  it('needs an identifying User-Agent for Nominatim', () => {
    expect(() => loadConfig({ GEOCODER: 'nominatim' })).toThrow(/GEOCODER_USER_AGENT/);
    expect(
      loadConfig({ GEOCODER: 'nominatim', GEOCODER_USER_AGENT: 'GUDBI/0.1 (test)' }).GEOCODER,
    ).toBe('nominatim');
  });
});
