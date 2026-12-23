import { z } from 'zod';
import { phone } from '../auth/auth.schemas.js';
import { STATUSES } from './lifecycle.js';

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
export const pointSchema = z.strictObject({ lat, lng });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/**
 * One end of a delivery (FR-CUS-01): a map point, plus what the driver reads. `text` may be
 * left out by the app when there is a landmark; the backend then uses the landmark.
 */
const placeSchema = z
  .strictObject({
    lat,
    lng,
    text: optionalText(200),
    landmark: optionalText(300),
  })
  .refine((p) => (p.text ?? p.landmark ?? '').length >= 2, {
    message: 'Describe the place (at least 2 characters) or give a landmark',
    path: ['text'],
  });

const common = {
  pickup: placeSchema,
  dropoff: placeSchema,
  recipientName: z.string().trim().min(2).max(120),
  recipientPhone: phone,
  parcelDescription: z.string().trim().min(2).max(300),
  sizeCategory: z.enum(['SMALL', 'MEDIUM', 'LARGE']),
  notes: optionalText(500),
};

/**
 * FR-CUS-01: a customer's request. The company is their choice among ACTIVE companies (BR-03);
 * the fee is never sent (BR-08) and the strict object refuses it.
 */
export const customerCreateSchema = z.strictObject({ companyId: z.uuid(), ...common });

/** FR-CMP-03: a delivery a company enters for someone without the app. */
export const companyCreateSchema = z.strictObject({
  customer: z.strictObject({ fullName: z.string().trim().min(2).max(120), phone }),
  ...common,
});

/** POST /deliveries/quote. A company's own staff leave out companyId (it is theirs). */
export const quoteSchema = z.strictObject({
  companyId: z.uuid().optional(),
  pickup: pointSchema,
  dropoff: pointSchema,
});

export const idempotencyKeySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]{8,100}$/, 'must be 8 to 100 letters, digits or . _ : -');

export const deliveryIdSchema = z.uuid();

export const cancelSchema = z.strictObject({ reason: optionalText(300) });

/** Lists: newest first, a page at a time with an opaque cursor. */
// Unknown query keys (e.g. a companyId) are ignored: the tenant comes from the membership.
export const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
  /** Driver lists: what is on now, or what is done. */
  scope: z.enum(['active', 'history']).optional(),
});

export const assignSchema = z.strictObject({ driverId: z.uuid() });

/** FR-DRV-06: the driver's next step. A failure needs its reason (BR-01). */
export const driverStatusSchema = z
  .strictObject({
    status: z.enum(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED']),
    reason: optionalText(300),
    /** FR-DRV-08: who received it. */
    receivedBy: optionalText(120),
    location: pointSchema.optional(),
  })
  .refine((s) => s.status !== 'FAILED' || (s.reason?.length ?? 0) >= 3, {
    message: 'Say why the delivery failed (at least 3 characters)',
    path: ['reason'],
  });

export const savePlaceSchema = z.strictObject({
  label: z.string().trim().min(1).max(40),
  lat,
  lng,
  addressText: optionalText(200),
  landmark: optionalText(300),
});

export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;
export type CompanyCreateInput = z.infer<typeof companyCreateSchema>;
export type ListInput = z.infer<typeof listSchema>;
export type DriverStatusInput = z.infer<typeof driverStatusSchema>;
export type SavePlaceInput = z.infer<typeof savePlaceSchema>;
