import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { AppError } from '../../utils/appError.js';
import { setScope } from '../../db/scope.js';
import { recordAudit } from '../audit/audit.js';
import { hashPassword } from '../auth/password.js';
import type { RegisterCompanyInput } from './onboarding.schemas.js';

/** "Hodan's Express Delivery!" → "hodans-express-delivery". */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return slug || 'company';
}

const validationError = (field: string, message: string) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [{ field, message }]);

export function createOnboardingService(pool: pg.Pool) {
  return {
    /**
     * FR-AUTH-04: creates a PENDING company and its admin account. Nobody can log in for the
     * company until a Super Admin approves it (BR-10).
     */
    async registerCompany(input: RegisterCompanyInput, ctx: { ip?: string } = {}) {
      const area = input.company.serviceArea ? JSON.stringify(input.company.serviceArea) : null;
      if (area) {
        const { rows } = await pool.query<{ valid: boolean }>(
          `SELECT ST_IsValid(ST_GeomFromGeoJSON($1)) AS valid`,
          [area],
        );
        if (!rows[0]!.valid) {
          throw validationError('company.serviceArea', 'must not cross itself');
        }
      }
      const passwordHash = await hashPassword(input.admin.password);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // The new company's id is chosen up front: it is this transaction's tenant (RLS).
        const { rows: idRows } = await client.query<{ id: string }>(
          'SELECT gen_random_uuid() AS id',
        );
        const companyId = idRows[0]!.id;
        await setScope(client, { companyId });

        let adminId: string;
        try {
          const { rows } = await client.query<{ id: string }>(
            `INSERT INTO users (full_name, phone, email, password_hash, platform_role, preferred_language)
             VALUES ($1, $2, $3, $4, 'NONE', $5) RETURNING id`,
            [
              input.admin.fullName,
              input.admin.phone,
              input.admin.email ?? null,
              passwordHash,
              input.admin.preferredLanguage ?? 'so',
            ],
          );
          adminId = rows[0]!.id;
        } catch (err) {
          const e = err as { code?: string; constraint?: string };
          if (e.code === '23505' && e.constraint === 'users_phone_key') {
            throw new AppError(
              409,
              'PHONE_IN_USE',
              'An account with this phone number already exists',
            );
          }
          if (e.code === '23505' && e.constraint === 'users_email_lower_key') {
            throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists');
          }
          throw err;
        }

        // Slugs are unique: on a clash, add a short random suffix and try again.
        const base = slugify(input.company.name);
        let company: { id: string; name: string; slug: string; status: string } | undefined;
        for (let attempt = 0; !company; attempt++) {
          const slug =
            attempt === 0 ? base : `${base.slice(0, 45)}-${randomBytes(3).toString('hex')}`;
          await client.query('SAVEPOINT company_slug');
          try {
            const { rows } = await client.query(
              `INSERT INTO companies (id, name, slug, contact_phone, contact_email, service_area)
               VALUES ($6, $1, $2, $3, $4,
                       CASE WHEN $5::text IS NULL THEN NULL
                            ELSE ST_SetSRID(ST_GeomFromGeoJSON($5), 4326)::geography END)
               RETURNING id, name, slug, status`,
              [
                input.company.name,
                slug,
                input.company.contactPhone ?? null,
                input.company.contactEmail ?? null,
                area,
                companyId,
              ],
            );
            company = rows[0];
          } catch (err) {
            const e = err as { code?: string; constraint?: string };
            if (e.code !== '23505' || e.constraint !== 'companies_slug_key' || attempt >= 5)
              throw err;
            await client.query('ROLLBACK TO SAVEPOINT company_slug');
          }
        }

        await client.query(
          `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'COMPANY_ADMIN')`,
          [company.id, adminId],
        );
        await recordAudit(client, {
          action: 'company.registered',
          actor: { userId: adminId, role: 'COMPANY_ADMIN' },
          companyId: company.id,
          target: { type: 'company', id: company.id },
          ip: ctx.ip ?? null,
        });
        await client.query('COMMIT');
        return {
          company,
          admin: { id: adminId, fullName: input.admin.fullName, phone: input.admin.phone },
          message: 'Your application has been received. You can log in once GAARSI approves it.',
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export type OnboardingService = ReturnType<typeof createOnboardingService>;
