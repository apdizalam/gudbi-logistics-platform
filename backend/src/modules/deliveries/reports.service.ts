// Company dashboard and reports (Order 65: FR-CMP-02, FR-CMP-07) and the company's own audit log.
// Everything runs in the company's scope, so RLS keeps other companies' rows out.
import type pg from 'pg';
import { withScope } from '../../db/scope.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import { AUDIT_ACTIONS } from '../audit/audit.js';

/** Days are counted in Somaliland time (EAT, UTC+3), as the companies see them. */
export const TIME_ZONE = 'Africa/Mogadishu';
/** A PENDING delivery older than this needs a driver (dashboard alert). */
const UNASSIGNED_ALERT_MIN = 15;
/** An active delivery older than this is flagged as delayed. */
const DELAYED_ALERT_MIN = 120;
const MAX_RANGE_DAYS = 366;
const PAGE = 50;

export interface ReportRange {
  /** Inclusive local dates, YYYY-MM-DD. */
  from: string;
  to: string;
}

/** Text a spreadsheet would run as a formula is quoted (CSV injection, OWASP). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function checkRange(range: ReportRange): void {
  const days = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000;
  if (days < 0 || days >= MAX_RANGE_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
      {
        field: 'to',
        message: `must be on or after "from" and at most ${MAX_RANGE_DAYS} days later`,
      },
    ]);
  }
}

export function createReportsService(pool: pg.Pool) {
  const scope = (tenant: TenantContext, userId: string) => ({
    companyId: tenant.companyId,
    userId,
  });

  // The range as timestamps: local midnight of `from` to local midnight after `to`.
  const RANGE = `d.created_at >= ($2::date::timestamp AT TIME ZONE '${TIME_ZONE}')
    AND d.created_at < (($3::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}')`;

  return {
    /** FR-CMP-02: today's deliveries by status, drivers, and what needs attention. */
    dashboard: (tenant: TenantContext, userId: string) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        const { rows } = await db.query<{
          today: Record<string, number> | null;
          online: number;
          drivers: number;
          unassigned: number;
          delayed: number;
          failed_today: number;
          revenue_today: string;
          currency: string;
        }>(
          `WITH today AS (
             SELECT (date_trunc('day', now() AT TIME ZONE '${TIME_ZONE}')
                     AT TIME ZONE '${TIME_ZONE}') AS start)
           SELECT
             (SELECT json_object_agg(status, n) FROM (
                SELECT status, count(*)::int AS n FROM deliveries, today
                WHERE company_id = $1 AND created_at >= today.start GROUP BY status) s) AS today,
             (SELECT count(*)::int FROM drivers dr JOIN company_members m
                ON m.company_id = dr.company_id AND m.user_id = dr.user_id
              WHERE dr.company_id = $1 AND m.status = 'ACTIVE'
                AND dr.availability = 'ONLINE') AS online,
             (SELECT count(*)::int FROM drivers dr JOIN company_members m
                ON m.company_id = dr.company_id AND m.user_id = dr.user_id
              WHERE dr.company_id = $1 AND m.status = 'ACTIVE') AS drivers,
             (SELECT count(*)::int FROM deliveries WHERE company_id = $1 AND status = 'PENDING'
                AND created_at < now() - make_interval(mins => $2)) AS unassigned,
             (SELECT count(*)::int FROM deliveries WHERE company_id = $1
                AND status IN ('ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT')
                AND created_at < now() - make_interval(mins => $3)) AS delayed,
             (SELECT count(*)::int FROM deliveries, today WHERE company_id = $1
                AND status = 'FAILED' AND updated_at >= today.start) AS failed_today,
             (SELECT coalesce(sum(fee_amount), 0)::text FROM deliveries, today
              WHERE company_id = $1 AND status = 'DELIVERED'
                AND delivered_at >= today.start) AS revenue_today,
             (SELECT currency FROM company_settings WHERE company_id = $1) AS currency`,
          [tenant.companyId, UNASSIGNED_ALERT_MIN, DELAYED_ALERT_MIN],
        );
        const r = rows[0]!;
        const today = r.today ?? {};
        return {
          today: {
            total: Object.values(today).reduce((a, b) => a + b, 0),
            byStatus: today,
          },
          drivers: { online: r.online, total: r.drivers },
          alerts: {
            unassigned: r.unassigned,
            delayed: r.delayed,
            failedToday: r.failed_today,
          },
          revenueToday: { amount: r.revenue_today, currency: r.currency },
          thresholds: {
            unassignedMinutes: UNASSIGNED_ALERT_MIN,
            delayedMinutes: DELAYED_ALERT_MIN,
          },
        };
      }),

    /** FR-CMP-07: deliveries per day, completion rate, failure reasons, per-driver counts. */
    summary: (tenant: TenantContext, userId: string, range: ReportRange) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        checkRange(range);
        const args = [tenant.companyId, range.from, range.to];
        const perDay = await db.query<{
          date: string;
          total: number;
          delivered: number;
          failed: number;
          cancelled: number;
        }>(
          `SELECT days.day::date::text AS date,
                  count(d.id)::int AS total,
                  count(d.id) FILTER (WHERE d.status = 'DELIVERED')::int AS delivered,
                  count(d.id) FILTER (WHERE d.status = 'FAILED')::int AS failed,
                  count(d.id) FILTER (WHERE d.status = 'CANCELLED')::int AS cancelled
           FROM generate_series($2::date, $3::date, interval '1 day') AS days(day)
           LEFT JOIN deliveries d ON d.company_id = $1
             AND (d.created_at AT TIME ZONE '${TIME_ZONE}')::date = days.day::date
           GROUP BY days.day ORDER BY days.day`,
          args,
        );
        const reasons = await db.query<{ reason: string; count: number }>(
          `SELECT d.failure_reason AS reason, count(*)::int AS count FROM deliveries d
           WHERE d.company_id = $1 AND d.status = 'FAILED' AND ${RANGE}
           GROUP BY d.failure_reason ORDER BY count DESC, reason LIMIT 10`,
          args,
        );
        const drivers = await db.query<{
          driver_id: string;
          full_name: string;
          delivered: number;
          failed: number;
          total: number;
        }>(
          `SELECT dr.id AS driver_id, u.full_name,
                  count(d.id) FILTER (WHERE d.status = 'DELIVERED')::int AS delivered,
                  count(d.id) FILTER (WHERE d.status = 'FAILED')::int AS failed,
                  count(d.id)::int AS total
           FROM deliveries d JOIN drivers dr ON dr.id = d.driver_id JOIN users u ON u.id = dr.user_id
           WHERE d.company_id = $1 AND ${RANGE}
           GROUP BY dr.id, u.full_name ORDER BY delivered DESC, u.full_name`,
          args,
        );
        const totals = await db.query<{ revenue: string; currency: string }>(
          `SELECT coalesce(sum(d.fee_amount) FILTER (WHERE d.status = 'DELIVERED'), 0)::text
                    AS revenue,
                  (SELECT currency FROM company_settings WHERE company_id = $1) AS currency
           FROM deliveries d WHERE d.company_id = $1 AND ${RANGE}`,
          args,
        );
        const sum = (k: 'total' | 'delivered' | 'failed' | 'cancelled') =>
          perDay.rows.reduce((a, r) => a + r[k], 0);
        const finished = sum('delivered') + sum('failed');
        return {
          range,
          totals: {
            deliveries: sum('total'),
            delivered: sum('delivered'),
            failed: sum('failed'),
            cancelled: sum('cancelled'),
            // Of the deliveries that reached an outcome (delivered or failed); null when none did.
            completionRate: finished ? Math.round((sum('delivered') / finished) * 1000) / 10 : null,
            revenue: { amount: totals.rows[0]!.revenue, currency: totals.rows[0]!.currency },
          },
          perDay: perDay.rows,
          failureReasons: reasons.rows,
          perDriver: drivers.rows.map((r) => ({
            driverId: r.driver_id,
            fullName: r.full_name,
            delivered: r.delivered,
            failed: r.failed,
            total: r.total,
          })),
        };
      }),

    /** FR-CMP-07 CSV: one line per delivery in the range, for a spreadsheet. */
    csv: (tenant: TenantContext, userId: string, range: ReportRange) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        checkRange(range);
        const { rows } = await db.query<Record<string, unknown>>(
          `SELECT d.tracking_code, to_char(d.created_at AT TIME ZONE '${TIME_ZONE}',
                    'YYYY-MM-DD HH24:MI') AS created,
                  d.status, coalesce(cu.full_name, d.contact_name) AS customer,
                  d.pickup_text, d.dropoff_text, d.recipient_name, du.full_name AS driver,
                  d.distance_m, d.fee_amount::text AS fee, d.currency, d.failure_reason,
                  to_char(d.delivered_at AT TIME ZONE '${TIME_ZONE}', 'YYYY-MM-DD HH24:MI')
                    AS delivered, d.is_demo
           FROM deliveries d
           LEFT JOIN users cu ON cu.id = d.customer_id
           LEFT JOIN drivers dr ON dr.id = d.driver_id
           LEFT JOIN users du ON du.id = dr.user_id
           WHERE d.company_id = $1 AND ${RANGE}
           ORDER BY d.created_at LIMIT 50000`,
          [tenant.companyId, range.from, range.to],
        );
        const header = [
          'Tracking code',
          'Created',
          'Status',
          'Customer',
          'Pickup',
          'Drop-off',
          'Recipient',
          'Driver',
          'Distance (m)',
          'Fee',
          'Currency',
          'Failure reason',
          'Delivered',
          'Demo record',
        ];
        const lines = rows.map((r) =>
          Object.values(r)
            .map((v) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : v))
            .map(csvCell)
            .join(','),
        );
        // BOM so Excel reads UTF-8 (Somali names with apostrophes and accents).
        return `\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`;
      }),

    /** The company's own audit log, newest first (doc 12; Company Admins only). */
    auditLogs: (
      tenant: TenantContext,
      userId: string,
      filter: { action?: string; cursor?: string },
    ) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        let cursor: [string, string] | null = null;
        if (filter.cursor) {
          try {
            const v = JSON.parse(Buffer.from(filter.cursor, 'base64url').toString()) as unknown;
            if (Array.isArray(v) && typeof v[0] === 'string' && /^[0-9a-f-]{36}$/.test(v[1]))
              cursor = [v[0], v[1] as string];
          } catch {
            // invalid below
          }
          if (!cursor || Number.isNaN(Date.parse(cursor[0])))
            throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
              { field: 'cursor', message: 'is not a valid cursor' },
            ]);
        }
        const { rows } = await db.query<{
          id: string;
          action: string;
          created_at: Date;
          actor_role: string | null;
          actor_id: string | null;
          full_name: string | null;
          target_type: string | null;
          target_id: string | null;
          metadata: Record<string, unknown>;
        }>(
          `SELECT l.id, l.action, l.created_at, l.actor_role, u.id AS actor_id, u.full_name,
                  l.target_type, l.target_id, l.metadata
           FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_user_id
           WHERE l.company_id = $1
             AND ($2::text IS NULL OR l.action = $2 OR l.action LIKE $2 || '.%')
             AND ($3::timestamptz IS NULL OR (l.created_at, l.id) < ($3, $4::uuid))
           ORDER BY l.created_at DESC, l.id DESC LIMIT $5`,
          [
            tenant.companyId,
            filter.action ?? null,
            cursor?.[0] ?? null,
            cursor?.[1] ?? null,
            PAGE + 1,
          ],
        );
        const page = rows.slice(0, PAGE);
        const last = page[page.length - 1];
        return {
          // IP addresses stay with the platform's Super Admins.
          data: page.map((r) => ({
            id: r.id,
            action: r.action,
            createdAt: r.created_at.toISOString(),
            actorRole: r.actor_role,
            actor: r.actor_id ? { id: r.actor_id, fullName: r.full_name ?? '' } : null,
            targetType: r.target_type,
            targetId: r.target_id,
            metadata: r.metadata,
          })),
          nextCursor:
            rows.length > PAGE && last
              ? Buffer.from(JSON.stringify([last.created_at.toISOString(), last.id])).toString(
                  'base64url',
                )
              : null,
          actions: AUDIT_ACTIONS,
        };
      }),
  };
}

export type ReportsService = ReturnType<typeof createReportsService>;
