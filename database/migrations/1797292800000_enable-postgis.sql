-- GUDBI migration 001: spatial foundation.
-- PostGIS is created once by a superuser during setup (docs/database-setup-windows.md), because
-- it is not a trusted extension and the migration role (gudbi_owner) is not a superuser.
-- This migration makes that requirement explicit and fails with a clear message if it is missing.
-- UUIDs use gen_random_uuid(), built into PostgreSQL 13+, so no uuid extension is needed.

-- Up Migration
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    RAISE EXCEPTION 'PostGIS is not enabled in database %. Run as postgres: CREATE EXTENSION postgis; (see docs/database-setup-windows.md)', current_database();
  END IF;
  IF current_setting('server_version_num')::int < 160000 THEN
    RAISE EXCEPTION 'GUDBI needs PostgreSQL 16 or newer (found %)', current_setting('server_version');
  END IF;
END
$$;

-- Down Migration
-- Nothing to undo: the extension belongs to the setup step, not to this migration.
SELECT 1;
