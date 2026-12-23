import { z } from 'zod';

export const companyStatus = z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED']);

/** FR-ADM-02: filter by status and search name, slug, phone or the admin's name. */
export const listCompaniesSchema = z.strictObject({
  status: companyStatus.optional(),
  q: z.string().trim().max(100).optional(),
});

export const companyIdSchema = z.uuid();

/** FR-ADM-03/04: rejecting and suspending need a reason the company is shown. */
export const reasonSchema = z.strictObject({
  reason: z.string().trim().min(3, 'is required').max(500),
});

/** Approving and reactivating take no input. */
export const emptySchema = z.strictObject({});

/** FR-ADM-05: search people; filter by role (platform or company) and account status. */
export const listUsersSchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['CUSTOMER', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'COMPANY_STAFF', 'DRIVER']).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});

export const userIdSchema = z.uuid();

export const updateUserSchema = z.strictObject({ status: z.enum(['ACTIVE', 'DISABLED']) });

const cursor = z
  .string()
  .max(200)
  .transform((raw, ctx) => {
    try {
      const v = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;
      const parsed = z
        .strictObject({ at: z.iso.datetime({ offset: true }), id: z.uuid() })
        .parse(v);
      return parsed;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'is not a valid cursor' });
      return z.NEVER;
    }
  });

/** FR-ADM-08: filter by action (or a group like "company"), actor, company and dates. */
export const auditLogsSchema = z
  .strictObject({
    action: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/, 'is not an action name')
      .optional(),
    actor: z.string().trim().max(100).optional(),
    companyId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    cursor: cursor.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to' });
