import type pg from 'pg';
import type { AuthContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import { setScope, withScope } from '../../db/scope.js';
import { recordAudit, type AuditAction, type Queryable } from '../audit/audit.js';
import type {
  ChangePasswordInput,
  LoginInput,
  RefreshInput,
  RegisterInput,
} from './auth.schemas.js';
import { dummyPasswordHash, hashPassword, verifyPassword } from './password.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS, type TokenService } from './tokens.js';

export interface PublicUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  platformRole: string;
  preferredLanguage: string;
  /** True until the user replaces a temporary password; every other route answers 403 until then. */
  mustChangePassword: boolean;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

interface UserRow {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  password_hash: string;
  platform_role: string;
  status: string;
  preferred_language: string;
  token_version: number;
  must_change_password: boolean;
  password_expires_at: Date | null;
}

const USER_COLUMNS = `id, full_name, phone, email, password_hash, platform_role, status,
                      preferred_language, token_version, must_change_password, password_expires_at`;

/** One answer for every refresh failure: unknown, expired, revoked or reused token. */
const sessionExpired = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Please log in again.');

/** Same message for unknown phone, wrong password and disabled account (no account enumeration). */
const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'Phone number or password is incorrect');

const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  fullName: u.full_name,
  phone: u.phone,
  email: u.email,
  platformRole: u.platform_role,
  preferredLanguage: u.preferred_language,
  mustChangePassword: u.must_change_password,
});

const BLOCKED_MESSAGES: Record<string, string> = {
  PENDING: 'Your company is waiting for approval by GAARSI',
  SUSPENDED: 'Your company account has been suspended',
  REJECTED: 'Your company application was not approved',
};

/** BR-10: shown only after the password is verified, so it reveals nothing to strangers. */
const companyBlocked = (block: { status: string; reason: string | null }) =>
  new AppError(
    403,
    'COMPANY_SUSPENDED',
    BLOCKED_MESSAGES[block.status] ?? 'This company account is not active',
    { companyStatus: block.status, reason: block.reason },
  );

export interface RequestContext {
  ip?: string;
}

