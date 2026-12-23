import { z } from 'zod';
import { password, phone } from '../auth/auth.schemas.js';

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .optional()
  .or(z.literal('').transform(() => undefined));

/** [longitude, latitude] in WGS 84, as in GeoJSON. */
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z
  .array(position)
  .min(4, 'needs at least 4 points')
  .max(500)
  .refine(
    (r) => r[0]![0] === r[r.length - 1]![0] && r[0]![1] === r[r.length - 1]![1],
    'must be closed (last point equals the first)',
  );

/** Optional delivery area drawn on a map: a GeoJSON Polygon. */
const serviceArea = z.strictObject({
  type: z.literal('Polygon'),
  coordinates: z.array(ring).min(1).max(10),
});

/**
 * FR-AUTH-04: public company application. Unknown fields (status, approvedBy, ...) are rejected,
 * so an applicant cannot approve their own company.
 */
export const registerCompanySchema = z.strictObject({
  company: z.strictObject({
    name: z.string().trim().min(2).max(120),
    contactPhone: phone.optional(),
    contactEmail: optionalEmail,
    serviceArea: serviceArea.optional(),
  }),
  admin: z.strictObject({
    fullName: z.string().trim().min(1, 'is required').max(120),
    phone,
    password,
    email: optionalEmail,
    preferredLanguage: z.enum(['so', 'en']).optional(),
  }),
});

export type RegisterCompanyInput = z.infer<typeof registerCompanySchema>;
