// Address search without a database (task 135): only place text leaves the server, Nominatim's
// usage policy (User-Agent, 1 request a second, Borama first), the cache, and the honest fallback
// to a map pin when the provider cannot answer.
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/utils/appError.js';
import {
  GeocoderUnavailable,
  sanitizeQuery,
  type Place,
} from '../src/modules/geocoding/geocoder.js';
import {
  createGeocodingService,
  EMPTY_TTL_MS,
  FOUND_TTL_MS,
  type GeocodeCache,
} from '../src/modules/geocoding/geocoding.service.js';
import { BORAMA_VIEWBOX, createNominatimGeocoder } from '../src/modules/geocoding/nominatim.js';

const hospital = {
  name: 'Borama Regional Hospital',
  display_name: 'Borama Regional Hospital, Borama, Awdal, Somaliland',
  lat: '9.9370',
  lon: '43.1798',
  category: 'amenity',
  type: 'hospital',
  address: { city: 'Borama', state_district: 'Borama District', road: 'Main road' },
};

function fakeFetch(body: unknown, status = 200) {
  return vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
}

describe('only place text leaves the server', () => {
  it('drops phone numbers and e-mail addresses', () => {
    expect(sanitizeQuery('Amina +252 63 412 3456 near Amoud University')).toBe(
      'Amina near Amoud University',
    );
    expect(sanitizeQuery('house 0634123456, gate blue, a.b@mail.com')).toBe('house , gate blue,');
    expect(sanitizeQuery('063-412-3456')).toBeNull();
  });

  it('keeps short numbers that belong to a place', () => {
    expect(sanitizeQuery('Street 26 June, house 12')).toBe('Street 26 June, house 12');
  });

  it('needs at least one letter and limits the length', () => {
    expect(sanitizeQuery('   ')).toBeNull();
    expect(sanitizeQuery('12345')).toBeNull();
    expect(sanitizeQuery('Suuqa '.repeat(60))!.length).toBeLessThanOrEqual(120);
  });
});

describe('Nominatim adapter', () => {
  it('identifies GUDBI, prefers Borama and maps the answer', async () => {
    const fetch = fakeFetch([hospital]);
    const g = createNominatimGeocoder({ userAgent: 'GUDBI-test/1.0', fetch, minIntervalMs: 0 });
    const [place] = await g.search('Borama Regional Hospital', { lang: 'so', limit: 3 });
    const [url, init] = fetch.mock.calls[0]!;
    const u = new URL(String(url));
    expect(u.pathname).toBe('/search');
    expect(u.searchParams.get('q')).toBe('Borama Regional Hospital');
    expect(u.searchParams.get('countrycodes')).toBe('so');
    expect(u.searchParams.get('viewbox')).toBe(BORAMA_VIEWBOX);
    expect(u.searchParams.get('accept-language')).toBe('so,en');
    expect((init!.headers as Record<string, string>)['user-agent']).toBe('GUDBI-test/1.0');
    expect(place).toEqual({
      name: 'Borama Regional Hospital',
      displayName: hospital.display_name,
      lat: 9.937,
      lng: 43.1798,
      category: 'amenity',
      type: 'hospital',
      address: { city: 'Borama', district: 'Borama District', road: 'Main road' },
    });
  });

  it('sends at most one request a second for the whole service', async () => {
    let now = 0;
    const starts: number[] = [];
    const fetch = vi.fn(async () => {
      starts.push(now);
      return new Response('[]');
    });
    const g = createNominatimGeocoder({
      userAgent: 'GUDBI-test/1.0',
      fetch,
      clock: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    });
    await Promise.all([
      g.search('a place', { lang: 'en', limit: 1 }),
      g.search('b place', { lang: 'en', limit: 1 }),
      g.search('c place', { lang: 'en', limit: 1 }),
    ]);
    expect(starts).toEqual([0, 1100, 2200]);
  });

  it('refuses at once when too many searches are waiting', async () => {
    const g = createNominatimGeocoder({
      userAgent: 'GUDBI-test/1.0',
      fetch: fakeFetch([]),
      maxQueue: 1,
      minIntervalMs: 0,
    });
    const first = g.search('one', { lang: 'en', limit: 1 });
    await expect(g.search('two', { lang: 'en', limit: 1 })).rejects.toBeInstanceOf(
      GeocoderUnavailable,
    );
    await first;
  });

  it('turns rate limits, errors and timeouts into "unavailable"', async () => {
    for (const fetch of [
      fakeFetch({}, 429),
      fakeFetch({}, 503),
      vi.fn(async () => {
        throw new DOMException('timed out', 'TimeoutError');
      }),
    ]) {
      const g = createNominatimGeocoder({ userAgent: 'GUDBI-test/1.0', fetch, minIntervalMs: 0 });
      await expect(g.search('Borama', { lang: 'en', limit: 1 })).rejects.toBeInstanceOf(
        GeocoderUnavailable,
      );
    }
  });

  it('reverse geocodes a pin and reports nothing found honestly', async () => {
    const found = createNominatimGeocoder({
      userAgent: 'GUDBI-test/1.0',
      fetch: fakeFetch(hospital),
      minIntervalMs: 0,
    });
    expect((await found.reverse({ lat: 9.937, lng: 43.1798 }, { lang: 'en' }))!.type).toBe(
      'hospital',
    );
    const none = createNominatimGeocoder({
      userAgent: 'GUDBI-test/1.0',
      fetch: fakeFetch({ error: 'Unable to geocode' }),
      minIntervalMs: 0,
    });
    expect(await none.reverse({ lat: 0, lng: 0 }, { lang: 'en' })).toBeNull();
  });
});

