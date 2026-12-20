-- Up Migration
-- Cache for address search (task 135). Nominatim's usage policy asks clients to cache results,
-- and caching keeps GUDBI within one request a second. Keys hold only sanitized place text (phone
-- numbers and e-mails removed before search) or a pin rounded to about 11 m; values are public
-- OpenStreetMap answers. Not tenant data, so no company_id; rows expire (30 days, 1 day if empty).
CREATE TABLE geocode_cache (
  key         text PRIMARY KEY CHECK (char_length(key) <= 300),
  results     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX geocode_cache_expires_idx ON geocode_cache (expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON geocode_cache TO gudbi_app;

-- Down Migration
DROP TABLE geocode_cache;
