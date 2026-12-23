-- Up Migration
-- FR-AUTH-03: accounts created by someone else (drivers, later staff) start with a temporary
-- password that must be replaced on first login and stops working after a while.
ALTER TABLE users
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN password_expires_at  timestamptz,
  -- Only a temporary password can expire.
  ADD CONSTRAINT users_password_expiry_temporary_only
    CHECK (password_expires_at IS NULL OR must_change_password);

-- Down Migration
ALTER TABLE users
  DROP CONSTRAINT users_password_expiry_temporary_only,
  DROP COLUMN password_expires_at,
  DROP COLUMN must_change_password;
