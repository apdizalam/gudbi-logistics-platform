-- Up Migration
-- Company integrations (Order 66: FR-INT-01 to FR-INT-03, FR-CMP-09).

-- FR-INT-01: API keys. Only a SHA-256 hash of the key is kept; the key is shown once.
CREATE TABLE api_keys (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  -- The visible start of the key, to tell keys apart in lists.
  prefix       text NOT NULL CHECK (prefix ~ '^[a-z0-9]{8}$'),
  key_hash     text NOT NULL UNIQUE CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  created_by   uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_company_idx ON api_keys (company_id, created_at DESC);

-- FR-INT-02: the outgoing webhook queue and log (retries with backoff).
CREATE TABLE webhook_deliveries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  delivery_id        uuid,
  event_type         text NOT NULL CHECK (event_type ~ '^[a-z]+\.[a-z_]+$'),
  payload            jsonb NOT NULL,
  status             text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts           integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at    timestamptz NOT NULL DEFAULT now(),
  last_response_code integer,
  last_error         text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (delivery_id, company_id) REFERENCES deliveries (id, company_id) ON DELETE RESTRICT
);
CREATE INDEX webhook_deliveries_company_idx ON webhook_deliveries (company_id, created_at DESC);
CREATE INDEX webhook_deliveries_due_idx ON webhook_deliveries (next_attempt_at)
  WHERE status = 'PENDING';
CREATE TRIGGER webhook_deliveries_updated_at BEFORE UPDATE ON webhook_deliveries
  FOR EACH ROW EXECUTE FUNCTION gaarsi_set_updated_at();

-- Local receivers (the mock partner) may use plain http on this machine; the API refuses
-- them in production.
ALTER TABLE company_settings DROP CONSTRAINT company_settings_webhook_url_check;
ALTER TABLE company_settings ADD CONSTRAINT company_settings_webhook_url_check CHECK (
  webhook_url IS NULL
  OR webhook_url ~ '^https://'
  OR webhook_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$)');

GRANT SELECT, INSERT, UPDATE ON api_keys TO gaarsi_app;
GRANT SELECT, INSERT, UPDATE ON webhook_deliveries TO gaarsi_app;

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON api_keys
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());
CREATE POLICY tenant_all ON webhook_deliveries
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());

-- A partner request carries only its key: find the company for a key hash, if the key is not
-- revoked and the company is ACTIVE, and note its use. Nothing else is revealed.
CREATE FUNCTION gaarsi_api_key_company(p_hash text)
  RETURNS TABLE (key_id uuid, company_id uuid, created_by uuid)
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    UPDATE api_keys k SET last_used_at = now()
    FROM companies c
    WHERE k.key_hash = p_hash AND k.revoked_at IS NULL
      AND c.id = k.company_id AND c.status = 'ACTIVE'
    RETURNING k.id, k.company_id, k.created_by
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_api_key_company(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_api_key_company(text) TO gaarsi_app;

-- The webhook worker: ids of due attempts, handled each in its own company's scope.
CREATE FUNCTION gaarsi_due_webhooks(p_limit integer)
  RETURNS TABLE (id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT w.id, w.company_id FROM webhook_deliveries w
    WHERE w.status = 'PENDING' AND w.next_attempt_at <= now()
    ORDER BY w.next_attempt_at LIMIT least(p_limit, 200)
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_due_webhooks(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_due_webhooks(integer) TO gaarsi_app;

-- Down Migration
DROP FUNCTION gaarsi_due_webhooks(integer);
DROP FUNCTION gaarsi_api_key_company(text);
ALTER TABLE company_settings DROP CONSTRAINT company_settings_webhook_url_check;
-- Local receivers are not allowed by the older rule: remove them.
UPDATE company_settings SET webhook_url = NULL, webhook_secret_encrypted = NULL
  WHERE webhook_url !~ '^https://';
ALTER TABLE company_settings ADD CONSTRAINT company_settings_webhook_url_check
  CHECK (webhook_url IS NULL OR webhook_url ~ '^https://');
DROP TABLE webhook_deliveries;
DROP TABLE api_keys;
