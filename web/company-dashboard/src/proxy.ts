import { companyPolicy } from '@gudbi/web-auth';
import { createAuthProxy } from '@gudbi/web-auth/next';

// Every request except static files must carry a session this dashboard accepts.
export const proxy = createAuthProxy(companyPolicy);

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
