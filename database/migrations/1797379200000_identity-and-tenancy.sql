-- GUDBI migration 002: identity and tenancy (task 50).
-- Tables: users, companies, company_members, company_settings, drivers, refresh_tokens, audit_logs.
-- Follows "11 · Database Design": UUID keys, timestamptz, created_at/updated_at, SRID 4326,
-- ON DELETE RESTRICT for business data and CASCADE only for tokens.
-- Row-level security and the gudbi_app runtime role come with the tenant isolation task.

-- Up Migration

-- Keeps updated_at current on every UPDATE.
CREATE FUNCTION gudbi_set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- Rejects UPDATE and DELETE on append-only tables.
CREATE FUNCTION gudbi_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TABLE users (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name          text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
  -- E.164, e.g. +252634000000
  phone              text NOT NULL UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email              text CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  password_hash      text NOT NULL CHECK (char_length(password_hash) >= 20),
  -- Company roles live in company_members; this is only the platform-level role.
  platform_role      text NOT NULL DEFAULT 'NONE'
                     CHECK (platform_role IN ('CUSTOMER', 'SUPER_ADMIN', 'NONE')),
  status             text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  preferred_language text NOT NULL DEFAULT 'so' CHECK (preferred_language IN ('so', 'en')),
  -- Bumped to invalidate every access token of a user at once.
  token_version      integer NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
-- Email is optional but unique regardless of letter case.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE companies (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  contact_email text CHECK (contact_email IS NULL OR contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status        text NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED')),
  status_reason text,
  service_area  geography(Polygon, 4326),
  approved_by   uuid REFERENCES users (id) ON DELETE RESTRICT,
  approved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- Approval is recorded as a pair.
  CONSTRAINT companies_approval_pair CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
  -- A company can only be active after approval.
  CONSTRAINT companies_active_requires_approval CHECK (status <> 'ACTIVE' OR approved_at IS NOT NULL)
);
CREATE INDEX companies_status_idx ON companies (status, created_at DESC);
CREATE INDEX companies_service_area_gist ON companies USING gist (service_area);

CREATE TABLE company_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  role       text NOT NULL CHECK (role IN ('COMPANY_ADMIN', 'COMPANY_STAFF', 'DRIVER')),
  status     text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_members_company_user_key UNIQUE (company_id, user_id)
);
CREATE INDEX company_members_user_idx ON company_members (user_id);

CREATE TABLE company_settings (
  company_id                uuid PRIMARY KEY REFERENCES companies (id) ON DELETE RESTRICT,
  base_fee                  numeric(10, 2) NOT NULL DEFAULT 0 CHECK (base_fee >= 0),
  per_km_fee                numeric(10, 2) NOT NULL DEFAULT 0 CHECK (per_km_fee >= 0),
  currency                  char(3) NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  max_concurrent_per_driver integer NOT NULL DEFAULT 3 CHECK (max_concurrent_per_driver BETWEEN 1 AND 20),
  assignment_timeout_min    integer NOT NULL DEFAULT 10 CHECK (assignment_timeout_min BETWEEN 1 AND 120),
  open_pool_enabled         boolean NOT NULL DEFAULT false,
  webhook_url               text CHECK (webhook_url IS NULL OR webhook_url ~ '^https://'),
  -- Encrypted by the application before storage; never the plain secret.
  webhook_secret_encrypted  text,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE drivers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  user_id          uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE RESTRICT,
  vehicle_type     text NOT NULL CHECK (char_length(btrim(vehicle_type)) BETWEEN 2 AND 40),
  plate_number     text CHECK (plate_number IS NULL OR char_length(btrim(plate_number)) BETWEEN 2 AND 20),
  availability     text NOT NULL DEFAULT 'OFFLINE' CHECK (availability IN ('OFFLINE', 'ONLINE')),
  last_location    geography(Point, 4326),
  last_location_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- A driver must be a member of the same company.
  CONSTRAINT drivers_membership_fkey FOREIGN KEY (company_id, user_id)
    REFERENCES company_members (company_id, user_id) ON DELETE RESTRICT,
  -- Target for deliveries (driver_id, company_id): a delivery's driver belongs to its company.
  CONSTRAINT drivers_id_company_key UNIQUE (id, company_id),
  CONSTRAINT drivers_location_pair CHECK ((last_location IS NULL) = (last_location_at IS NULL))
);
CREATE INDEX drivers_company_availability_idx ON drivers (company_id, availability);
CREATE INDEX drivers_last_location_gist ON drivers USING gist (last_location);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- SHA-256 of the token; the token itself is never stored.
  token_hash  text NOT NULL UNIQUE CHECK (char_length(token_hash) >= 43),
  family_id   uuid NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  replaced_by uuid REFERENCES refresh_tokens (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_expiry_after_creation CHECK (expires_at > created_at)
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

-- Append-only: rows are never updated or deleted (enforced by trigger below).
CREATE TABLE audit_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users (id) ON DELETE RESTRICT,
  actor_role    text,
  company_id    uuid REFERENCES companies (id) ON DELETE RESTRICT,
  action        text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  target_type   text,
  target_id     text,
  metadata      jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip            inet,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_company_created_idx ON audit_logs (company_id, created_at DESC);
CREATE INDEX audit_logs_actor_created_idx ON audit_logs (actor_user_id, created_at DESC);

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION gudbi_append_only();
-- TRUNCATE bypasses row triggers, so block it with a statement trigger.
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION gudbi_append_only();

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();
CREATE TRIGGER companies_set_updated_at BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();
CREATE TRIGGER company_members_set_updated_at BEFORE UPDATE ON company_members
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();
CREATE TRIGGER company_settings_set_updated_at BEFORE UPDATE ON company_settings
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();
CREATE TRIGGER drivers_set_updated_at BEFORE UPDATE ON drivers
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();
CREATE TRIGGER refresh_tokens_set_updated_at BEFORE UPDATE ON refresh_tokens
  FOR EACH ROW EXECUTE FUNCTION gudbi_set_updated_at();

-- Down Migration

DROP TABLE audit_logs;
DROP TABLE refresh_tokens;
DROP TABLE drivers;
DROP TABLE company_settings;
DROP TABLE company_members;
DROP TABLE companies;
DROP TABLE users;
DROP FUNCTION gudbi_append_only();
DROP FUNCTION gudbi_set_updated_at();
