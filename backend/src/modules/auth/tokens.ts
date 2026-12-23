import { createHmac, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // FR-AUTH-02: 15 minutes
export const REFRESH_TOKEN_TTL_DAYS = 30; // FR-AUTH-02: 30 days

const ISSUER = 'gudbi-api';
const AUDIENCE = 'gudbi';

export interface TokenSecrets {
  accessSecret: string;
  refreshSecret: string;
}

export interface AccessClaims {
  sub: string; // user id
  role: string; // platform role
  tv: number; // token_version: bumping it revokes every access token of the user
}

export interface TokenService {
  signAccessToken(claims: AccessClaims): Promise<string>;
  verifyAccessToken(token: string): Promise<AccessClaims>;
  /** A new opaque refresh token and the hash that is stored (the token itself never is). */
  newRefreshToken(): { token: string; hash: string };
  hashRefreshToken(token: string): string;
}

export function createTokenService({ accessSecret, refreshSecret }: TokenSecrets): TokenService {
  const key = new TextEncoder().encode(accessSecret);
  const hashRefreshToken = (token: string) =>
    createHmac('sha256', refreshSecret).update(token).digest('hex');

  return {
    signAccessToken: ({ sub, role, tv }) =>
      new SignJWT({ role, tv })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(sub)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
        .sign(key),

    async verifyAccessToken(token) {
      const { payload } = await jwtVerify(token, key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || typeof payload.role !== 'string') {
        throw new Error('access token is missing claims');
      }
      return { sub: payload.sub, role: payload.role, tv: Number(payload.tv ?? 0) };
    },

    newRefreshToken() {
      const token = randomBytes(32).toString('base64url');
      return { token, hash: hashRefreshToken(token) };
    },

    hashRefreshToken,
  };
}