export function createAuthService(pool: pg.Pool, tokens: TokenService) {
  /**
   * Issues an access token and stores a refresh token: in a new family (login, register) or in
   * the given family (rotation). Returns the stored row id so rotation can link old → new.
   */
  async function issueTokens(
    client: pg.PoolClient,
    user: UserRow,
    familyId?: string,
  ): Promise<AuthResult & { refreshTokenId: string }> {
    const refresh = tokens.newRefreshToken();
    const { rows } = await client.query<{ id: string; expires_at: Date }>(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
       VALUES ($1, $2, coalesce($4::uuid, gen_random_uuid()), now() + make_interval(days => $3))
       RETURNING id, expires_at`,
      [user.id, refresh.hash, REFRESH_TOKEN_TTL_DAYS, familyId ?? null],
    );
    const accessToken = await tokens.signAccessToken({
      sub: user.id,
      role: user.platform_role,
      tv: user.token_version,
    });
    return {
      user: toPublicUser(user),
      accessToken,
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: rows[0]!.expires_at.toISOString(),
      refreshTokenId: rows[0]!.id,
    };
  }

  /** Strips the internal row id before a result leaves the service. */
  const publicResult = ({
    refreshTokenId: _id,
    ...result
  }: AuthResult & { refreshTokenId: string }) => result;

  /**
   * BR-10: a company account (platform role NONE, signs in only through its company) may sign in
   * only while at least one of its companies is ACTIVE. Customers and Super Admins are not
   * affected. Returns the blocking company's status, or null when sign-in is allowed.
   */
  async function companyBlock(
    db: pg.PoolClient | pg.Pool,
    userId: string,
    platformRole: string,
  ): Promise<{ status: string; reason: string | null } | null> {
    if (platformRole !== 'NONE') return null;
    const { rows } = await db.query<{ status: string; status_reason: string | null }>(
      `SELECT c.status, c.status_reason
       FROM company_members m JOIN companies c ON c.id = m.company_id
       WHERE m.user_id = $1 AND m.status = 'ACTIVE'
       ORDER BY m.created_at`,
      [userId],
    );
    if (rows.length === 0 || rows.some((r) => r.status === 'ACTIVE')) return null;
    return { status: rows[0]!.status, reason: rows[0]!.status_reason };
  }

  /** Auth events are about the acting user themself. */
  async function audit(
    db: Queryable,
    action: AuditAction,
    actor: { id: string; role: string } | null,
    ctx: RequestContext,
  ) {
    await recordAudit(db, {
      action,
      actor: actor ? { userId: actor.id, role: actor.role } : null,
      target: actor ? { type: 'user', id: actor.id } : null,
      ip: ctx.ip ?? null,
    });
  }

  return {
    /** FR-AUTH-01: customer self-registration. Drivers and admins never come through here. */
    async register(input: RegisterInput, ctx: RequestContext = {}): Promise<AuthResult> {
      const passwordHash = await hashPassword(input.password);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        let user: UserRow;
        try {
          const { rows } = await client.query<UserRow>(
            `INSERT INTO users (full_name, phone, email, password_hash, platform_role, preferred_language)
             VALUES ($1, $2, $3, $4, 'CUSTOMER', $5)
             RETURNING ${USER_COLUMNS}`,
            [
              input.fullName,
              input.phone,
              input.email ?? null,
              passwordHash,
              input.preferredLanguage ?? 'so',
            ],
          );
          user = rows[0]!;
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
        const result = publicResult(await issueTokens(client, user));
        await audit(client, 'auth.registered', { id: user.id, role: user.platform_role }, ctx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    /** FR-AUTH-02: any role logs in with phone and password. */
    async login(input: LoginInput, ctx: RequestContext = {}): Promise<AuthResult> {
      const { rows } = await pool.query<UserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE phone = $1`,
        [input.phone],
      );
      const user = rows[0];
      // Always run one Argon2 verification so timing does not reveal whether the phone exists.
      const ok = await verifyPassword(
        user?.password_hash ?? (await dummyPasswordHash()),
        input.password,
      );
      // An expired temporary password fails like a wrong one; the admin issues a new one.
      const expired = user?.password_expires_at != null && user.password_expires_at <= new Date();
      if (!user || !ok || user.status !== 'ACTIVE' || expired) {
        await audit(
          pool,
          'auth.login_failed',
          user ? { id: user.id, role: user.platform_role } : null,
          ctx,
        );
        throw invalidCredentials();
      }
      const block = await withScope(pool, { userId: user.id }, (c) =>
        companyBlock(c, user.id, user.platform_role),
      );
      if (block) {
        await audit(pool, 'auth.login_blocked', { id: user.id, role: user.platform_role }, ctx);
        throw companyBlocked(block);
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = publicResult(await issueTokens(client, user));
        await audit(client, 'auth.login', { id: user.id, role: user.platform_role }, ctx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    /**
     * SEC-02: exchanges a refresh token for a new pair. Each refresh token works once. Presenting
     * one that was already used or revoked means it was copied: the whole family (that login
     * session) is revoked and the user's token_version is bumped, so the thief and the victim must
     * both log in again.
     */
    async refresh(input: RefreshInput, ctx: RequestContext = {}): Promise<AuthResult> {
      const hash = tokens.hashRefreshToken(input.refreshToken);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Lock the row so two simultaneous refreshes with one token cannot both succeed.
        const { rows } = await client.query<
          UserRow & {
            token_id: string;
            family_id: string;
            revoked_at: Date | null;
            expired: boolean;
          }
        >(
          `SELECT rt.id AS token_id, rt.family_id, rt.revoked_at, rt.expires_at <= now() AS expired,
                  ${USER_COLUMNS.split(',')
                    .map((c) => `u.${c.trim()}`)
                    .join(', ')}
           FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
           WHERE rt.token_hash = $1
           FOR UPDATE OF rt`,
          [hash],
        );
        const row = rows[0];
        if (!row) {
          await client.query('ROLLBACK');
          throw sessionExpired();
        }
        const actor = { id: row.id, role: row.platform_role };

        if (row.revoked_at) {
          // Reuse only counts while the session is still alive: replaying a token from a session
          // that already ended (logout, earlier detection) changes nothing and is not re-audited.
          const revoked = await client.query(
            `UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL`,
            [row.family_id],
          );
          if (revoked.rowCount) {
            await client.query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [
              row.id,
            ]);
            await audit(client, 'auth.refresh_reuse_detected', actor, ctx);
          }
          await client.query('COMMIT');
          throw sessionExpired();
        }
        if (row.expired || row.status !== 'ACTIVE') {
          await client.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [
            row.token_id,
          ]);
          await client.query('COMMIT');
          throw sessionExpired();
        }
        // A company suspended mid-session cannot keep its session alive by refreshing.
        await setScope(client, { userId: row.id });
        const block = await companyBlock(client, row.id, row.platform_role);
        if (block) {
          await client.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [
            row.token_id,
          ]);
          await client.query('COMMIT');
          throw companyBlocked(block);
        }

        const next = await issueTokens(client, row, row.family_id);
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1`,
          [row.token_id, next.refreshTokenId],
        );
        await client.query('COMMIT');
        return publicResult(next);
      } catch (err) {
        if (!(err instanceof AppError)) await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    /**
     * Turns an access token into the verified caller, or null if it must be refused: bad or
     * expired token, unknown or disabled user, or a token issued before token_version was bumped
     * (theft detected, sessions revoked). Role and memberships come from the database, not from
     * the token, so changes take effect on the next request.
     */
    async resolveAccessToken(accessToken: string): Promise<AuthContext | null> {
      let claims;
      try {
        claims = await tokens.verifyAccessToken(accessToken);
      } catch {
        return null;
      }
      const { rows } = await withScope(pool, { userId: claims.sub }, (c) =>
        c.query<{
          id: string;
          full_name: string;
          phone: string;
          email: string | null;
          platform_role: AuthContext['platformRole'];
          status: string;
          preferred_language: string;
          token_version: number;
          must_change_password: boolean;
          memberships: AuthContext['memberships'];
        }>(
          `SELECT u.id, u.full_name, u.phone, u.email, u.platform_role, u.status,
                u.preferred_language, u.token_version, u.must_change_password,
                coalesce(
                  (SELECT json_agg(json_build_object(
                            'companyId', c.id, 'companyName', c.name,
                            'role', m.role, 'companyStatus', c.status) ORDER BY m.created_at)
                   FROM company_members m JOIN companies c ON c.id = m.company_id
                   WHERE m.user_id = u.id AND m.status = 'ACTIVE'),
                  '[]'::json) AS memberships
         FROM users u WHERE u.id = $1`,
          [claims.sub],
        ),
      );
      const u = rows[0];
      if (!u || u.status !== 'ACTIVE' || u.token_version !== claims.tv) return null;
      return {
        userId: u.id,
        platformRole: u.platform_role,
        fullName: u.full_name,
        phone: u.phone,
        email: u.email,
        preferredLanguage: u.preferred_language,
        mustChangePassword: u.must_change_password,
        memberships: u.memberships,
      };
    },

    /**
     * FR-AUTH-03 / FR-AUTH-06: replaces the password (also the way out of a temporary one).
     * Every other session of the user ends: all refresh tokens are revoked and token_version is
     * bumped. This device gets a fresh session.
     */
    async changePassword(
      userId: string,
      input: ChangePasswordInput,
      ctx: RequestContext = {},
    ): Promise<AuthResult> {
      const { rows } = await pool.query<UserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
        [userId],
      );
      const current = rows[0];
      if (!current || !(await verifyPassword(current.password_hash, input.currentPassword))) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
          { field: 'currentPassword', message: 'is incorrect' },
        ]);
      }
      if (input.newPassword === input.currentPassword) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
          { field: 'newPassword', message: 'must be different from the current password' },
        ]);
      }
      const passwordHash = await hashPassword(input.newPassword);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query<UserRow>(
          `UPDATE users SET password_hash = $2, must_change_password = false,
                  password_expires_at = NULL, token_version = token_version + 1
           WHERE id = $1 RETURNING ${USER_COLUMNS}`,
          [userId, passwordHash],
        );
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId],
        );
        const user = updated.rows[0]!;
        const result = publicResult(await issueTokens(client, user));
        await audit(
          client,
          'auth.password_changed',
          { id: user.id, role: user.platform_role },
          ctx,
        );
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    /**
     * FR-AUTH-06: ends the session that owns this refresh token (its whole family). Always
     * succeeds, so the response never tells whether a token was valid.
     */
    async logout(input: RefreshInput, ctx: RequestContext = {}): Promise<void> {
      const { rows } = await pool.query<{ user_id: string; platform_role: string }>(
        `WITH target AS (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)
         UPDATE refresh_tokens rt SET revoked_at = now()
         FROM target, users u
         WHERE rt.family_id = target.family_id AND rt.revoked_at IS NULL AND u.id = rt.user_id
         RETURNING rt.user_id, u.platform_role`,
        [tokens.hashRefreshToken(input.refreshToken)],
      );
      if (rows[0]) {
        await audit(pool, 'auth.logout', { id: rows[0].user_id, role: rows[0].platform_role }, ctx);
      }
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
