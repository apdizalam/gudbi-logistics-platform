// Server only: reads the session cookies through next/headers.
import { superAdminPolicy, type Me } from '@gaarsi/web-auth';
import { requireSession } from '@gaarsi/web-auth/next';
import { cache } from 'react';

/**
 * The signed-in Super Admin, checked on the server (defence in depth: the proxy checked
 * first). Asked once per request, however many components need it. Redirects to the login
 * page when the session is missing or is not a Super Admin's.
 */
export const currentAdmin = cache((): Promise<Me> => requireSession(superAdminPolicy));
