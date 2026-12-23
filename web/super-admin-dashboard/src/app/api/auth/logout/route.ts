import { superAdminPolicy } from '@gudbi/web-auth';
import { createLogoutRoute } from '@gudbi/web-auth/next';

export const POST = createLogoutRoute(superAdminPolicy);
