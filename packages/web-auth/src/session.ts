// Resolving a browser session: who is this, and may they use this dashboard?
import { api, type Tokens } from './api';
import type { DashboardPolicy, Me } from './policy';

export const cookieNames = (policy: DashboardPolicy) => {
  // __Host- cookies are locked to this host, path / and HTTPS (production only).
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : '';
  return {
    access: `${prefix}gaarsi_${policy.id}_access`,
    refresh: `${prefix}gaarsi_${policy.id}_refresh`,
  };
};

export const cookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: maxAgeSeconds,
});

export const refreshMaxAge = (tokens: Tokens) =>
  Math.max(0, Math.floor((Date.parse(tokens.refreshTokenExpiresAt) - Date.now()) / 1000));

export type Resolution =
  | { kind: 'allowed'; me: Me; renewed?: Tokens }
  | { kind: 'signed-out' }
  | { kind: 'refused'; message: string; refreshToken?: string }
  | { kind: 'unavailable' };

// Refresh tokens rotate and a reused one ends the session (reuse detection). Pages load several
// requests at once, so concurrent refreshes of the same token in this server share one call, and
// the result is remembered briefly for requests that arrive just after.
const inflight = new Map<string, { at: number; result: ReturnType<typeof api.refresh> }>();
function refreshOnce(refreshToken: string) {
  const now = Date.now();
  for (const [key, v] of inflight) if (now - v.at > 30_000) inflight.delete(key);
  const hit = inflight.get(refreshToken);
  if (hit) return hit.result;
  const result = api.refresh(refreshToken);
  inflight.set(refreshToken, { at: now, result });
  return result;
}

/** Checks the tokens with the backend, renewing an expired access token once. */
export async function resolveSession(
  policy: DashboardPolicy,
  accessToken: string | undefined,
  refreshToken: string | undefined,
): Promise<Resolution> {
  let renewed: Tokens | undefined;
  let me = accessToken ? await api.me(accessToken) : undefined;

  if (!me?.ok && refreshToken && (!me || me.error.status === 401)) {
    const refreshed = await refreshOnce(refreshToken);
    if (!refreshed.ok) {
      return refreshed.error.status === 503 ? { kind: 'unavailable' } : { kind: 'signed-out' };
    }
    renewed = refreshed.data;
    me = await api.me(renewed.accessToken);
  }
  if (!me) return { kind: 'signed-out' };
  if (!me.ok) return me.error.status === 503 ? { kind: 'unavailable' } : { kind: 'signed-out' };

  const message = policy.refuse(me.data);
  if (message) {
    return { kind: 'refused', message, refreshToken: renewed?.refreshToken ?? refreshToken };
  }
  return { kind: 'allowed', me: me.data, renewed };
}
