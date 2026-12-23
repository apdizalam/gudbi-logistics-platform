// Server only: calls the GAARSI backend as the signed-in user, with the token from the
// httpOnly session cookie. The token never reaches browser JavaScript.
import { api, companyPolicy, cookieNames, type ApiResult } from '@gaarsi/web-auth';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function backend<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<ApiResult<T>> {
  const token = (await cookies()).get(cookieNames(companyPolicy).access)?.value;
  if (!token) redirect('/login?reason=expired');
  const result = await api.authed<T>(token, method, `/api/v1${path}`, body, headers);
  // The session ended between the proxy's check and this call (e.g. signed out elsewhere).
  if (!result.ok && result.error.status === 401) redirect('/login?reason=expired');
  return result;
}

/** A file from the backend as the signed-in user (e.g. the CSV report). */
export async function backendDownload(path: string) {
  const token = (await cookies()).get(cookieNames(companyPolicy).access)?.value;
  if (!token) redirect('/login?reason=expired');
  const result = await api.download(token, `/api/v1${path}`);
  if (!result.ok && result.error.status === 401) redirect('/login?reason=expired');
  return result;
}
