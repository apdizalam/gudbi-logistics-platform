import { z } from 'zod';

/** E.164 after removing spaces, dashes and brackets, e.g. "+252 63 400 0000" → "+252634000000". */
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, ''))
  .pipe(
    z.string().regex(/^\+[1-9][0-9]{7,14}$/, 'must be in international format, e.g. +252634000000'),
  );

// Length limits only: passphrases are encouraged; 128 caps hashing cost (SEC-01).
export const password = z
  .string()
  .min(8, 'must be at least 8 characters')
  .max(128, 'must be at most 128 characters');

export const registerSchema = z.strictObject({
  fullName: z.string().trim().min(1, 'is required').max(120),
  phone,
  password,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email())
    .optional()
    .or(z.literal('').transform(() => undefined)),
  preferredLanguage: z.enum(['so', 'en']).optional(),
});

export const loginSchema = z.strictObject({
  phone,
  // No length rule on login: any wrong value just fails like a wrong password.
  password: z.string().min(1, 'is required').max(1024),
});

// Refresh tokens are 43 base64url characters; anything else simply fails as an unknown token.
export const refreshSchema = z.strictObject({
  refreshToken: z.string().min(1, 'is required').max(256),
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, 'is required').max(1024),
  newPassword: password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
