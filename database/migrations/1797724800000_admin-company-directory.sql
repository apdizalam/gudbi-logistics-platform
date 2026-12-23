-- Up Migration
-- FR-ADM-02: the Super Admin's list of companies. Like gaarsi_platform_stats(), a SECURITY
-- DEFINER function returns exactly what the list needs, so the app role never gets a general
-- way around Row-Level Security. One company's details and status changes run in that company's
-- own scope (app.company_id), under the ordinary tenant policies. The backend calls this only
-- behind the SUPER_ADMIN guard on /api/v1/admin.
CREATE FUNCTION gaarsi_admin_companies(p_status text, p_query text) RETURNS json
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT coalesce(json_agg(row_to_json(r) ORDER BY r.pending DESC, r.queue_at, r.name), '[]')
    FROM (
      SELECT c.id, c.name, c.slug, c.status, c.status_reason AS "statusReason",
             c.contact_phone AS "contactPhone", c.contact_email AS "contactEmail",
             c.created_at AS "createdAt", c.approved_at AS "approvedAt",
             a.admin, coalesce(n.drivers, 0) AS drivers, coalesce(n.staff, 0) AS staff,
             c.status = 'PENDING' AS pending,
             -- Applications oldest first (a queue); the rest by name.
             CASE WHEN c.status = 'PENDING' THEN c.created_at END AS queue_at
      FROM companies c
      LEFT JOIN LATERAL (
        SELECT json_build_object('fullName', u.full_name, 'phone', u.phone) AS admin
        FROM company_members m JOIN users u ON u.id = m.user_id
        WHERE m.company_id = c.id AND m.role = 'COMPANY_ADMIN'
        ORDER BY m.created_at LIMIT 1
      ) a ON true
      LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE m.role = 'DRIVER' AND m.status = 'ACTIVE')::int AS drivers,
               count(*) FILTER (WHERE m.role <> 'DRIVER' AND m.status = 'ACTIVE')::int AS staff
        FROM company_members m WHERE m.company_id = c.id
      ) n ON true
      WHERE (p_status IS NULL OR c.status = p_status)
        AND (p_query IS NULL
             OR c.name ILIKE '%' || p_query || '%'
             OR c.slug ILIKE '%' || p_query || '%'
             OR c.contact_phone ILIKE '%' || p_query || '%'
             OR (a.admin ->> 'phone') ILIKE '%' || p_query || '%'
             OR (a.admin ->> 'fullName') ILIKE '%' || p_query || '%')
      ORDER BY pending DESC, queue_at, c.name
      LIMIT 500
    ) r
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_admin_companies(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_admin_companies(text, text) TO gaarsi_app;

-- Down Migration
DROP FUNCTION gaarsi_admin_companies(text, text);
