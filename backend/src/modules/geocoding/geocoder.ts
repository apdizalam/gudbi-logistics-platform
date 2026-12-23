// Address and landmark search (task 135). A geocoder turns place text into candidate map
// positions; it never decides where a delivery goes. The user always confirms a pin on the map.
import type { LatLng } from '../routing/routing.service.js';

export type Lang = 'so' | 'en';

export interface PlaceAddress {
  city?: string;
  district?: string;
  neighbourhood?: string;
  road?: string;
}

/** A candidate position for a typed place. Never saved without the user confirming a pin. */
export interface Place {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  /** OpenStreetMap category and type, e.g. amenity / hospital. */
  category: string;
  type: string;
  address: PlaceAddress;
}

/** The provider cannot answer now (down, slow, rate limited or busy): fall back to a map pin. */
export class GeocoderUnavailable extends Error {
  constructor(message = 'The address search service is not available') {
    super(message);
    this.name = 'GeocoderUnavailable';
  }
}

/** One geocoding backend (Nominatim today). Swapped by configuration (GEOCODER). */
export interface Geocoder {
  readonly name: string;
  readonly attribution: string;
  search(query: string, options: { lang: Lang; limit: number }): Promise<Place[]>;
  reverse(point: LatLng, options: { lang: Lang }): Promise<Place | null>;
}

export const MAX_QUERY_LENGTH = 120;

/**
 * Keeps only place text for an outside service (SEC, 17 Security Requirements): drops e-mail
 * addresses and anything that looks like a phone number (6+ digits, with spaces, dashes or a +),
 * then trims. Returns null when nothing searchable is left.
 */
export function sanitizeQuery(raw: string): string | null {
  const cleaned = raw
    .normalize('NFC')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, ' ')
    .replace(/\+?\d[\d\s\-().]{4,}\d/g, (m) => (m.replace(/\D/g, '').length >= 6 ? ' ' : m))
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .trim();
  return /\p{L}/u.test(cleaned) ? cleaned : null;
}
