// Live tracking (Phase 07): driver location ingest (BR-07, PRV-01, PERF-03), what customers and
// companies may see of it (FR-CUS-04, FR-CMP-06, PRV-02) and the retention (PRV-03).
//
// Storage (task 135): every accepted fix updates the driver's single latest record and goes
// out live; location_points keeps at most one history point per interval, removed by purge()
// after the retention period.
import { EventEmitter } from 'node:events';
import type pg from 'pg';
import { withScope } from '../../db/scope.js';
import { notFound } from '../../policies/index.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import type { LocationInput } from './tracking.schemas.js';

/** BR-07: the statuses during which the driver's position is shared. */
export const SHARING = ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] as const;

/** PERF-03 asks for 5–10 s; anything faster than this is dropped to protect the server. */
export const MIN_INTERVAL_MS = 2_000;

/** A fix older than this, or this far in the future, is refused. */
const MAX_AGE_MS = 10 * 60_000;
const MAX_SKEW_MS = 60_000;

/** A stored position, as the real-time layer broadcasts it. */
export interface LocationUpdate {
  deliveryId: string;
  companyId: string;
  driverId: string;
  lat: number;
  lng: number;
  heading: number | null;
  recordedAt: string;
}

export interface DeliveryLocation {
  deliveryId: string;
  status: string;
  /** Null when the delivery is not active (PRV-02) or no position has arrived yet. */
  location: { lat: number; lng: number; heading: number | null; recordedAt: string } | null;
}

export interface LiveDriver {
  id: string;
  fullName: string;
  vehicleType: string;
  plateNumber: string | null;
  availability: 'ONLINE' | 'OFFLINE';
  location: { lat: number; lng: number; recordedAt: string } | null;
  activeDeliveries: number;
}

export interface LiveDelivery {
  id: string;
  trackingCode: string;
  status: string;
  driverId: string | null;
  pickup: { lat: number; lng: number; text: string };
  dropoff: { lat: number; lng: number; text: string };
  createdAt: string;
  isDemo: boolean;
}

const tooFrequent = () =>
  new AppError(429, 'LOCATION_TOO_FREQUENT', 'Location updates are coming too fast');

export interface TrackingOptions {
  clock?: () => number;
  /** At most one history point per delivery in this many seconds (default 60). */
  historyIntervalS?: number;
  /** History points older than this are removed by purge() (default 24, at most 720). */
  retentionHours?: number;
}

