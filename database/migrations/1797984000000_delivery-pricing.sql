-- Up Migration
-- Pricing and creation support (tasks 61, 62).

-- A delivery a company enters for someone without the app (phone call, walk-in): who to call.
-- App customers have customer_id instead; one of the two is always there.
ALTER TABLE deliveries
  ADD COLUMN contact_name  text CHECK (contact_name IS NULL OR char_length(btrim(contact_name)) BETWEEN 2 AND 120),
  ADD COLUMN contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT deliveries_has_customer CHECK (
    customer_id IS NOT NULL OR (contact_name IS NOT NULL AND contact_phone IS NOT NULL));

-- FR-CUS-01: the companies a customer may send with. Customers have no company scope, so this
-- read-only SECURITY DEFINER function returns only what the choice needs, for ACTIVE companies.
CREATE FUNCTION gaarsi_available_companies()
  RETURNS TABLE (id uuid, name text, open_pool boolean)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT c.id, c.name, s.open_pool_enabled
    FROM companies c JOIN company_settings s ON s.company_id = c.id
    WHERE c.status = 'ACTIVE'
    ORDER BY c.name
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_available_companies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_available_companies() TO gaarsi_app;

-- BR-08: a company's prices, for a quote or a new delivery. Nothing for a company that is not
-- ACTIVE (BR-10).
CREATE FUNCTION gaarsi_company_pricing(p_company uuid)
  RETURNS TABLE (base_fee numeric, per_km_fee numeric, currency text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT s.base_fee, s.per_km_fee, s.currency::text
    FROM companies c JOIN company_settings s ON s.company_id = c.id
    WHERE c.id = p_company AND c.status = 'ACTIVE'
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_company_pricing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_company_pricing(uuid) TO gaarsi_app;

-- The company name and assigned driver of one delivery, for whoever may see that delivery:
-- its customer (who cannot read companies or drivers under RLS) or its own company. Nothing for
-- anyone else.
CREATE FUNCTION gaarsi_delivery_people(p_delivery uuid)
  RETURNS TABLE (company_name text, driver_id uuid, driver_user_id uuid, driver_name text,
                 driver_phone text, vehicle_type text, plate_number text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT c.name, dr.id, du.id, du.full_name, du.phone, dr.vehicle_type, dr.plate_number
    FROM deliveries d
    JOIN companies c ON c.id = d.company_id
    LEFT JOIN drivers dr ON dr.id = d.driver_id
    LEFT JOIN users du ON du.id = dr.user_id
    WHERE d.id = p_delivery
      AND (d.customer_id = gaarsi_current_user_id() OR d.company_id = gaarsi_current_company_id())
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_delivery_people(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_delivery_people(uuid) TO gaarsi_app;

-- BR-05: assignments past their company's acceptance timeout, for the timeout job (task 67).
-- Ids only; each is then handled in its own company's scope.
CREATE FUNCTION gaarsi_expired_assignments()
  RETURNS TABLE (id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT d.id, d.company_id
    FROM deliveries d JOIN company_settings s ON s.company_id = d.company_id
    WHERE d.status = 'ASSIGNED'
      AND d.assigned_at < now() - make_interval(mins => s.assignment_timeout_min)
    ORDER BY d.assigned_at
    LIMIT 200
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_expired_assignments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_expired_assignments() TO gaarsi_app;
CREATE INDEX deliveries_assigned_idx ON deliveries (assigned_at) WHERE status = 'ASSIGNED';

-- Down Migration
DROP INDEX deliveries_assigned_idx;
DROP FUNCTION gaarsi_expired_assignments();
DROP FUNCTION gaarsi_delivery_people(uuid);
DROP FUNCTION gaarsi_company_pricing(uuid);
DROP FUNCTION gaarsi_available_companies();
ALTER TABLE deliveries
  DROP CONSTRAINT deliveries_has_customer,
  DROP COLUMN contact_phone,
  DROP COLUMN contact_name;
