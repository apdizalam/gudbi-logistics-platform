// Nominatim (OpenStreetMap) geocoder, called only by the backend (task 135). Follows the public
// usage policy: an identifying User-Agent, at most one request a second, results cached by the
// caller, and attribution shown. Only sanitized place text and a pin position are sent.
import type { LatLng } from '../routing/routing.service.js';
import {
  GeocoderUnavailable,
  type Geocoder,
  type Lang,
  type Place,
  type PlaceAddress,
} from './geocoder.js';

type Fetch = typeof fetch;

/** Borama and its surroundings: results here rank first (west, north, east, south). */
export const BORAMA_VIEWBOX = '43.12,9.99,43.25,9.88';
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';

interface NominatimPlace {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  class?: string;
  type: string;
  address?: Record<string, string>;
}

function toPlace(r: NominatimPlace): Place {
  const a = r.address ?? {};
  const address: PlaceAddress = {
    city: a.city ?? a.town ?? a.village,
    district: a.city_district ?? a.county ?? a.state_district,
    neighbourhood: a.neighbourhood ?? a.suburb ?? a.quarter,
    road: a.road,
  };
  for (const k of Object.keys(address) as Array<keyof PlaceAddress>)
    if (!address[k]) delete address[k];
  return {
    name: r.name || r.display_name.split(',')[0]!.trim(),
    displayName: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    category: r.category ?? r.class ?? 'place',
    type: r.type,
    address,
  };
}

export function createNominatimGeocoder(options: {
  userAgent: string;
  baseUrl?: string;
  fetch?: Fetch;
  timeoutMs?: number;
  /** Gap between two requests (policy: at least 1 s). */
  minIntervalMs?: number;
  /** Requests allowed to wait for their turn; more are refused at once (fall back to a pin). */
  maxQueue?: number;
  clock?: () => number;
  sleep?: (ms: number) => Promise<void>;
}): Geocoder {
  const base = (options.baseUrl ?? NOMINATIM_URL).replace(/\/+$/, '');
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4_000;
  const minInterval = options.minIntervalMs ?? 1_100;
  const maxQueue = options.maxQueue ?? 5;
  const clock = options.clock ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  // One request at a time, spaced by minInterval, for the whole process.
  let chain: Promise<void> = Promise.resolve();
  let lastStart = -Infinity;
  let waiting = 0;

  function throttled<T>(task: () => Promise<T>): Promise<T> {
    if (waiting >= maxQueue)
      return Promise.reject(new GeocoderUnavailable('Address search is busy'));
    waiting++;
    const run = chain.then(async () => {
      const wait = lastStart + minInterval - clock();
      if (wait > 0) await sleep(wait);
      lastStart = clock();
      waiting--;
      return task();
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${base}${path}?${new URLSearchParams(params).toString()}`;
    let res: Response;
    try {
      res = await doFetch(url, {
        headers: { 'user-agent': options.userAgent, accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new GeocoderUnavailable();
    }
    if (!res.ok) throw new GeocoderUnavailable(`Address search answered ${res.status}`);
    try {
      return (await res.json()) as T;
    } catch {
      throw new GeocoderUnavailable('Address search sent an unreadable answer');
    }
  }

  const languages = (lang: Lang) => (lang === 'so' ? 'so,en' : 'en,so');

  return {
    name: 'nominatim',
    attribution: '© OpenStreetMap contributors (ODbL) · Nominatim',
    search: (query, { lang, limit }) =>
      throttled(async () => {
        const rows = await get<NominatimPlace[]>('/search', {
          q: query,
          format: 'jsonv2',
          addressdetails: '1',
          limit: String(limit),
          countrycodes: 'so',
          viewbox: BORAMA_VIEWBOX,
          bounded: '0',
          'accept-language': languages(lang),
        });
        return Array.isArray(rows) ? rows.map(toPlace) : [];
      }),
    reverse: (p: LatLng, { lang }) =>
      throttled(async () => {
        const row = await get<NominatimPlace & { error?: string }>('/reverse', {
          lat: p.lat.toFixed(6),
          lon: p.lng.toFixed(6),
          format: 'jsonv2',
          addressdetails: '1',
          zoom: '18',
          'accept-language': languages(lang),
        });
        return row && !row.error && row.lat ? toPlace(row) : null;
      }),
  };
}
