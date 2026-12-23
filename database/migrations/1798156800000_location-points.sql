-- Up Migration
-- Live tracking (Phase 07; doc 11 "location_points"; BR-07, PRV-01 to PRV-03, FR-CUS-04).
--
-- Drivers send their position only while one of their deliveries is ACCEPTED, PICKED_UP or
-- IN_TRANSIT (checked by the service). Raw points are kept for 30 days (PRV-03), then removed by
-- gaarsi_purge_location_points(); the delivery keeps its distance and timeline.

CREATE TABLE location_points (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  delivery_id uuid NOT NULL,
  driver_id   uuid NOT NULL,
  company_id  uuid NOT NULL,
  point       geography(Point, 4326) NOT NULL,
  accuracy_m  real CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  speed       real CHECK (speed IS NULL OR speed >= 0),
  heading     real CHECK (heading IS NULL OR (heading >= 0 AND heading < 360)),
  recorded_at timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- The delivery and the driver both belong to the same company.
  CONSTRAINT location_points_delivery_fkey FOREIGN KEY (delivery_id, company_id)
    REFERENCES deliveries (id, company_id) ON DELETE RESTRICT,
  CONSTRAINT location_points_driver_fkey FOREIGN KEY (driver_id, company_id)
    REFERENCES drivers (id, company_id) ON DELETE RESTRICT
);
CREATE INDEX location_points_delivery_recorded_idx ON location_points (delivery_id, recorded_at DESC);
CREATE INDEX location_points_created_idx ON location_points (created_at);

GRANT SELECT, INSERT ON location_points TO gaarsi_app;
ALTER TABLE location_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_all ON location_points
  USING (company_id = gaarsi_current_company_id())
  WITH CHECK (company_id = gaarsi_current_company_id());

-- FR-CUS-04 / PRV-02: the latest driver position of one delivery, for its customer (who has no
-- company scope) or its company, and only while the delivery is active.
CREATE FUNCTION gaarsi_delivery_location(p_delivery uuid)
  RETURNS TABLE (status text, lat double precision, lng double precision,
                 heading real, recorded_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT d.status,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN ST_Y(lp.point::geometry) END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN ST_X(lp.point::geometry) END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN lp.heading END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN lp.recorded_at END
    FROM deliveries d
    LEFT JOIN LATERAL (
      SELECT point, heading, recorded_at FROM location_points
      WHERE delivery_id = d.id ORDER BY recorded_at DESC LIMIT 1
    ) lp ON true
    WHERE d.id = p_delivery
      AND (d.customer_id = gaarsi_current_user_id() OR d.company_id = gaarsi_current_company_id())
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_delivery_location(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_delivery_location(uuid) TO gaarsi_app;

-- PRV-03: removes raw points older than 30 days, in batches. Returns how many went.
CREATE FUNCTION gaarsi_purge_location_points(p_limit integer DEFAULT 5000)
  RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM location_points
      WHERE id IN (
        SELECT id FROM location_points
        WHERE created_at < now() - interval '30 days'
        ORDER BY created_at LIMIT p_limit
      )
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_purge_location_points(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_purge_location_points(integer) TO gaarsi_app;

-- Down Migration
DROP FUNCTION gaarsi_purge_location_points(integer);
DROP FUNCTION gaarsi_delivery_location(uuid);
DROP TABLE location_points;
