import { z } from 'zod';

/** `driver:location` / POST /driver/location (doc 12, "Realtime events"). */
export const locationSchema = z.strictObject({
  deliveryId: z.uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(10_000).optional().nullable(),
  speed: z.number().min(0).max(200).optional().nullable(),
  heading: z.number().min(0).lt(360).optional().nullable(),
  /** When the phone took the fix; defaults to now. */
  recordedAt: z.iso.datetime({ offset: true }).optional(),
});

export type LocationInput = z.infer<typeof locationSchema>;