export function createTrackingService(pool: pg.Pool, options: TrackingOptions = {}) {
  const clock = options.clock ?? Date.now;
  const historyIntervalS = options.historyIntervalS ?? 60;
  const retentionHours = options.retentionHours ?? 24;
  const bus = new EventEmitter();
  bus.setMaxListeners(50);
  const lastAccepted = new Map<string, number>();

  return {
    onLocation(listener: (update: LocationUpdate) => void) {
      bus.on('location', listener);
      return () => bus.off('location', listener);
    },

    /**
     * Stores the driver's position for one of their active deliveries. Refused (409
     * NO_ACTIVE_DELIVERY) unless the delivery is the driver's own and ACCEPTED, PICKED_UP or
     * IN_TRANSIT, and the driver is online (BR-07, PRV-01).
     */
    async ingest(
      tenant: TenantContext,
      userId: string,
      input: LocationInput,
    ): Promise<LocationUpdate> {
      const now = clock();
      const recorded = input.recordedAt ? Date.parse(input.recordedAt) : now;
      if (recorded > now + MAX_SKEW_MS || recorded < now - MAX_AGE_MS)
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
          { field: 'recordedAt', message: 'must be within the last 10 minutes' },
        ]);
      const update = await withScope(pool, { companyId: tenant.companyId, userId }, async (db) => {
        const { rows } = await db.query<{
          driver_id: string;
          availability: string;
          status: string;
          last_at: Date | null;
          last_delivery: string | null;
        }>(
          `SELECT dr.id AS driver_id, dr.availability, d.status,
                  dr.last_location_at AS last_at, dr.last_location_delivery_id AS last_delivery
             FROM drivers dr
             JOIN company_members m ON m.company_id = dr.company_id AND m.user_id = dr.user_id
             LEFT JOIN deliveries d ON d.id = $2 AND d.driver_id = dr.id
            WHERE dr.user_id = $1 AND m.status = 'ACTIVE'`,
          [userId, input.deliveryId],
        );
        const row = rows[0];
        if (!row) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        if (!row.status) throw notFound();
        if (!(SHARING as readonly string[]).includes(row.status) || row.availability !== 'ONLINE')
          throw new AppError(
            409,
            'NO_ACTIVE_DELIVERY',
            'Location is shared only while you are online with an accepted delivery',
          );
        const last = lastAccepted.get(row.driver_id);
        if (last !== undefined && now - last < MIN_INTERVAL_MS) throw tooFrequent();
        // A fix older than the one already stored for this delivery arrived late: it would move
        // the driver backwards, so it is refused.
        if (
          row.last_delivery === input.deliveryId &&
          row.last_at &&
          recorded <= row.last_at.getTime()
        )
          throw new AppError(409, 'LOCATION_OUT_OF_ORDER', 'A newer position is already stored');
        lastAccepted.set(row.driver_id, now);
        const at = new Date(recorded).toISOString();
        // The driver's one latest record: read by the customer, the fleet map and assignment.
        await db.query(
          `UPDATE drivers
              SET last_location = ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography,
                  last_location_at = $3, last_location_delivery_id = $4,
                  last_heading = $5, last_speed = $6, last_accuracy_m = $7
            WHERE id = $8 AND (last_location_at IS NULL OR last_location_at <= $3)`,
          [
            input.lat,
            input.lng,
            at,
            input.deliveryId,
            input.heading ?? null,
            input.speed ?? null,
            input.accuracy ?? null,
            row.driver_id,
          ],
        );
        // History: at most one point per interval for this delivery.
        await db.query(
          `INSERT INTO location_points (delivery_id, driver_id, company_id, point, accuracy_m, speed,
                                        heading, recorded_at)
           SELECT $1, $2, $3, ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography, $6, $7, $8, $9
            WHERE NOT EXISTS (
              SELECT 1 FROM location_points
               WHERE delivery_id = $1
                 AND recorded_at > $9::timestamptz - make_interval(secs => $10))`,
          [
            input.deliveryId,
            row.driver_id,
            tenant.companyId,
            input.lat,
            input.lng,
            input.accuracy ?? null,
            input.speed ?? null,
            input.heading ?? null,
            at,
            historyIntervalS,
          ],
        );
        return {
          deliveryId: input.deliveryId,
          companyId: tenant.companyId,
          driverId: row.driver_id,
          lat: input.lat,
          lng: input.lng,
          heading: input.heading ?? null,
          recordedAt: at,
        };
      });
      // Announced only after the commit.
      bus.emit('location', update);
      return update;
    },

    /**
     * FR-CUS-04 / PRV-02: the driver's latest position for a delivery the caller may already
     * read (the route checks that first). Null outside the sharing statuses.
     */
    async latest(
      scope: { companyId?: string; userId: string },
      deliveryId: string,
    ): Promise<DeliveryLocation> {
      return withScope(pool, scope, async (db) => {
        const { rows } = await db.query<{
          status: string;
          lat: number | null;
          lng: number | null;
          heading: number | null;
          recorded_at: Date | null;
        }>(`SELECT * FROM gudbi_delivery_location($1)`, [deliveryId]);
        const r = rows[0];
        if (!r) throw notFound();
        return {
          deliveryId,
          status: r.status,
          location:
            r.lat === null || r.lng === null || !r.recorded_at
              ? null
              : {
                  lat: r.lat,
                  lng: r.lng,
                  heading: r.heading,
                  recordedAt: r.recorded_at.toISOString(),
                },
        };
      });
    },

    /** FR-CMP-06: the company's drivers and active deliveries for the live map. */
    async live(
      tenant: TenantContext,
      userId: string,
    ): Promise<{
      drivers: LiveDriver[];
      deliveries: LiveDelivery[];
      at: string;
    }> {
      return withScope(pool, { companyId: tenant.companyId, userId }, async (db) => {
        const drivers = await db.query<{
          id: string;
          full_name: string;
          vehicle_type: string;
          plate_number: string | null;
          availability: 'ONLINE' | 'OFFLINE';
          lat: number | null;
          lng: number | null;
          last_location_at: Date | null;
          active: number;
        }>(
          `SELECT dr.id, u.full_name, dr.vehicle_type, dr.plate_number, dr.availability,
                  ST_Y(dr.last_location::geometry) AS lat, ST_X(dr.last_location::geometry) AS lng,
                  dr.last_location_at,
                  (SELECT count(*)::int FROM deliveries d
                    WHERE d.driver_id = dr.id
                      AND d.status IN ('ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT')) AS active
             FROM drivers dr
             JOIN users u ON u.id = dr.user_id
             JOIN company_members m ON m.company_id = dr.company_id AND m.user_id = dr.user_id
            WHERE m.status = 'ACTIVE'
            ORDER BY dr.availability DESC, u.full_name`,
        );
        const deliveries = await db.query<{
          id: string;
          tracking_code: string;
          status: string;
          driver_id: string | null;
          plat: number;
          plng: number;
          pickup_text: string;
          dlat: number;
          dlng: number;
          dropoff_text: string;
          created_at: Date;
          is_demo: boolean;
        }>(
          `SELECT id, tracking_code, status, driver_id,
                  ST_Y(pickup_point::geometry) AS plat, ST_X(pickup_point::geometry) AS plng,
                  pickup_text,
                  ST_Y(dropoff_point::geometry) AS dlat, ST_X(dropoff_point::geometry) AS dlng,
                  dropoff_text, created_at, is_demo
             FROM deliveries
            WHERE status IN ('PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT')
            ORDER BY created_at
            LIMIT 500`,
        );
        return {
          at: new Date(clock()).toISOString(),
          drivers: drivers.rows.map((d) => ({
            id: d.id,
            fullName: d.full_name,
            vehicleType: d.vehicle_type,
            plateNumber: d.plate_number,
            availability: d.availability,
            // Only online drivers are placed on the map (PRV-01: no tracking off duty).
            location:
              d.availability === 'ONLINE' && d.lat !== null && d.lng !== null && d.last_location_at
                ? { lat: d.lat, lng: d.lng, recordedAt: d.last_location_at.toISOString() }
                : null,
            activeDeliveries: d.active,
          })),
          deliveries: deliveries.rows.map((d) => ({
            id: d.id,
            trackingCode: d.tracking_code,
            status: d.status,
            driverId: d.driver_id,
            pickup: { lat: d.plat, lng: d.plng, text: d.pickup_text },
            dropoff: { lat: d.dlat, lng: d.dlng, text: d.dropoff_text },
            createdAt: d.created_at.toISOString(),
            isDemo: d.is_demo,
          })),
        };
      });
    },

    /** PRV-03: removes history points older than the retention period. */
    async purge(): Promise<number> {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT gudbi_purge_location_points(make_interval(hours => $1)) AS n`,
        [retentionHours],
      );
      return rows[0]?.n ?? 0;
    },

    /** Forgets the throttle state (tests). */
    resetThrottle() {
      lastAccepted.clear();
    },
  };
}

export type TrackingService = ReturnType<typeof createTrackingService>;
