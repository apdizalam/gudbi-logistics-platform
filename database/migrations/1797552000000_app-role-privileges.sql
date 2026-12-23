-- Up Migration
-- SEC-09 / least privilege: the backend's runtime role, gaarsi_app, is not the owner of any table
-- (so it cannot disable triggers or change the schema) and gets only the privileges it needs.
-- The role itself is created by scripts/setup-local-db.mjs (local) or the CI workflow, because
-- creating roles needs a superuser.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gaarsi_app') THEN
    RAISE EXCEPTION 'Role gaarsi_app is missing. Run: node scripts/setup-local-db.mjs (see docs/database-setup-windows.md)';
  END IF;
END
$$;

-- No DELETE anywhere yet: accounts, memberships and companies change status instead of vanishing.
GRANT SELECT, INSERT, UPDATE ON users, companies, company_members, company_settings, drivers,
  refresh_tokens TO gaarsi_app;

-- Append-only: read and add, never change or remove (the triggers also block it for the owner).
GRANT SELECT, INSERT ON audit_logs TO gaarsi_app;

-- Down Migration
REVOKE ALL ON users, companies, company_members, company_settings, drivers, refresh_tokens,
  audit_logs FROM gaarsi_app;
