import { superAdminPolicy } from '@gaarsi/web-auth';
import { createLoginRoute } from '@gaarsi/web-auth/next';

export const POST = createLoginRoute(superAdminPolicy);
