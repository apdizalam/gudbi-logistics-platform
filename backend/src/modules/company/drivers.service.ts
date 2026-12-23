import type pg from 'pg';
import type { TenantContext } from '../../types/request.js';
import { setScope, withScope } from '../../db/scope.js';
import { recordAudit } from '../audit/audit.js';
import { notFound } from '../../policies/index.js';
import type { CreateDriverInput, UpdateDriverInput } from './drivers.schemas.js';

import {
  createAccountWithTemporaryPassword,
  endAllSessions,
  TEMPORARY_PASSWORD_DAYS,
} from './accounts.js';

export { TEMPORARY_PASSWORD_DAYS };

export interface DriverView {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  plateNumber: string | null;
  availability: string;
  membershipStatus: string;
  /** Still using the temporary password (has not logged in and set their own yet). */
  awaitingFirstLogin: boolean;
}

const DRIVER_SELECT = `
  SELECT d.id, d.user_id, u.full_name, u.phone, d.vehicle_type, d.plate_number, d.availability,
         m.status AS membership_status, u.must_change_password
  FROM drivers d
  JOIN users u ON u.id = d.user_id
  JOIN company_members m ON m.company_id = d.company_id AND m.user_id = d.user_id`;

const toView = (r: Record<string, unknown>): DriverView => ({
  id: r.id as string,
  userId: r.user_id as string,
  fullName: r.full_name as string,
  phone: r.phone as string,
  vehicleType: r.vehicle_type as string,
  plateNumber: (r.plate_number as string | null) ?? null,
  availability: r.availability as string,
  membershipStatus: r.membership_status as string,
  awaitingFirstLogin: r.must_change_password as boolean,
});

export function createDriversService(pool: pg.Pool) {
  return {
    /** The tenant's drivers only. */
    async list(tenant: TenantContext): Promise<DriverView[]> {
      const { rows } = await withScope(pool, { companyId: tenant.companyId }, (c) =>
        c.query(`${DRIVER_SELECT} WHERE d.company_id = $1 ORDER BY d.created_at`, [
          tenant.companyId,
        ]),
      );
      return rows.map(toView);
    },

    /**
     * FR-AUTH-03: a Company Admin creates a driver in their own company. The driver gets a
     * temporary password, shown once to the admin, that must be replaced on first login.
     */
    async create(
      tenant: TenantContext,
      actorUserId: string,
      input: CreateDriverInput,
      ctx: { ip?: string } = {},
    ) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await setScope(client, { companyId: tenant.companyId, userId: actorUserId });
        const { userId, temporaryPassword, expiresAt } = await createAccountWithTemporaryPassword(
          client,
          input,
        );
        await client.query(
          `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'DRIVER')`,
          [tenant.companyId, userId],
        );
        const { rows: driverRows } = await client.query<{ id: string }>(
          `INSERT INTO drivers (company_id, user_id, vehicle_type, plate_number)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [tenant.companyId, userId, input.vehicleType, input.plateNumber ?? null],
        );
        await recordAudit(client, {
          action: 'driver.created',
          actor: { userId: actorUserId, role: tenant.role },
          companyId: tenant.companyId,
          target: { type: 'driver', id: driverRows[0]!.id },
          ip: ctx.ip ?? null,
        });
        const { rows } = await client.query(`${DRIVER_SELECT} WHERE d.id = $1`, [
          driverRows[0]!.id,
        ]);
        await client.query('COMMIT');
        return {
          driver: toView(rows[0]),
          // Shown once. Only its hash is stored.
          temporaryPassword,
          temporaryPasswordExpiresAt: expiresAt.toISOString(),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    /**
     * FR-CMP-04: a Company Admin edits or deactivates one of their own drivers. Another
     * company's driver is invisible (Row-Level Security), so it is a 404 like a missing one.
     * Deactivating disables the membership, sets the driver offline and ends their sessions
     * (refresh tokens revoked, access tokens invalidated); their account and history stay.
     */
    async update(
      tenant: TenantContext,
      actorUserId: string,
      driverId: string,
      input: UpdateDriverInput,
      ctx: { ip?: string } = {},
    ): Promise<DriverView> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await setScope(client, { companyId: tenant.companyId, userId: actorUserId });
        const found = await client.query(`${DRIVER_SELECT} WHERE d.id = $1 FOR UPDATE OF d`, [
          driverId,
        ]);
        const before = found.rows[0];
        if (!before) throw notFound();
        const userId = before.user_id as string;
        const audit = (
          action: 'driver.updated' | 'driver.deactivated' | 'driver.reactivated',
          metadata?: Record<string, unknown>,
        ) =>
          recordAudit(client, {
            action,
            actor: { userId: actorUserId, role: tenant.role },
            companyId: tenant.companyId,
            target: { type: 'driver', id: driverId },
            metadata,
            ip: ctx.ip ?? null,
          });

        const changed: string[] = [];
        if (input.fullName !== undefined && input.fullName !== before.full_name) {
          await client.query(`UPDATE users SET full_name = $2, updated_at = now() WHERE id = $1`, [
            userId,
            input.fullName,
          ]);
          changed.push('fullName');
        }
        const vehicleChanged =
          input.vehicleType !== undefined && input.vehicleType !== before.vehicle_type;
        const plateChanged =
          input.plateNumber !== undefined && input.plateNumber !== before.plate_number;
        if (vehicleChanged || plateChanged) {
          await client.query(
            `UPDATE drivers SET vehicle_type = $2, plate_number = $3, updated_at = now()
             WHERE id = $1`,
            [
              driverId,
              vehicleChanged ? input.vehicleType : before.vehicle_type,
              plateChanged ? input.plateNumber : before.plate_number,
            ],
          );
          if (vehicleChanged) changed.push('vehicleType');
          if (plateChanged) changed.push('plateNumber');
        }
        if (changed.length) await audit('driver.updated', { fields: changed });

        if (input.status && input.status !== before.membership_status) {
          await client.query(
            `UPDATE company_members SET status = $3, updated_at = now()
             WHERE company_id = $1 AND user_id = $2`,
            [tenant.companyId, userId, input.status],
          );
          if (input.status === 'DISABLED') {
            await client.query(
              `UPDATE drivers SET availability = 'OFFLINE', updated_at = now() WHERE id = $1`,
              [driverId],
            );
            await endAllSessions(client, userId);
            await audit('driver.deactivated');
          } else {
            await audit('driver.reactivated');
          }
        }

        const { rows } = await client.query(`${DRIVER_SELECT} WHERE d.id = $1`, [driverId]);
        await client.query('COMMIT');
        return toView(rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export type DriversService = ReturnType<typeof createDriversService>;
