-- Up Migration
-- SEC-05: Row-Level Security on every tenant-owned table, as a second wall behind the
-- application's own company filters. The backend connects as gaarsi_app (not the owner, so these
-- policies apply to it) and sets, per transaction:
--   app.company_id  the tenant the request acts for (SET LOCAL / set_config(..., true))
--   app.user_id     the signed-in user (lets a user see their own memberships before choosing
--                   a company, e.g. at sign-in)
-- Without them, tenant tables return no rows. The owner gaarsi_owner (migrations, seed, tests'
-- fixtures) is not subject to RLS: never run the backend as the owner in production.

CREATE FUNCTION gaarsi_current_company_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;

CREATE FUNCTION gaarsi_current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Memberships: the tenant's own, plus the signed-in user's own (in any company).
CREATE POLICY tenant_select ON company_members FOR SELECT
  USING (company_id = gaarsi_current_company_id() OR user_id = gaarsi_current_user_id());
CREATE POLICY tenant_insert ON company_members FOR INSERT
  WITH CHECK (company_id = gaarsi_current_company_id());
CREATE POLICY tenant_update ON company_members FOR UPDATE
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());

-- Companies: the tenant itself, plus companies the signed-in user belongs to (name and status
-- for sign-in). The subquery runs under company_members' own policy above.
CREATE POLICY tenant_select ON companies FOR SELECT
  USING (id = gaarsi_current_company_id()
         OR EXISTS (SELECT 1 FROM company_members m
                    WHERE m.company_id = companies.id AND m.user_id = gaarsi_current_user_id()));
CREATE POLICY tenant_insert ON companies FOR INSERT
  WITH CHECK (id = gaarsi_current_company_id());
CREATE POLICY tenant_update ON companies FOR UPDATE
  USING (id = gaarsi_current_company_id())
  WITH CHECK (id = gaarsi_current_company_id());

CREATE POLICY tenant_all ON company_settings
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());
CREATE POLICY tenant_all ON drivers
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());

-- Audit: a tenant reads only its own entries; platform events (sign-ins) have no company.
CREATE POLICY tenant_select ON audit_logs FOR SELECT
  USING (company_id = gaarsi_current_company_id());
CREATE POLICY tenant_insert ON audit_logs FOR INSERT
  WITH CHECK (company_id IS NULL OR company_id = gaarsi_current_company_id());

-- Super Admin dashboard counts (FR-ADM-06): aggregates only, no rows, so the app never needs a
-- way around RLS. Runs as the owner (SECURITY DEFINER) with a fixed search_path.
CREATE FUNCTION gaarsi_platform_stats() RETURNS json
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT json_build_object(
      'companies', (SELECT json_object_agg(status, n) FROM
                      (SELECT status, count(*)::int AS n FROM companies GROUP BY status) s),
      'customers', (SELECT count(*)::int FROM users WHERE platform_role = 'CUSTOMER'),
      'drivers', (SELECT count(*)::int FROM drivers),
      'drivers_online', (SELECT count(*)::int FROM drivers WHERE availability = 'ONLINE'))
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_platform_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_platform_stats() TO gaarsi_app;

-- Down Migration
DROP FUNCTION gaarsi_platform_stats();
DROP POLICY tenant_select ON audit_logs;
DROP POLICY tenant_insert ON audit_logs;
DROP POLICY tenant_all ON drivers;
DROP POLICY tenant_all ON company_settings;
DROP POLICY tenant_select ON companies;
DROP POLICY tenant_insert ON companies;
DROP POLICY tenant_update ON companies;
DROP POLICY tenant_select ON company_members;
DROP POLICY tenant_insert ON company_members;
DROP POLICY tenant_update ON company_members;
ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE drivers DISABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE company_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE companies DISABLE ROW LEVEL SECURITY;
DROP FUNCTION gaarsi_current_user_id();
DROP FUNCTION gaarsi_current_company_id();
