import { z } from 'zod';
import { phone } from '../auth/auth.schemas.js';

/** Money as the database stores it: numeric(10, 2), never negative. Sent as a string. */
const money = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, 'must be an amount like 2.50'));

/**
 * FR-CMP-08: what a Company Admin may change about their company. Not the status, slug or
 * service area (approval and the area are the platform's), and not the webhook (integration
 * settings, FR-CMP-09).
 */
export const updateSettingsSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120),
    contactPhone: phone.nullable().or(z.literal('').transform(() => null)),
    contactEmail: z
      .email()
      .max(254)
      .nullable()
      .or(z.literal('').transform(() => null)),
    baseFee: money,
    perKmFee: money,
    currency: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/, 'must be a 3-letter currency code')),
    maxConcurrentPerDriver: z.number().int().min(1).max(20),
    assignmentTimeoutMin: z.number().int().min(1).max(120),
    openPoolEnabled: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' });

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export const staffRole = z.enum(['COMPANY_ADMIN', 'COMPANY_STAFF']);

/** FR-CMP-08 / FR-CMP-10: a staff account (dispatcher) or another Company Admin. */
export const createStaffSchema = z.strictObject({
  fullName: z.string().trim().min(1, 'is required').max(120),
  phone,
  role: staffRole.default('COMPANY_STAFF'),
  preferredLanguage: z.enum(['so', 'en']).optional(),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = z
  .strictObject({ role: staffRole, status: z.enum(['ACTIVE', 'DISABLED']) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' });

export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

export const memberIdSchema = z.uuid();
