// Address search with a PostgreSQL cache (task 135). Cache first, provider second; when the
// provider cannot answer, the caller gets GEOCODING_UNAVAILABLE and the app asks for a map pin.
import type pg from 'pg';
import { AppError } from '../../utils/appError.js';
import type { LatLng } from '../routing/routing.service.js';
import {
  GeocoderUnavailable,
  sanitizeQuery,
  type Geocoder,
  type Lang,
  type Place,
} from './geocoder.js';

export interface GeocodeCache {
  get(key: string): Promise<Place[] | null>;
  set(key: string, places: Place[], ttlMs: number): Promise<void>;
}

export interface SearchResult {
  results: Place[];
  /** True when answered from the cache without calling the provider. */
  cached: boolean;
  attribution: string;
}

export interface GeocodingService {
  search(query: string, options: { lang: Lang; limit: number }): Promise<SearchResult>;
  reverse(point: LatLng, options: { lang: Lang }): Promise<SearchResult>;
}

const DAY = 24 * 60 * 60 * 1000;
/** Map data changes slowly; an empty answer is retried sooner in case the map was improved. */
export const FOUND_TTL_MS = 30 * DAY;
export const EMPTY_TTL_MS = 1 * DAY;
const ATTRIBUTION = '© OpenStreetMap contributors (ODbL)';

export const unavailable = () =>
  new AppError(
    503,
    'GEOCODING_UNAVAILABLE',
    'Address search is not available right now. Please place the pin on the map.',
    { fallback: 'MANUAL_PIN' },
  );

/** Cache keys hold only sanitized place text or a rounded position (about 11 m). */
export const searchKey = (q: string, lang: Lang, limit: number) =>
  `s|${lang}|${limit}|${q.toLocaleLowerCase('en')}`;
export const reverseKey = (p: LatLng, lang: Lang) =>
  `r|${lang}|${p.lat.toFixed(4)}|${p.lng.toFixed(4)}`;

export function createGeocodingService(deps: {
  geocoder: Geocoder | null;
  cache: GeocodeCache;
}): GeocodingService {
  const { geocoder, cache } = deps;
  const attribution = geocoder?.attribution ?? ATTRIBUTION;

  async function lookup(
    key: string,
    ask: (g: Geocoder) => Promise<Place[]>,
  ): Promise<SearchResult> {
    const hit = await cache.get(key);
    if (hit) return { results: hit, cached: true, attribution };
    if (!geocoder) throw unavailable();
    let results: Place[];
    try {
      results = await ask(geocoder);
    } catch (err) {
      if (err instanceof GeocoderUnavailable) throw unavailable();
      throw err;
    }
    await cache.set(key, results, results.length > 0 ? FOUND_TTL_MS : EMPTY_TTL_MS);
    return { results, cached: false, attribution };
  }

  return {
    search(query, { lang, limit }) {
      const q = sanitizeQuery(query);
      if (!q)
        throw new AppError(400, 'VALIDATION_ERROR', 'Type a place name, landmark or area', [
          { field: 'q', message: 'must contain a place name' },
        ]);
      return lookup(searchKey(q, lang, limit), (g) => g.search(q, { lang, limit }));
    },
    reverse(point, { lang }) {
      return lookup(reverseKey(point, lang), async (g) => {
        const p = await g.reverse(point, { lang });
        return p ? [p] : [];
      });
    },
  };
}

/** The cache in PostgreSQL (geocode_cache). Public map answers only; expired rows are pruned. */
export function createPgGeocodeCache(pool: pg.Pool, clock: () => number = Date.now): GeocodeCache {
  let writes = 0;
  return {
    async get(key) {
      const { rows } = await pool.query<{ results: Place[] }>(
        `SELECT results FROM geocode_cache WHERE key = $1 AND expires_at > $2`,
        [key, new Date(clock())],
      );
      return rows[0]?.results ?? null;
    },
    async set(key, places, ttlMs) {
      const now = clock();
      await pool.query(
        `INSERT INTO geocode_cache (key, results, expires_at) VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET results = EXCLUDED.results,
                                         expires_at = EXCLUDED.expires_at, created_at = now()`,
        [key, JSON.stringify(places), new Date(now + ttlMs)],
      );
      if (++writes % 50 === 0)
        await pool.query(`DELETE FROM geocode_cache WHERE expires_at <= $1`, [new Date(now)]);
    },
  };
}
