import { superAdminPolicy } from '@gaarsi/web-auth';
import { createLogoutRoute } from '@gaarsi/web-auth/next';

export const POST = createLogoutRoute(superAdminPolicy);
