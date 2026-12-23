# database

PostgreSQL + PostGIS.

- `migrations/` - numbered, reversible SQL migrations run by node-pg-migrate (`-- Up Migration` / `-- Down Migration` sections). Run them with `pnpm db:migrate` and `pnpm db:rollback`.
- `seeds/` - synthetic demo data only; never real customer data.
- `documentation/` - schema notes.

Setup: [docs/database-setup-windows.md](../docs/database-setup-windows.md). Migrations: 001 checks PostGIS and PostgreSQL 16+; 002 creates the identity and tenancy tables (users, companies, company_members, company_settings, drivers, refresh_tokens, audit_logs); 003 adds temporary passwords to users (`must_change_password`, `password_expires_at`) for accounts that admins create; 004 grants the runtime role `gaarsi_app` (owns no tables, created by the setup script) only what it needs: no DELETE anywhere and only SELECT/INSERT on the append-only `audit_logs`. 005 turns on Row-Level Security for every table that holds company data: the API (running as `gaarsi_app`) sets `app.company_id` and `app.user_id` per transaction (`backend/src/db/scope.ts`), and without them those tables return no rows. Super Admin counts come from the aggregate-only function `gaarsi_platform_stats()`. Row-level security comes with the tenant isolation task. The planned design is in the Notion "11 Database Design" page.

## First Super Admin

Super Admins are never created through the API. Create the first one once with:

1. In the repo-root `.env`, set `SUPER_ADMIN_NAME` and `SUPER_ADMIN_PHONE` (international format, e.g. `+252634000000`); `SUPER_ADMIN_EMAIL` is optional.
2. Run `pnpm db:seed` in your own terminal and type the password when asked (at least 12 characters; it is not shown).

The script does nothing once any Super Admin exists, and never promotes an existing account.
