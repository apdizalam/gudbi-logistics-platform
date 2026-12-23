-- Up Migration
-- The platform is renamed from GAARSI to GUDBI. The earlier migrations now create gudbi_*
-- functions, so a new database needs nothing here. A database migrated before the rename still
-- has gaarsi_* functions: each one is renamed in place (same object, so its owner, grants,
-- triggers and row-level security policies stay attached), then its body is redefined with the
-- new names of the functions it calls. No table, row or policy is dropped.
-- Roles and database names are renamed by scripts/setup-local-db.mjs, which runs as postgres.

DO $$
DECLARE
  fn record;
  def text;
BEGIN
  FOR fn IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'gaarsi\_%'
  LOOP
    EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I',
      fn.proname, fn.args, 'gudbi_' || substr(fn.proname, 8));
  END LOOP;

  FOR fn IN
    SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'gudbi\_%'
      AND pg_get_functiondef(p.oid) LIKE '%gaarsi\_%'
  LOOP
    -- CREATE OR REPLACE keeps the function's identity, owner and grants.
    def := replace(pg_get_functiondef(fn.oid), 'gaarsi_', 'gudbi_');
    EXECUTE def;
  END LOOP;
END
$$;

-- Down Migration
-- Nothing to undo: the earlier migrations' down steps drop the gudbi_* functions by name.
SELECT 1;
