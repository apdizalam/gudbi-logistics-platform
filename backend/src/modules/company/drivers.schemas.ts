import { z } from 'zod';
import { phone } from '../auth/auth.schemas.js';

export const createDriverSchema = z.strictObject({
  fullName: z.string().trim().min(1, 'is required').max(120),
  phone,
  vehicleType: z.string().trim().min(2).max(40),
  plateNumber: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  preferredLanguage: z.enum(['so', 'en']).optional(),
});

export type CreateDriverInput = z.infer<typeof createDriverSchema>;

/** The :id of a driver route. Anything else is a 404, never a database error. */
export const driverIdSchema = z.uuid();

/**
 * FR-CMP-04: what a Company Admin may change on a driver. The phone is the login and is not
 * changed here; the company never is. `status` deactivates or reactivates the driver.
 */
export const updateDriverSchema = z
  .strictObject({
    fullName: z.string().trim().min(1, 'is required').max(120),
    vehicleType: z.string().trim().min(2).max(40),
    // Empty or null clears it.
    plateNumber: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .nullable()
      .or(z.literal('').transform(() => null)),
    status: z.enum(['ACTIVE', 'DISABLED']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' });

export type UpdateDriverInput = z.infer<typeof updateDriverSchema>;
