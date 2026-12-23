// Server only: calls the GAARSI backend as the signed-in Super Admin, with the token from the
// httpOnly session cookie. The token never reaches browser JavaScript.
import { api, cookieNames, superAdminPolicy, type ApiResult } from '@gaarsi/web-auth';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function backend<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  const token = (await cookies()).get(cookieNames(superAdminPolicy).access)?.value;
  if (!token) redirect('/login?reason=expired');
  const result = await api.authed<T>(token, method, `/api/v1${path}`, body);
  // The session ended between the proxy's check and this call (e.g. signed out elsewhere).
  if (!result.ok && result.error.status === 401) redirect('/login?reason=expired');
  return result;
}
