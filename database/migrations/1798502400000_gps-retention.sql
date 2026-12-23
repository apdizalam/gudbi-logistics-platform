-- Up Migration
-- GPS storage for the free-tier demo (task 135, owner decision 2026-12-20).
--
-- * Live positions still arrive every 5 s and go out over Socket.IO straight away.
-- * The latest position is kept once per driver, on the drivers row (it already held the
--   position; this adds the delivery it was sent for and the heading, speed and accuracy).
-- * location_points keeps a history sample at most once per interval (60 s by default, chosen
--   by the backend), and the backend removes history older than its retention setting
--   (24 hours for the demo). Deliveries, their events, proof of delivery and audit logs are
--   not touched.

ALTER TABLE drivers
  ADD COLUMN last_location_delivery_id uuid,
  ADD COLUMN last_heading real CHECK (last_heading IS NULL OR (last_heading >= 0 AND last_heading < 360)),
  ADD COLUMN last_speed real CHECK (last_speed IS NULL OR last_speed >= 0),
  ADD COLUMN last_accuracy_m real CHECK (last_accuracy_m IS NULL OR last_accuracy_m >= 0),
  -- The delivery belongs to the driver's company (PostgreSQL 15+: only this column is cleared).
  ADD CONSTRAINT drivers_last_location_delivery_fkey
    FOREIGN KEY (last_location_delivery_id, company_id) REFERENCES deliveries (id, company_id)
    ON DELETE SET NULL (last_location_delivery_id);

-- The latest stored point of each driver becomes their latest record.
UPDATE drivers dr
   SET last_location = lp.point,
       last_location_at = lp.recorded_at,
       last_location_delivery_id = lp.delivery_id,
       last_heading = lp.heading,
       last_speed = lp.speed,
       last_accuracy_m = lp.accuracy_m
  FROM (SELECT DISTINCT ON (driver_id) driver_id, delivery_id, point, heading, speed, accuracy_m,
               recorded_at
          FROM location_points
         ORDER BY driver_id, recorded_at DESC) lp
 WHERE lp.driver_id = dr.id
   AND (dr.last_location_at IS NULL OR dr.last_location_at <= lp.recorded_at);

-- FR-CUS-04 / PRV-02: the driver's latest position for one delivery, read from the driver's
-- latest record when it was sent for this delivery, and only while the delivery is active.
CREATE OR REPLACE FUNCTION gudbi_delivery_location(p_delivery uuid)
  RETURNS TABLE (status text, lat double precision, lng double precision,
                 heading real, recorded_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT d.status,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN ST_Y(dr.last_location::geometry) END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN ST_X(dr.last_location::geometry) END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN dr.last_heading END,
           CASE WHEN d.status IN ('ACCEPTED', 'PICKED_UP', 'IN_TRANSIT') THEN dr.last_location_at END
    FROM deliveries d
    LEFT JOIN drivers dr ON dr.id = d.driver_id AND dr.last_location_delivery_id = d.id
    WHERE d.id = p_delivery
      AND (d.customer_id = gudbi_current_user_id() OR d.company_id = gudbi_current_company_id())
  $$;

-- PRV-03: removes history points older than the given age, in batches. Returns how many went.
-- The age comes from the backend's LOCATION_RETENTION_HOURS (at least 1 hour, at most 30 days).
DROP FUNCTION gudbi_purge_location_points(integer);
CREATE FUNCTION gudbi_purge_location_points(p_older_than interval, p_limit integer DEFAULT 5000)
  RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
  DECLARE
    n integer;
  BEGIN
    IF p_older_than IS NULL OR p_older_than < interval '1 hour' OR p_older_than > interval '30 days' THEN
      RAISE EXCEPTION 'retention must be between 1 hour and 30 days' USING ERRCODE = '22023';
    END IF;
    WITH gone AS (
      DELETE FROM location_points
      WHERE id IN (
        SELECT id FROM location_points
        WHERE created_at < now() - p_older_than
        ORDER BY created_at LIMIT p_limit
      )
      RETURNING 1
    )
    SELECT count(*)::integer INTO n FROM gone;
    RETURN n;
  END
  $$;
REVOKE EXECUTE ON FUNCTION gudbi_purge_location_points(interval, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gudbi_purge_location_points(interval, integer) TO gudbi_app;

-- Down Migration
DROP FUNCTION gudbi_purge_location_points(interval, integer);
CREATE FUNCTION gudbi_purge_location_points(p_limit integer DEFAULT 5000)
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
REVOKE EXECUTE ON FUNCTION gudbi_purge_location_points(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gudbi_purge_location_points(integer) TO gudbi_app;

CREATE OR REPLACE FUNCTION gudbi_delivery_location(p_delivery uuid)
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
      AND (d.customer_id = gudbi_current_user_id() OR d.company_id = gudbi_current_company_id())
  $$;

ALTER TABLE drivers
  DROP CONSTRAINT drivers_last_location_delivery_fkey,
  DROP COLUMN last_accuracy_m,
  DROP COLUMN last_speed,
  DROP COLUMN last_heading,
  DROP COLUMN last_location_delivery_id;
