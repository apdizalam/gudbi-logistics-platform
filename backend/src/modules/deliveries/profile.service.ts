// The driver's own record (FR-DRV-02, FR-DRV-03) and the customer's saved places (FR-CUS-09).
import type pg from 'pg';
import { withScope } from '../../db/scope.js';
import { notFound } from '../../policies/index.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import type { SavePlaceInput } from './deliveries.schemas.js';

export interface DriverSelf {
  id: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  plateNumber: string | null;
  availability: 'ONLINE' | 'OFFLINE';
  companyName: string;
  activeDeliveries: number;
  deliveredToday: number;
}

export function createProfileService(pool: pg.Pool) {
  async function driverSelf(db: pg.PoolClient, userId: string): Promise<DriverSelf> {
    const { rows } = await db.query<{
      id: string;
      full_name: string;
      phone: string;
      vehicle_type: string;
      plate_number: string | null;
      availability: 'ONLINE' | 'OFFLINE';
      company_name: string;
      active: number;
      today: number;
    }>(
      `SELECT dr.id, u.full_name, u.phone, dr.vehicle_type, dr.plate_number, dr.availability,
              c.name AS company_name,
              (SELECT count(*)::int FROM deliveries d WHERE d.driver_id = dr.id
                 AND d.status IN ('ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT')) AS active,
              (SELECT count(*)::int FROM deliveries d WHERE d.driver_id = dr.id
                 AND d.status = 'DELIVERED'
                 AND d.delivered_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Mogadishu')
                                        AT TIME ZONE 'Africa/Mogadishu') AS today
       FROM drivers dr JOIN users u ON u.id = dr.user_id JOIN companies c ON c.id = dr.company_id
       WHERE dr.user_id = $1`,
      [userId],
    );
    const r = rows[0];
    if (!r) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      vehicleType: r.vehicle_type,
      plateNumber: r.plate_number,
      availability: r.availability,
      companyName: r.company_name,
      activeDeliveries: r.active,
      deliveredToday: r.today,
    };
  }

  const driverScope = (tenant: TenantContext, userId: string) => ({
    companyId: tenant.companyId,
    userId,
  });

  return {
    driverMe: (tenant: TenantContext, userId: string) =>
      withScope(pool, driverScope(tenant, userId), (db) => driverSelf(db, userId)),

    /** FR-DRV-02: the driver changes their vehicle; name and phone are the company's to change. */
    updateDriverMe: (
      tenant: TenantContext,
      userId: string,
      input: { vehicleType: string; plateNumber: string | null },
    ) =>
      withScope(pool, driverScope(tenant, userId), async (db) => {
        await db.query(
          `UPDATE drivers SET vehicle_type = $2, plate_number = $3 WHERE user_id = $1`,
          [userId, input.vehicleType, input.plateNumber],
        );
        return driverSelf(db, userId);
      }),

    /** FR-DRV-03: online or offline. GPS sharing stops while offline (BR-07, Phase 07). */
    setAvailability: (tenant: TenantContext, userId: string, availability: 'ONLINE' | 'OFFLINE') =>
      withScope(pool, driverScope(tenant, userId), async (db) => {
        const { rowCount } = await db.query(
          `UPDATE drivers SET availability = $2 WHERE user_id = $1`,
          [userId, availability],
        );
        if (!rowCount)
          throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        return driverSelf(db, userId);
      }),

    places: (userId: string) =>
      withScope(pool, { userId }, async (db) => {
        const { rows } = await db.query<PlaceRow>(`${PLACE_SELECT} ORDER BY label`);
        return rows.map(place);
      }),

    savePlace: (userId: string, input: SavePlaceInput) =>
      withScope(pool, { userId }, async (db) => {
        const { rows: count } = await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM saved_places`,
        );
        if (count[0]!.n >= 20)
          throw new AppError(409, 'TOO_MANY_PLACES', 'You can save up to 20 places');
        try {
          const { rows } = await db.query<{ id: string }>(
            `INSERT INTO saved_places (user_id, label, point, address_text, landmark)
             VALUES ($1, $2, ST_MakePoint($3, $4)::geography, $5, $6) RETURNING id`,
            [
              userId,
              input.label,
              input.lng,
              input.lat,
              input.addressText ?? input.landmark ?? input.label,
              input.landmark,
            ],
          );
          const { rows: saved } = await db.query<PlaceRow>(`${PLACE_SELECT} WHERE id = $1`, [
            rows[0]!.id,
          ]);
          return place(saved[0]!);
        } catch (err) {
          if ((err as { code?: string }).code === '23505')
            throw new AppError(409, 'PLACE_EXISTS', 'You already have a place with this name');
          throw err;
        }
      }),

    deletePlace: (userId: string, id: string) =>
      withScope(pool, { userId }, async (db) => {
        const { rowCount } = await db.query(`DELETE FROM saved_places WHERE id = $1`, [id]);
        if (!rowCount) throw notFound();
      }),
  };
}

const PLACE_SELECT = `SELECT id, label, address_text, landmark,
  ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng FROM saved_places`;

interface PlaceRow {
  id: string;
  label: string;
  address_text: string;
  landmark: string | null;
  lat: number;
  lng: number;
}

const place = (r: PlaceRow) => ({
  id: r.id,
  label: r.label,
  addressText: r.address_text,
  landmark: r.landmark,
  lat: r.lat,
  lng: r.lng,
});

export type ProfileService = ReturnType<typeof createProfileService>;
