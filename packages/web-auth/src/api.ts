// Server-side calls to the GAARSI backend. Tokens never reach browser JavaScript.
import type { Me } from './policy';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresAt: string;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export const apiBaseUrl = (): string =>
  (process.env.GAARSI_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

async function call<T>(path: string, init: RequestInit): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return {
      ok: false,
      error: { status: 503, code: 'UNAVAILABLE', message: 'GAARSI is not reachable. Try again.' },
    };
  }
  if (res.status === 204) return { ok: true, data: undefined as T };
  const body = (await res.json().catch(() => null)) as
    (T & { error?: { code?: string; message?: string } }) | null;
  if (res.ok && body) return { ok: true, data: body };
  return {
    ok: false,
    error: {
      status: res.status,
      code: body?.error?.code ?? 'ERROR',
      message: body?.error?.message ?? 'Something went wrong. Try again.',
    },
  };
}

export const api = {
  login: (phone: string, password: string) =>
    call<Tokens>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    }),
  refresh: (refreshToken: string) =>
    call<Tokens>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),
  logout: (refreshToken: string) =>
    call<void>('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }),
  me: (accessToken: string) =>
    call<Me>('/api/v1/me', { headers: { authorization: `Bearer ${accessToken}` } }),
  /** Any other backend call, as the signed-in user. Server-side only, like the rest. */
  authed: <T>(
    accessToken: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) =>
    call<T>(path, {
      method,
      headers: { ...headers, authorization: `Bearer ${accessToken}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  /** A file from the backend (e.g. a CSV report), as text with its download name. */
  download: async (
    accessToken: string,
    path: string,
  ): Promise<ApiResult<{ text: string; filename: string; contentType: string }>> => {
    let res: Response;
    try {
      res = await fetch(`${apiBaseUrl()}${path}`, {
        cache: 'no-store',
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return {
        ok: false,
        error: { status: 503, code: 'UNAVAILABLE', message: 'GAARSI is not reachable. Try again.' },
      };
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      return {
        ok: false,
        error: {
          status: res.status,
          code: body?.error?.code ?? 'ERROR',
          message: body?.error?.message ?? 'Something went wrong. Try again.',
        },
      };
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'download';
    return {
      ok: true,
      data: {
        text: await res.text(),
        filename,
        contentType: res.headers.get('content-type') ?? 'application/octet-stream',
      },
    };
  },
};
