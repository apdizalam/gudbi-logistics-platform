// Next.js glue: the proxy (route protection), the login and logout route handlers, and a
// server-side session check for pages (defence in depth: pages re-check, not only the proxy).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { api, type Tokens } from './api';
import type { DashboardPolicy, Me } from './policy';
import { cookieNames, cookieOptions, refreshMaxAge, resolveSession } from './session';

/** Paths anyone may open. Everything else needs an allowed session. */
const PUBLIC_PATHS = new Set(['/login', '/api/auth/login', '/api/auth/logout']);

/** Why the login page is shown; fixed texts only, never text from the URL. */
export const LOGIN_REASONS: Record<string, string> = {
  expired: 'Your session has ended. Please log in again.',
  refused: 'This account cannot use this dashboard.',
  unavailable: 'GAARSI is not reachable right now. Please try again.',
  'signed-out': 'You have logged out.',
};

function setTokens(res: NextResponse, policy: DashboardPolicy, tokens: Tokens) {
  const names = cookieNames(policy);
  res.cookies.set(names.access, tokens.accessToken, cookieOptions(tokens.accessTokenExpiresIn));
  res.cookies.set(names.refresh, tokens.refreshToken, cookieOptions(refreshMaxAge(tokens)));
}

function clearTokens(res: NextResponse, policy: DashboardPolicy) {
  const names = cookieNames(policy);
  for (const name of [names.access, names.refresh]) res.cookies.set(name, '', cookieOptions(0));
}

/** Rejects cross-site form posts (login CSRF) in addition to SameSite=Strict cookies. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
}

/** proxy.ts: every page and API request passes here before it is rendered. */
export function createAuthProxy(policy: DashboardPolicy) {
  const names = cookieNames(policy);
  return async function proxy(req: NextRequest): Promise<NextResponse> {
    const { pathname } = req.nextUrl;
    if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

    const result = await resolveSession(
      policy,
      req.cookies.get(names.access)?.value,
      req.cookies.get(names.refresh)?.value,
    );

    if (result.kind === 'allowed') {
      if (!result.renewed) return NextResponse.next();
      // Pages rendered for this request must see the new access token too.
      const headers = new Headers(req.headers);
      req.cookies.set(names.access, result.renewed.accessToken);
      req.cookies.set(names.refresh, result.renewed.refreshToken);
      headers.set('cookie', req.cookies.toString());
      const res = NextResponse.next({ request: { headers } });
      setTokens(res, policy, result.renewed);
      return res;
    }

    const reason =
      result.kind === 'refused'
        ? 'refused'
        : result.kind === 'unavailable'
          ? 'unavailable'
          : 'expired';
    const hadSession = req.cookies.has(names.access) || req.cookies.has(names.refresh);
    const res = pathname.startsWith('/api/')
      ? NextResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: LOGIN_REASONS[reason] } },
          { status: 401 },
        )
      : NextResponse.redirect(new URL(hadSession ? `/login?reason=${reason}` : '/login', req.url));
    if (result.kind === 'refused' && result.refreshToken) await api.logout(result.refreshToken);
    if (result.kind !== 'unavailable') clearTokens(res, policy);
    return res;
  };
}

/** POST /api/auth/login: signs in with the backend, then applies this dashboard's role rule. */
export function createLoginRoute(policy: DashboardPolicy) {
  return async function POST(req: Request): Promise<Response> {
    if (!sameOrigin(req)) {
      return NextResponse.json(
        { error: { message: 'Cross-site request refused' } },
        { status: 403 },
      );
    }
    const body = (await req.json().catch(() => null)) as {
      phone?: unknown;
      password?: unknown;
    } | null;
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!phone || !password) {
      return NextResponse.json(
        { error: { message: 'Enter your phone number and password.' } },
        { status: 400 },
      );
    }

    const login = await api.login(phone, password);
    if (!login.ok) {
      return NextResponse.json(
        { error: { code: login.error.code, message: login.error.message } },
        { status: login.error.status },
      );
    }
    const me = await api.me(login.data.accessToken);
    const refusal = me.ok ? policy.refuse(me.data) : LOGIN_REASONS.unavailable!;
    if (refusal) {
      // A valid account, but not for this dashboard: end the session it just started.
      await api.logout(login.data.refreshToken);
      return NextResponse.json({ error: { code: 'FORBIDDEN', message: refusal } }, { status: 403 });
    }
    const res = NextResponse.json({ ok: true });
    setTokens(res, policy, login.data);
    return res;
  };
}

/** POST /api/auth/logout: ends the session at the backend and clears the cookies. */
export function createLogoutRoute(policy: DashboardPolicy) {
  const names = cookieNames(policy);
  return async function POST(req: NextRequest): Promise<Response> {
    if (!sameOrigin(req)) {
      return NextResponse.json(
        { error: { message: 'Cross-site request refused' } },
        { status: 403 },
      );
    }
    const refresh = req.cookies.get(names.refresh)?.value;
    if (refresh) await api.logout(refresh);
    const res = NextResponse.redirect(new URL('/login?reason=signed-out', req.url), 303);
    clearTokens(res, policy);
    return res;
  };
}

/** For server components: the signed-in, allowed user, or a redirect to the login page. */
export async function requireSession(policy: DashboardPolicy): Promise<Me> {
  const jar = await cookies();
  const names = cookieNames(policy);
  const access = jar.get(names.access)?.value;
  const me = access ? await api.me(access) : undefined;
  if (!me?.ok || policy.refuse(me.data)) redirect('/login?reason=expired');
  return me.data;
}
