-- Up Migration
-- Super Admin tools (task 58: FR-ADM-05, 07, 08).
--
-- platform_config (doc 11): one row per setting, value as JSON. The backend validates each key
-- and its value; the database keeps who changed it and when. A platform table, not a tenant one,
-- so no Row-Level Security; only the /admin API (SUPER_ADMIN) writes it.
CREATE TABLE platform_config (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$'),
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON platform_config TO gaarsi_app;

-- FR-ADM-05: platform users with their company memberships. Like gaarsi_admin_companies(), a
-- read-only SECURITY DEFINER function, so the app role gets no general way around the
-- membership and company policies. Called only behind the SUPER_ADMIN guard.
CREATE FUNCTION gaarsi_admin_users(p_id uuid, p_query text, p_role text, p_status text)
  RETURNS json
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT coalesce(json_agg(row_to_json(r) ORDER BY r."createdAt" DESC), '[]')
    FROM (
      SELECT u.id, u.full_name AS "fullName", u.phone, u.email,
             u.platform_role AS "platformRole", u.status,
             u.must_change_password AS "mustChangePassword",
             u.created_at AS "createdAt",
             coalesce(ms.list, '[]') AS memberships,
             (SELECT max(l.created_at) FROM audit_logs l
               WHERE l.actor_user_id = u.id AND l.action = 'auth.login') AS "lastSignInAt"
      FROM users u
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object(
                 'companyId', c.id, 'companyName', c.name, 'companyStatus', c.status,
                 'role', m.role, 'status', m.status) ORDER BY m.created_at) AS list,
               array_agg(m.role) FILTER (WHERE m.status = 'ACTIVE') AS roles
        FROM company_members m JOIN companies c ON c.id = m.company_id
        WHERE m.user_id = u.id
      ) ms ON true
      WHERE (p_id IS NULL OR u.id = p_id)
        AND (p_status IS NULL OR u.status = p_status)
        AND (p_role IS NULL
             OR u.platform_role = p_role
             OR p_role = ANY (coalesce(ms.roles, '{}')))
        AND (p_query IS NULL
             OR u.full_name ILIKE '%' || p_query || '%'
             OR u.phone ILIKE '%' || p_query || '%'
             OR u.email ILIKE '%' || p_query || '%')
      ORDER BY u.created_at DESC
      LIMIT 200
    ) r
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_admin_users(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_admin_users(uuid, text, text, text) TO gaarsi_app;

-- FR-ADM-08: the whole audit log with filters, newest first, a page at a time (keyset on
-- created_at, id). Read-only, like the functions above; tenants still see only their own entries.
CREATE FUNCTION gaarsi_admin_audit_logs(
  p_action text, p_actor text, p_company uuid, p_from timestamptz, p_to timestamptz,
  p_before_at timestamptz, p_before_id uuid, p_limit integer)
  RETURNS json
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT coalesce(json_agg(row_to_json(r) ORDER BY r."createdAt" DESC, r.id DESC), '[]')
    FROM (
      SELECT l.id, l.action, l.created_at AS "createdAt", l.actor_role AS "actorRole",
             CASE WHEN a.id IS NULL THEN NULL
                  ELSE json_build_object('id', a.id, 'fullName', a.full_name, 'phone', a.phone)
             END AS actor,
             CASE WHEN c.id IS NULL THEN NULL
                  ELSE json_build_object('id', c.id, 'name', c.name)
             END AS company,
             l.target_type AS "targetType", l.target_id AS "targetId", l.metadata,
             host(l.ip) AS ip
      FROM audit_logs l
      LEFT JOIN users a ON a.id = l.actor_user_id
      LEFT JOIN companies c ON c.id = l.company_id
      WHERE (p_action IS NULL OR l.action = p_action OR l.action LIKE p_action || '.%')
        AND (p_actor IS NULL OR a.full_name ILIKE '%' || p_actor || '%'
             OR a.phone ILIKE '%' || p_actor || '%')
        AND (p_company IS NULL OR l.company_id = p_company)
        AND (p_from IS NULL OR l.created_at >= p_from)
        AND (p_to IS NULL OR l.created_at < p_to)
        AND (p_before_at IS NULL OR (l.created_at, l.id) < (p_before_at, p_before_id))
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT least(greatest(p_limit, 1), 100)
    ) r
  $$;
REVOKE EXECUTE ON FUNCTION gaarsi_admin_audit_logs(text, text, uuid, timestamptz, timestamptz,
  timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gaarsi_admin_audit_logs(text, text, uuid, timestamptz, timestamptz,
  timestamptz, uuid, integer) TO gaarsi_app;

-- Down Migration
DROP FUNCTION gaarsi_admin_audit_logs(text, text, uuid, timestamptz, timestamptz, timestamptz,
  uuid, integer);
DROP FUNCTION gaarsi_admin_users(uuid, text, text, text);
DROP TABLE platform_config;
