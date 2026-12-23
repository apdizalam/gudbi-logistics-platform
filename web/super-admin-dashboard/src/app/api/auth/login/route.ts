import { superAdminPolicy } from '@gudbi/web-auth';
import { createLoginRoute } from '@gudbi/web-auth/next';

export const POST = createLoginRoute(superAdminPolicy);
