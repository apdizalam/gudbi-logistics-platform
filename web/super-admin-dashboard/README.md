# super-admin-dashboard

GUDBI Super Admin Dashboard: Next.js (App Router) + TypeScript + Tailwind CSS. A separate app from the Company Dashboard, on its own port. Super Admin accounts are never publicly registered.

Foundation only: one placeholder page, marked `noindex`. Platform administration features, authentication and the shared design tokens (task 45) come in later tasks.

```sh
pnpm --filter super-admin-dashboard dev        # http://localhost:3002
pnpm --filter super-admin-dashboard build
pnpm --filter super-admin-dashboard start      # production server on port 3002
pnpm --filter super-admin-dashboard lint
pnpm --filter super-admin-dashboard typecheck
```
