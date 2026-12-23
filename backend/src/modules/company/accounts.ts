import type pg from 'pg';
import { AppError } from '../../utils/appError.js';
import { generateTemporaryPassword, hashPassword } from '../auth/password.js';

/** How long a temporary password works before the admin has to issue a new one. */
export const TEMPORARY_PASSWORD_DAYS = 7;

/**
 * FR-AUTH-03: an account a Company Admin creates for someone (a driver or a staff member),
 * with a temporary password shown once to the admin and replaced at first login. Runs inside
 * the caller's transaction; the caller adds the membership.
 */
export async function createAccountWithTemporaryPassword(
  client: pg.PoolClient,
  input: { fullName: string; phone: string; preferredLanguage?: 'so' | 'en' },
): Promise<{ userId: string; temporaryPassword: string; expiresAt: Date }> {
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  try {
    const { rows } = await client.query<{ id: string; password_expires_at: Date }>(
      `INSERT INTO users (full_name, phone, password_hash, platform_role, preferred_language,
                          must_change_password, password_expires_at)
       VALUES ($1, $2, $3, 'NONE', $4, true, now() + make_interval(days => $5))
       RETURNING id, password_expires_at`,
      [
        input.fullName,
        input.phone,
        passwordHash,
        input.preferredLanguage ?? 'so',
        TEMPORARY_PASSWORD_DAYS,
      ],
    );
    return { userId: rows[0]!.id, temporaryPassword, expiresAt: rows[0]!.password_expires_at };
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === 'users_phone_key') {
      throw new AppError(409, 'PHONE_IN_USE', 'An account with this phone number already exists');
    }
    throw err;
  }
}

/** Ends every session of a user at once: refresh tokens revoked, access tokens invalidated. */
export async function endAllSessions(client: pg.PoolClient, userId: string): Promise<void> {
  await client.query(
    `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );
  await client.query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [userId]);
}
