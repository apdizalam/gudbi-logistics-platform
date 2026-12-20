import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../utils/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import { MAX_QUERY_LENGTH } from './geocoder.js';
import type { GeocodingService } from './geocoding.service.js';

const lang = z.enum(['so', 'en']).default('so');

export const searchSchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(2)
    .max(MAX_QUERY_LENGTH * 2),
  lang,
  limit: z.number().int().min(1).max(10).default(5),
});

export const reverseSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  lang,
});

/**
 * Address search for signed-in users (task 135). POST, so typed addresses and pin positions stay
 * out of URLs and request logs. `perUser` limits each account (the provider allows 1 request/s
 * for the whole service).
 */
export function createGeocodingRouter(
  auth: AuthService,
  geocoding: GeocodingService,
  perUser: RequestHandler,
): Router {
  const router = Router();
  router.post('/search', requireAuth(auth), perUser, async (req, res) => {
    const input = validate(searchSchema, req.body);
    res.json(await geocoding.search(input.q, { lang: input.lang, limit: input.limit }));
  });
  router.post('/reverse', requireAuth(auth), perUser, async (req, res) => {
    const input = validate(reverseSchema, req.body);
    res.json(await geocoding.reverse({ lat: input.lat, lng: input.lng }, { lang: input.lang }));
  });
  return router;
}