describe('geocoding service', () => {
  const place: Place = {
    name: 'Amoud University',
    displayName: 'Amoud University, Borama',
    lat: 9.9459,
    lng: 43.2257,
    category: 'amenity',
    type: 'university',
    address: { city: 'Borama' },
  };

  function memoryCache() {
    const store = new Map<string, { places: Place[]; ttl: number }>();
    const cache: GeocodeCache = {
      get: async (k) => store.get(k)?.places ?? null,
      set: async (k, places, ttl) => {
        store.set(k, { places, ttl });
      },
    };
    return { cache, store };
  }

  function geocoder(results: Place[] | Error) {
    const search = vi.fn(async (_q: string) => {
      if (results instanceof Error) throw results;
      return results;
    });
    return {
      search,
      geocoder: {
        name: 'fake',
        attribution: '© OpenStreetMap contributors (ODbL) · fake',
        search,
        reverse: vi.fn(async () => (results instanceof Error ? null : (results[0] ?? null))),
      },
    };
  }

  it('asks the provider once, then answers from the cache', async () => {
    const { cache, store } = memoryCache();
    const g = geocoder([place]);
    const svc = createGeocodingService({ geocoder: g.geocoder, cache });
    const first = await svc.search('Amoud University', { lang: 'so', limit: 5 });
    const second = await svc.search('  amoud   UNIVERSITY ', { lang: 'so', limit: 5 });
    expect(first).toMatchObject({ cached: false, results: [place] });
    expect(second).toMatchObject({ cached: true, results: [place] });
    expect(second.attribution).toContain('OpenStreetMap');
    expect(g.search).toHaveBeenCalledTimes(1);
    expect([...store.values()][0]!.ttl).toBe(FOUND_TTL_MS);
  });

  it('caches an empty answer for a shorter time', async () => {
    const { cache, store } = memoryCache();
    const svc = createGeocodingService({ geocoder: geocoder([]).geocoder, cache });
    expect((await svc.search('Suuqa Boorama', { lang: 'so', limit: 5 })).results).toEqual([]);
    expect([...store.values()][0]!.ttl).toBe(EMPTY_TTL_MS);
  });

  it('never sends phone numbers to the provider', async () => {
    const g = geocoder([place]);
    const svc = createGeocodingService({ geocoder: g.geocoder, cache: memoryCache().cache });
    await svc.search('Amina 0634123456 Amoud University', { lang: 'en', limit: 5 });
    expect(g.search.mock.calls[0]![0]).toBe('Amina Amoud University');
  });

  it('falls back to a map pin when the provider is down or switched off', async () => {
    for (const g of [geocoder(new GeocoderUnavailable()).geocoder, null]) {
      const svc = createGeocodingService({ geocoder: g, cache: memoryCache().cache });
      const err = await svc.search('Amoud University', { lang: 'en', limit: 5 }).catch((e) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({
        statusCode: 503,
        code: 'GEOCODING_UNAVAILABLE',
        details: { fallback: 'MANUAL_PIN' },
      });
    }
  });

  it('still answers from the cache when the provider is off', async () => {
    const { cache } = memoryCache();
    await createGeocodingService({ geocoder: geocoder([place]).geocoder, cache }).search(
      'Amoud University',
      { lang: 'en', limit: 5 },
    );
    const off = createGeocodingService({ geocoder: null, cache });
    expect(await off.search('Amoud University', { lang: 'en', limit: 5 })).toMatchObject({
      cached: true,
    });
  });

  it('rejects a query with no place text', async () => {
    const svc = createGeocodingService({
      geocoder: geocoder([]).geocoder,
      cache: memoryCache().cache,
    });
    expect(() => svc.search('0634123456', { lang: 'en', limit: 5 })).toThrow(AppError);
  });

  it('caches reverse lookups by a rounded pin', async () => {
    const { cache, store } = memoryCache();
    const svc = createGeocodingService({ geocoder: geocoder([place]).geocoder, cache });
    await svc.reverse({ lat: 9.945912, lng: 43.225731 }, { lang: 'en' });
    const again = await svc.reverse({ lat: 9.945901, lng: 43.225699 }, { lang: 'en' });
    expect(again.cached).toBe(true);
    expect([...store.keys()]).toEqual(['r|en|9.9459|43.2257']);
  });
});
