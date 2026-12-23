// Deliveries (Phase 06, tasks 61-65 and 67): quotes, creation, reading, the lifecycle (BR-01),
// assignment and the driver's actions. Every query runs in the caller's database scope, so
// Row-Level Security backs every check made here:
//   - customers: { userId } only (their own deliveries, in any company)
//   - company admins, staff and drivers: { companyId, userId } (their company's deliveries;
//     which of them a driver may touch is checked here)
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import type pg from 'pg';
import { withScope, type DbScope } from '../../db/scope.js';
import { notFound } from '../../policies/index.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import { inArea, readConfig } from '../admin/config-reader.js';
import { recordAudit, type AuditAction } from '../audit/audit.js';
import type {
  CompanyCreateInput,
  CustomerCreateInput,
  DriverStatusInput,
  ListInput,
} from './deliveries.schemas.js';
import {
  ACTIVE_FOR_DRIVER,
  canTransition,
  nextStatuses,
  type Actor,
  type DeliveryStatus,
} from './lifecycle.js';
import { newTrackingCode } from './tracking.js';

export interface Point {
  lat: number;
  lng: number;
}

export interface DeliveryView {
  id: string;
  trackingCode: string;
  status: DeliveryStatus;
  company: { id: string; name: string | null };
  pickupText: string;
  dropoffText: string;
  pickup: Point;
  dropoff: Point;
  pickupLandmark: string | null;
  dropoffLandmark: string | null;
  recipientName: string;
  recipientPhone: string;
  /** The app customer, or the contact a company entered (walk-in or phone call). */
  customer: { fullName: string; phone: string } | null;
  driver: {
    id: string;
    fullName: string;
    phone: string;
    vehicleType: string;
    plateNumber: string | null;
  } | null;
  parcelDescription: string;
  sizeCategory: 'SMALL' | 'MEDIUM' | 'LARGE';
  notes: string | null;
  distanceM: number;
  /** Decimal string (BR-08: set by the backend only). */
  feeAmount: string;
  currency: string;
  paymentMethod: 'CASH';
  failureReason: string | null;
  cancelledBy: 'CUSTOMER' | 'COMPANY' | 'SYSTEM' | null;
  createdAt: string;
  updatedAt: string;
  assignedAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  /** Demonstration record (portfolio demo data), never real activity. */
  isDemo: boolean;
}

export interface DeliveryEventView {
  id: string;
  fromStatus: DeliveryStatus | null;
  toStatus: DeliveryStatus;
  createdAt: string;
  actor: { fullName: string; role: string } | null;
  note: string | null;
  location: Point | null;
}

/** Who is asking, as verified by the auth middleware. */
export type Caller =
  | { kind: 'customer'; userId: string }
  | { kind: 'company'; userId: string; companyId: string; role: TenantContext['role'] };

/** A status change, for the real-time layer and notifications (Phases 07-08). */
export interface DeliveryChange {
  deliveryId: string;
  companyId: string;
  customerId: string | null;
  driverUserId: string | null;
  trackingCode: string;
  from: DeliveryStatus | null;
  status: DeliveryStatus;
  at: string;
}

/** Request context: the client IP, and the API key when a partner system is calling. */
type Ctx = { ip?: string; apiKeyId?: string };
type Db = pg.PoolClient;

const invalidTransition = () =>
  new AppError(409, 'INVALID_TRANSITION', 'This delivery cannot be changed that way now');

// ---------------------------------------------------------------------------------------------
// Reading

const SELECT = `
  SELECT d.id, d.company_id, d.customer_id, d.tracking_code, d.status,
         d.pickup_text, d.dropoff_text, d.pickup_landmark, d.dropoff_landmark,
         ST_Y(d.pickup_point::geometry) AS pickup_lat, ST_X(d.pickup_point::geometry) AS pickup_lng,
         ST_Y(d.dropoff_point::geometry) AS dropoff_lat, ST_X(d.dropoff_point::geometry) AS dropoff_lng,
         d.recipient_name, d.recipient_phone, d.parcel_description, d.size_category, d.notes,
         d.distance_m, d.fee_amount::text AS fee_amount, d.currency, d.payment_method,
         d.failure_reason, d.cancelled_by, d.created_at, d.updated_at, d.assigned_at,
         d.accepted_at, d.picked_up_at, d.delivered_at, d.is_demo, d.driver_id,
         coalesce(cu.full_name, d.contact_name) AS customer_name,
         coalesce(cu.phone, d.contact_phone) AS customer_phone,
         p.company_name, p.driver_user_id, p.driver_name, p.driver_phone, p.vehicle_type,
         p.plate_number
  FROM deliveries d
  LEFT JOIN users cu ON cu.id = d.customer_id
  LEFT JOIN LATERAL gaarsi_delivery_people(d.id) p ON true`;

interface Row {
  id: string;
  company_id: string;
  customer_id: string | null;
  tracking_code: string;
  status: DeliveryStatus;
  pickup_text: string;
  dropoff_text: string;
  pickup_landmark: string | null;
  dropoff_landmark: string | null;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  recipient_name: string;
  recipient_phone: string;
  parcel_description: string;
  size_category: DeliveryView['sizeCategory'];
  notes: string | null;
  distance_m: number;
  fee_amount: string;
  currency: string;
  payment_method: 'CASH';
  failure_reason: string | null;
  cancelled_by: DeliveryView['cancelledBy'];
  created_at: Date;
  updated_at: Date;
  assigned_at: Date | null;
  accepted_at: Date | null;
  picked_up_at: Date | null;
  delivered_at: Date | null;
  is_demo: boolean;
  driver_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  company_name: string | null;
  driver_user_id: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  vehicle_type: string | null;
  plate_number: string | null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function view(r: Row): DeliveryView {
  return {
    id: r.id,
    trackingCode: r.tracking_code,
    status: r.status,
    company: { id: r.company_id, name: r.company_name },
    pickupText: r.pickup_text,
    dropoffText: r.dropoff_text,
    pickup: { lat: r.pickup_lat, lng: r.pickup_lng },
    dropoff: { lat: r.dropoff_lat, lng: r.dropoff_lng },
    pickupLandmark: r.pickup_landmark,
    dropoffLandmark: r.dropoff_landmark,
    recipientName: r.recipient_name,
    recipientPhone: r.recipient_phone,
    customer:
      r.customer_name && r.customer_phone
        ? { fullName: r.customer_name, phone: r.customer_phone }
        : null,
    driver:
      r.driver_id && r.driver_name
        ? {
            id: r.driver_id,
            fullName: r.driver_name,
            phone: r.driver_phone ?? '',
            vehicleType: r.vehicle_type ?? '',
            plateNumber: r.plate_number,
          }
        : null,
    parcelDescription: r.parcel_description,
    sizeCategory: r.size_category,
    notes: r.notes,
    distanceM: r.distance_m,
    feeAmount: r.fee_amount,
    currency: r.currency,
    paymentMethod: r.payment_method,
    failureReason: r.failure_reason,
    cancelledBy: r.cancelled_by,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    assignedAt: iso(r.assigned_at),
    acceptedAt: iso(r.accepted_at),
    pickedUpAt: iso(r.picked_up_at),
    deliveredAt: iso(r.delivered_at),
    isDemo: r.is_demo,
  };
}

/** Opaque page cursor: the last row's (created_at, id). */
const encodeCursor = (r: { created_at: Date; id: string }) =>
  Buffer.from(JSON.stringify([r.created_at.toISOString(), r.id])).toString('base64url');

function decodeCursor(raw: string | undefined): [string, string] | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;
    if (
      Array.isArray(v) &&
      typeof v[0] === 'string' &&
      typeof v[1] === 'string' &&
      !Number.isNaN(Date.parse(v[0])) &&
      /^[0-9a-f-]{36}$/i.test(v[1])
    )
      return [v[0], v[1]];
  } catch {
    // fall through
  }
  throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
    { field: 'cursor', message: 'is not a valid cursor' },
  ]);
}

/** LIKE wildcards typed in a search are matched literally. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

async function page(
  db: Db,
  where: string[],
  params: unknown[],
  list: ListInput,
): Promise<{ data: DeliveryView[]; nextCursor: string | null }> {
  const conds = [...where];
  const args = [...params];
  const add = (sql: string, ...values: unknown[]) => {
    let out = sql;
    for (const v of values) {
      args.push(v);
      out = out.replace('?', `$${args.length}`);
    }
    conds.push(out);
  };
  if (list.status) add('d.status = ?', list.status);
  if (list.scope === 'active') add(`d.status = ANY(?)`, [...ACTIVE_FOR_DRIVER]);
  if (list.scope === 'history') add(`d.status = ANY(?)`, ['DELIVERED', 'CANCELLED', 'FAILED']);
  if (list.q) {
    const q = like(list.q);
    add(
      `(d.tracking_code ILIKE ? OR d.recipient_name ILIKE ? OR d.recipient_phone ILIKE ?
        OR d.pickup_text ILIKE ? OR d.dropoff_text ILIKE ?
        OR coalesce(cu.full_name, d.contact_name, '') ILIKE ?
        OR coalesce(cu.phone, d.contact_phone, '') ILIKE ?)`,
      q,
      q,
      q,
      q,
      q,
      q,
      q,
    );
  }
  const cursor = decodeCursor(list.cursor);
  if (cursor) add('(d.created_at, d.id) < (?::timestamptz, ?::uuid)', cursor[0], cursor[1]);
  args.push(list.limit + 1);
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE ${conds.join(' AND ') || 'true'}
     ORDER BY d.created_at DESC, d.id DESC LIMIT $${args.length}`,
    args,
  );
  const items = rows.slice(0, list.limit);
  const last = rows.length > list.limit ? items[items.length - 1] : undefined;
  return { data: items.map(view), nextCursor: last ? encodeCursor(last) : null };
}

async function loadRow(db: Db, id: string, lock = false): Promise<Row | undefined> {
  if (lock) {
    // Lock the delivery itself (the joins cannot be locked), then read it whole.
    const locked = await db.query(`SELECT id FROM deliveries WHERE id = $1 FOR UPDATE`, [id]);
    if (!locked.rows[0]) return undefined;
  }
  const { rows } = await db.query<Row>(`${SELECT} WHERE d.id = $1`, [id]);
  return rows[0];
}

const scopeOf = (caller: Caller): DbScope =>
  caller.kind === 'customer'
    ? { userId: caller.userId }
    : { companyId: caller.companyId, userId: caller.userId };

/** May this caller see this delivery at all? (RLS already limited it to customer or company.) */
function visibleTo(caller: Caller, r: Row): boolean {
  if (caller.kind === 'customer') return r.customer_id === caller.userId;
  if (r.company_id !== caller.companyId) return false;
  if (caller.role !== 'DRIVER') return true;
  return r.driver_user_id === caller.userId;
}

// ---------------------------------------------------------------------------------------------

export function createDeliveriesService(pool: pg.Pool) {
  const bus = new EventEmitter();
  // Changes are announced only once their transaction has committed.
  const pending = new AsyncLocalStorage<DeliveryChange[]>();
  const announce = (change: DeliveryChange) => pending.getStore()?.push(change);
  const scoped = <T>(scope: DbScope, fn: (db: Db) => Promise<T>): Promise<T> => {
    const changes: DeliveryChange[] = [];
    return pending.run(changes, async () => {
      const result = await withScope(pool, scope, fn);
      for (const change of changes) bus.emit('change', change);
      return result;
    });
  };

  async function pricing(db: Db, companyId: string) {
    const { rows } = await db.query<{ base_fee: string; per_km_fee: string; currency: string }>(
      `SELECT base_fee::text, per_km_fee::text, currency FROM gaarsi_company_pricing($1)`,
      [companyId],
    );
    if (!rows[0])
      throw new AppError(
        422,
        'COMPANY_NOT_AVAILABLE',
        'This company is not taking deliveries right now',
      );
    return rows[0];
  }

  /** BR-08: base fee + per-km rate on the straight-line PostGIS distance, rounded to cents. */
  async function price(db: Db, companyId: string, pickup: Point, dropoff: Point) {
    const area = await readConfig(db, 'serviceArea');
    if (!inArea(area, pickup) || !inArea(area, dropoff)) {
      throw new AppError(
        422,
        'OUTSIDE_SERVICE_AREA',
        'GAARSI does not deliver to this place yet. Choose points inside the service area.',
      );
    }
    const p = await pricing(db, companyId);
    const { rows } = await db.query<{ distance_m: number; fee: string }>(
      `WITH dist AS (
         SELECT round(ST_Distance(ST_MakePoint($1, $2)::geography,
                                  ST_MakePoint($3, $4)::geography))::int AS m)
       SELECT m AS distance_m,
              round($5::numeric + $6::numeric * m / 1000.0, 2)::text AS fee
       FROM dist`,
      [pickup.lng, pickup.lat, dropoff.lng, dropoff.lat, p.base_fee, p.per_km_fee],
    );
    return { distanceM: rows[0]!.distance_m, feeAmount: rows[0]!.fee, currency: p.currency };
  }

  /** Writes one status change and its timeline entry (BR-02), then tells listeners. */
  async function transition(
    db: Db,
    r: Row,
    to: DeliveryStatus,
    actor: { kind: Actor; userId: string | null; role: string | null },
    opts: {
      driverId?: string;
      reason?: string | null;
      note?: string | null;
      location?: Point;
      cancelledBy?: 'CUSTOMER' | 'COMPANY' | 'SYSTEM';
    } = {},
  ): Promise<void> {
    if (!canTransition(r.status, to, actor.kind)) throw invalidTransition();
    const sets = ['status = $2'];
    const args: unknown[] = [r.id, to];
    const set = (sql: string, value?: unknown) => {
      if (value === undefined) sets.push(sql);
      else {
        args.push(value);
        sets.push(sql.replace('?', `$${args.length}`));
      }
    };
    if (to === 'ASSIGNED') {
      set('driver_id = ?', opts.driverId);
      set('assigned_at = now()');
      set('accepted_at = NULL');
    } else if (to === 'PENDING') {
      set('driver_id = NULL');
      set('assigned_at = NULL');
      set('accepted_at = NULL');
    } else if (to === 'ACCEPTED') set('accepted_at = now()');
    else if (to === 'PICKED_UP') set('picked_up_at = now()');
    else if (to === 'DELIVERED') set('delivered_at = now()');
    else if (to === 'FAILED') set('failure_reason = ?', opts.reason);
    else if (to === 'CANCELLED') set('cancelled_by = ?', opts.cancelledBy);
    await db.query(`UPDATE deliveries SET ${sets.join(', ')} WHERE id = $1`, args);
    const { rows } = await db.query<{ created_at: Date }>(
      `INSERT INTO delivery_events (delivery_id, company_id, actor_user_id, actor_role,
                                    from_status, to_status, note, location)
       VALUES ($1, $2, $3, $4, $5, $6, $7,
               CASE WHEN $8::float8 IS NULL THEN NULL
                    ELSE ST_MakePoint($8, $9)::geography END)
       RETURNING created_at`,
      [
        r.id,
        r.company_id,
        actor.userId,
        actor.role,
        r.status,
        to,
        opts.note ?? opts.reason ?? null,
        opts.location?.lng ?? null,
        opts.location?.lat ?? null,
      ],
    );
    const after = await loadRow(db, r.id);
    const change: DeliveryChange = {
      deliveryId: r.id,
      companyId: r.company_id,
      customerId: r.customer_id,
      driverUserId: after?.driver_user_id ?? r.driver_user_id,
      trackingCode: r.tracking_code,
      from: r.status,
      status: to,
      at: rows[0]!.created_at.toISOString(),
    };
    announce(change);
  }

  async function insertDelivery(
    db: Db,
    values: {
      companyId: string;
      customerId: string | null;
      contact: { fullName: string; phone: string } | null;
      createdBy: string;
      input: Omit<CustomerCreateInput, 'companyId'>;
      quote: { distanceM: number; feeAmount: string; currency: string };
      idempotencyKey: string | null;
    },
    actor: { userId: string; role: string },
  ): Promise<string> {
    const { input } = values;
    const text = (p: { text: string | null; landmark: string | null }) =>
      (p.text ?? p.landmark ?? '').slice(0, 200);
    // A tracking code clash is astronomically unlikely; retry once rather than fail.
    for (let attempt = 0; ; attempt++) {
      try {
        await db.query('SAVEPOINT create_delivery');
        const { rows } = await db.query<{ id: string }>(
          `INSERT INTO deliveries (
             company_id, customer_id, contact_name, contact_phone, tracking_code,
             pickup_point, pickup_text, pickup_landmark,
             dropoff_point, dropoff_text, dropoff_landmark,
             recipient_name, recipient_phone, parcel_description, size_category, notes,
             distance_m, fee_amount, currency, idempotency_key, created_by)
           VALUES ($1, $2, $3, $4, $5,
                   ST_MakePoint($6, $7)::geography, $8, $9,
                   ST_MakePoint($10, $11)::geography, $12, $13,
                   $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)
           RETURNING id`,
          [
            values.companyId,
            values.customerId,
            values.contact?.fullName ?? null,
            values.contact?.phone ?? null,
            newTrackingCode(),
            input.pickup.lng,
            input.pickup.lat,
            text(input.pickup),
            input.pickup.landmark,
            input.dropoff.lng,
            input.dropoff.lat,
            text(input.dropoff),
            input.dropoff.landmark,
            input.recipientName,
            input.recipientPhone,
            input.parcelDescription,
            input.sizeCategory,
            input.notes,
            values.quote.distanceM,
            values.quote.feeAmount,
            values.quote.currency,
            values.idempotencyKey,
            values.createdBy,
          ],
        );
        await db.query('RELEASE SAVEPOINT create_delivery');
        const id = rows[0]!.id;
        await db.query(
          `INSERT INTO delivery_events (delivery_id, company_id, actor_user_id, actor_role, to_status)
           VALUES ($1, $2, $3, $4, 'PENDING')`,
          [id, values.companyId, actor.userId, actor.role],
        );
        return id;
      } catch (err) {
        await db.query('ROLLBACK TO SAVEPOINT create_delivery');
        const e = err as { code?: string; constraint?: string };
        if (e.code === '23505' && e.constraint === 'deliveries_tracking_code_key' && attempt < 2)
          continue;
        throw err;
      }
    }
  }

  /** The delivery an earlier request with the same key created (idempotent retries). */
  async function existing(db: Db, createdBy: string, key: string | null) {
    if (!key) return null;
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM deliveries WHERE created_by = $1 AND idempotency_key = $2`,
      [createdBy, key],
    );
    return rows[0]?.id ?? null;
  }

  function emitCreated(r: Row) {
    const change: DeliveryChange = {
      deliveryId: r.id,
      companyId: r.company_id,
      customerId: r.customer_id,
      driverUserId: null,
      trackingCode: r.tracking_code,
      from: null,
      status: 'PENDING',
      at: r.created_at.toISOString(),
    };
    announce(change);
  }

  const audit = (
    db: Db,
    action: AuditAction,
    caller: { userId: string; companyId: string; role: string },
    deliveryId: string,
    metadata: Record<string, unknown>,
    ctx: Ctx,
  ) =>
    recordAudit(db, {
      action,
      actor: { userId: caller.userId, role: caller.role },
      companyId: caller.companyId,
      target: { type: 'delivery', id: deliveryId },
      metadata,
      ip: ctx.ip ?? null,
    });

  /** The caller's driver record (a driver acts only on their own assignments). */
  async function driverOf(db: Db, userId: string) {
    const { rows } = await db.query<{
      id: string;
      availability: 'ONLINE' | 'OFFLINE';
      member_status: string;
    }>(
      `SELECT d.id, d.availability, m.status AS member_status
       FROM drivers d JOIN company_members m
         ON m.company_id = d.company_id AND m.user_id = d.user_id
       WHERE d.user_id = $1 FOR UPDATE OF d`,
      [userId],
    );
    if (!rows[0]) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
    return rows[0];
  }

  /** BR-04: how many deliveries the driver is busy with, against the company's limit. */
  async function capacity(db: Db, driverId: string, companyId: string) {
    const { rows } = await db.query<{ active: number; max: number }>(
      `SELECT (SELECT count(*)::int FROM deliveries
                WHERE driver_id = $1 AND status = ANY($3)) AS active,
              (SELECT max_concurrent_per_driver FROM company_settings WHERE company_id = $2) AS max`,
      [driverId, companyId, [...ACTIVE_FOR_DRIVER]],
    );
    return rows[0]!;
  }

  return {
    /** Status changes, for sockets and notifications. */
    onChange(listener: (change: DeliveryChange) => void) {
      bus.on('change', listener);
      return () => bus.off('change', listener);
    },

    /** FR-CUS-01: the companies a customer may choose. */
    async availableCompanies() {
      const { rows } = await pool.query<{ id: string; name: string }>(
        `SELECT id, name FROM gaarsi_available_companies()`,
      );
      return rows.map((r) => ({ id: r.id, name: r.name, serviceArea: null }));
    },

    /** POST /deliveries/quote (FR-CUS-02): a customer names the company; staff use their own. */
    async quote(caller: Caller, companyId: string | undefined, pickup: Point, dropoff: Point) {
      const company = caller.kind === 'company' ? caller.companyId : companyId;
      if (!company)
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
          { field: 'companyId', message: 'is required' },
        ]);
      return scoped(scopeOf(caller), (db) => price(db, company, pickup, dropoff));
    },

    /** FR-CUS-01/02: a customer's request, priced by the backend (BR-08). */
    async createForCustomer(
      userId: string,
      input: CustomerCreateInput,
      idempotencyKey: string | null,
    ): Promise<{ delivery: DeliveryView; created: boolean }> {
      return scoped({ userId }, async (db) => {
        const earlier = await existing(db, userId, idempotencyKey);
        if (earlier) return { delivery: view((await loadRow(db, earlier))!), created: false };
        const quote = await price(db, input.companyId, input.pickup, input.dropoff);
        const { companyId, ...rest } = input;
        const id = await insertDelivery(
          db,
          {
            companyId,
            customerId: userId,
            contact: null,
            createdBy: userId,
            input: rest,
            quote,
            idempotencyKey,
          },
          { userId, role: 'CUSTOMER' },
        );
        const row = (await loadRow(db, id))!;
        emitCreated(row);
        return { delivery: view(row), created: true };
      });
    },

    /** FR-CMP-03: staff enter a delivery for someone without the app. The company is theirs. */
    async createForCompany(
      tenant: TenantContext,
      userId: string,
      input: CompanyCreateInput,
      idempotencyKey: string | null,
      ctx: Ctx = {},
    ): Promise<{ delivery: DeliveryView; created: boolean }> {
      return scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const earlier = await existing(db, userId, idempotencyKey);
        if (earlier) return { delivery: view((await loadRow(db, earlier))!), created: false };
        const quote = await price(db, tenant.companyId, input.pickup, input.dropoff);
        const { customer, ...rest } = input;
        const id = await insertDelivery(
          db,
          {
            companyId: tenant.companyId,
            customerId: null,
            contact: customer,
            createdBy: userId,
            input: rest,
            quote,
            idempotencyKey,
          },
          { userId, role: ctx.apiKeyId ? 'PARTNER_API' : tenant.role },
        );
        await audit(
          db,
          'delivery.created',
          { userId, companyId: tenant.companyId, role: tenant.role },
          id,
          ctx.apiKeyId ? { via: 'api_key', integrationKeyId: ctx.apiKeyId } : {},
          ctx,
        );
        const row = (await loadRow(db, id))!;
        emitCreated(row);
        return { delivery: view(row), created: true };
      });
    },

    /** GET /deliveries/mine (FR-CUS-03/05): the customer's own, newest first. */
    listMine: (userId: string, list: ListInput) =>
      scoped({ userId }, (db) => page(db, ['d.customer_id = $1'], [userId], list)),

    /** GET /company/deliveries (FR-CMP-03): every delivery of the company. */
    listForCompany: (tenant: TenantContext, userId: string, list: ListInput) =>
      scoped({ companyId: tenant.companyId, userId }, (db) =>
        page(db, ['d.company_id = $1'], [tenant.companyId], list),
      ),

    /** GET /driver/deliveries (FR-DRV-04/09): the driver's own, active or finished. */
    listForDriver: (tenant: TenantContext, userId: string, list: ListInput) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const driver = await driverOf(db, userId);
        return page(db, ['d.driver_id = $1'], [driver.id], list);
      }),

    /** One delivery, if the caller may see it (404 otherwise: IDs cannot be probed). */
    get: (caller: Caller, id: string) =>
      scoped(scopeOf(caller), async (db) => {
        const r = await loadRow(db, id);
        if (!r || !visibleTo(caller, r)) throw notFound();
        return view(r);
      }),

    /** BR-02: the timeline, oldest first. */
    events: (caller: Caller, id: string) =>
      scoped(scopeOf(caller), async (db) => {
        const r = await loadRow(db, id);
        if (!r || !visibleTo(caller, r)) throw notFound();
        const { rows } = await db.query<{
          id: string;
          from_status: DeliveryStatus | null;
          to_status: DeliveryStatus;
          created_at: Date;
          full_name: string | null;
          actor_role: string | null;
          note: string | null;
          lat: number | null;
          lng: number | null;
        }>(
          `SELECT e.id, e.from_status, e.to_status, e.created_at, u.full_name, e.actor_role, e.note,
                  ST_Y(e.location::geometry) AS lat, ST_X(e.location::geometry) AS lng
           FROM delivery_events e LEFT JOIN users u ON u.id = e.actor_user_id
           WHERE e.delivery_id = $1 ORDER BY e.created_at, e.id`,
          [id],
        );
        // A customer sees roles, not the names of company staff; drivers are named elsewhere.
        return rows.map((e): DeliveryEventView => ({
          id: e.id,
          fromStatus: e.from_status,
          toStatus: e.to_status,
          createdAt: e.created_at.toISOString(),
          actor:
            e.actor_role === null && e.full_name === null
              ? null
              : {
                  fullName:
                    caller.kind === 'customer' &&
                    e.actor_role !== 'CUSTOMER' &&
                    e.actor_role !== 'DRIVER'
                      ? (r.company_name ?? 'The company')
                      : (e.full_name ?? 'GAARSI'),
                  role: e.actor_role ?? 'SYSTEM',
                },
          note: e.note,
          location: e.lat !== null && e.lng !== null ? { lat: e.lat, lng: e.lng } : null,
        }));
      }),

    /**
     * Cancel before pickup (BR-06; FR-CUS-07, FR-CMP-03). Customers cancel their own; company
     * admins and staff their company's. Drivers decline instead.
     */
    cancel: (caller: Caller, id: string, reason: string | null, ctx: Ctx = {}) =>
      scoped(scopeOf(caller), async (db) => {
        const r = await loadRow(db, id, true);
        if (!r || !visibleTo(caller, r)) throw notFound();
        if (caller.kind === 'company' && caller.role === 'DRIVER')
          throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        const kind: Actor = caller.kind === 'customer' ? 'CUSTOMER' : 'COMPANY';
        await transition(
          db,
          r,
          'CANCELLED',
          {
            kind,
            userId: caller.userId,
            role: caller.kind === 'customer' ? 'CUSTOMER' : caller.role,
          },
          { cancelledBy: kind === 'CUSTOMER' ? 'CUSTOMER' : 'COMPANY', note: reason },
        );
        if (caller.kind === 'company') {
          await audit(db, 'delivery.cancelled', caller, id, { from: r.status, reason }, ctx);
        }
        return view((await loadRow(db, id))!);
      }),

    // -----------------------------------------------------------------------------------------
    // Assignment (task 64)

    /**
     * BR-04: the company's drivers who may take this delivery: active, online and under the
     * company's limit, nearest to the pickup first (PostGIS). Drivers without a known position
     * come last.
     */
    eligibleDrivers: (tenant: TenantContext, userId: string, id: string) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const r = await loadRow(db, id);
        if (!r || r.company_id !== tenant.companyId) throw notFound();
        const { rows } = await db.query<{
          id: string;
          full_name: string;
          phone: string;
          vehicle_type: string;
          plate_number: string | null;
          active: number;
          max: number;
          distance_m: number | null;
          last_location_at: Date | null;
        }>(
          `SELECT dr.id, u.full_name, u.phone, dr.vehicle_type, dr.plate_number,
                  (SELECT count(*)::int FROM deliveries x
                    WHERE x.driver_id = dr.id AND x.status = ANY($3)) AS active,
                  s.max_concurrent_per_driver AS max,
                  round(ST_Distance(dr.last_location, d.pickup_point))::int AS distance_m,
                  dr.last_location_at
           FROM drivers dr
           JOIN users u ON u.id = dr.user_id
           JOIN company_members m ON m.company_id = dr.company_id AND m.user_id = dr.user_id
           JOIN company_settings s ON s.company_id = dr.company_id
           JOIN deliveries d ON d.id = $2
           WHERE dr.company_id = $1 AND dr.availability = 'ONLINE'
             AND m.status = 'ACTIVE' AND u.status = 'ACTIVE'
             AND (dr.id IS DISTINCT FROM d.driver_id)
           ORDER BY distance_m ASC NULLS LAST, u.full_name`,
          [tenant.companyId, id, [...ACTIVE_FOR_DRIVER]],
        );
        return rows
          .filter((d) => d.active < d.max)
          .map((d) => ({
            id: d.id,
            fullName: d.full_name,
            phone: d.phone,
            vehicleType: d.vehicle_type,
            plateNumber: d.plate_number,
            activeDeliveries: d.active,
            maxDeliveries: d.max,
            distanceM: d.distance_m,
            lastLocationAt: iso(d.last_location_at),
          }));
      }),

    /** Assign (PENDING) or reassign (ASSIGNED, ACCEPTED) to an eligible driver (BR-04). */
    assign: (tenant: TenantContext, userId: string, id: string, driverId: string, ctx: Ctx = {}) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const r = await loadRow(db, id, true);
        if (!r || r.company_id !== tenant.companyId) throw notFound();
        if (r.driver_id === driverId)
          throw new AppError(409, 'ALREADY_ASSIGNED', 'This driver already has this delivery');
        const { rows } = await db.query<{ availability: string; member: string; user: string }>(
          `SELECT dr.availability, m.status AS member, u.status AS user
           FROM drivers dr
           JOIN company_members m ON m.company_id = dr.company_id AND m.user_id = dr.user_id
           JOIN users u ON u.id = dr.user_id
           WHERE dr.id = $1 FOR UPDATE OF dr`,
          [driverId],
        );
        const driver = rows[0];
        if (!driver) throw notFound(); // not this company's driver (RLS)
        if (
          driver.member !== 'ACTIVE' ||
          driver.user !== 'ACTIVE' ||
          driver.availability !== 'ONLINE'
        )
          throw new AppError(
            409,
            'DRIVER_NOT_ELIGIBLE',
            'This driver is offline or not active. Choose an online driver.',
          );
        const load = await capacity(db, driverId, tenant.companyId);
        if (load.active >= load.max)
          throw new AppError(
            409,
            'DRIVER_AT_CAPACITY',
            `This driver already has ${load.active} deliveries (the limit is ${load.max}).`,
          );
        const reassign = r.status !== 'PENDING';
        await transition(
          db,
          r,
          'ASSIGNED',
          { kind: 'COMPANY', userId, role: tenant.role },
          { driverId },
        );
        await audit(
          db,
          reassign ? 'delivery.reassigned' : 'delivery.assigned',
          { userId, companyId: tenant.companyId, role: tenant.role },
          id,
          { driverId, previousDriverId: r.driver_id },
          ctx,
        );
        return view((await loadRow(db, id))!);
      }),

    /** The company takes an ASSIGNED delivery back to PENDING (e.g. the driver called in sick). */
    unassign: (tenant: TenantContext, userId: string, id: string, ctx: Ctx = {}) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const r = await loadRow(db, id, true);
        if (!r || r.company_id !== tenant.companyId) throw notFound();
        await transition(db, r, 'PENDING', { kind: 'COMPANY', userId, role: tenant.role });
        await audit(
          db,
          'delivery.unassigned',
          { userId, companyId: tenant.companyId, role: tenant.role },
          id,
          { driverId: r.driver_id },
          ctx,
        );
        return view((await loadRow(db, id))!);
      }),

    // -----------------------------------------------------------------------------------------
    // The driver (tasks 63, 67)

    /** FR-DRV-05: accept an assignment (it already counts toward the driver's limit). */
    accept: (tenant: TenantContext, userId: string, id: string) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const driver = await driverOf(db, userId);
        const r = await loadRow(db, id, true);
        if (!r || r.driver_id !== driver.id) throw notFound();
        await transition(db, r, 'ACCEPTED', { kind: 'DRIVER', userId, role: 'DRIVER' });
        return view((await loadRow(db, id))!);
      }),

    /** FR-DRV-05: decline an assignment; it returns to PENDING for the dispatcher (BR-01). */
    decline: (tenant: TenantContext, userId: string, id: string, reason: string | null) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const driver = await driverOf(db, userId);
        const r = await loadRow(db, id, true);
        if (!r || r.driver_id !== driver.id) throw notFound();
        await transition(
          db,
          r,
          'PENDING',
          { kind: 'DRIVER', userId, role: 'DRIVER' },
          { note: reason ?? 'Declined by the driver' },
        );
        return { ok: true as const };
      }),

    /** FR-DRV-06/08: picked up → in transit → delivered, or failed with a reason. */
    updateStatus: (tenant: TenantContext, userId: string, id: string, input: DriverStatusInput) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const driver = await driverOf(db, userId);
        const r = await loadRow(db, id, true);
        if (!r || r.driver_id !== driver.id) throw notFound();
        await transition(
          db,
          r,
          input.status,
          { kind: 'DRIVER', userId, role: 'DRIVER' },
          {
            reason: input.status === 'FAILED' ? input.reason : null,
            note:
              input.status === 'DELIVERED' && input.receivedBy
                ? `Received by ${input.receivedBy}`
                : undefined,
            location: input.location,
          },
        );
        return view((await loadRow(db, id))!);
      }),

    /**
     * FR-DRV-05 open pool: PENDING deliveries of the company a driver may claim, when both the
     * platform flag and the company's setting allow it. Nearest pickup first.
     */
    pool: (tenant: TenantContext, userId: string) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        const allowed = await poolAllowed(db, tenant.companyId);
        if (!allowed) return { enabled: false, data: [] as DeliveryView[] };
        const driver = await driverOf(db, userId);
        const { rows } = await db.query<Row>(
          `${SELECT}
           JOIN drivers me ON me.id = $2
           WHERE d.company_id = $1 AND d.status = 'PENDING'
           ORDER BY ST_Distance(me.last_location, d.pickup_point) ASC NULLS LAST, d.created_at
           LIMIT 20`,
          [tenant.companyId, driver.id],
        );
        return { enabled: true, data: rows.map(view) };
      }),

    /** Claim a pool delivery: assigned to and accepted by the driver at once (two events). */
    claim: (tenant: TenantContext, userId: string, id: string) =>
      scoped({ companyId: tenant.companyId, userId }, async (db) => {
        if (!(await poolAllowed(db, tenant.companyId)))
          throw new AppError(403, 'POOL_DISABLED', 'The open pool is turned off');
        const driver = await driverOf(db, userId);
        if (driver.availability !== 'ONLINE')
          throw new AppError(409, 'DRIVER_OFFLINE', 'Go online to take deliveries');
        const r = await loadRow(db, id, true);
        if (!r || r.company_id !== tenant.companyId) throw notFound();
        if (r.status !== 'PENDING')
          throw new AppError(409, 'ALREADY_TAKEN', 'Another driver took this delivery');
        const load = await capacity(db, driver.id, tenant.companyId);
        if (load.active >= load.max)
          throw new AppError(409, 'DRIVER_AT_CAPACITY', 'You have as many deliveries as allowed');
        // The pool stands in for the dispatcher: the assignment is recorded as the system's.
        await transition(
          db,
          r,
          'ASSIGNED',
          { kind: 'COMPANY', userId: null, role: 'SYSTEM' },
          { driverId: driver.id, note: 'Claimed from the open pool' },
        );
        const assigned = (await loadRow(db, id))!;
        await transition(db, assigned, 'ACCEPTED', { kind: 'DRIVER', userId, role: 'DRIVER' });
        return view((await loadRow(db, id))!);
      }),

    /**
     * BR-05: assignments not accepted within each company's timeout go back to PENDING. Runs as
     * a job; one transaction per delivery, in that delivery's company scope.
     */
    async expireAssignments(): Promise<number> {
      const { rows } = await pool.query<{ id: string; company_id: string }>(
        `SELECT id, company_id FROM gaarsi_expired_assignments()`,
      );
      let expired = 0;
      for (const due of rows) {
        await scoped({ companyId: due.company_id }, async (db) => {
          const r = await loadRow(db, due.id, true);
          // Accepted or changed meanwhile: nothing to do.
          if (!r || r.status !== 'ASSIGNED') return;
          await transition(
            db,
            r,
            'PENDING',
            { kind: 'SYSTEM', userId: null, role: 'SYSTEM' },
            { note: 'Not accepted in time; back to the queue' },
          );
          expired += 1;
        });
      }
      return expired;
    },

    /** FR-INT-01: a partner reads one of its company's deliveries by tracking code. */
    byTrackingCode: (companyId: string, code: string) =>
      scoped({ companyId }, async (db) => {
        const { rows } = await db.query<{ id: string }>(
          `SELECT id FROM deliveries WHERE company_id = $1 AND tracking_code = $2`,
          [companyId, code.toUpperCase()],
        );
        if (!rows[0]) throw notFound();
        const d = view((await loadRow(db, rows[0].id))!);
        // What a partner needs to follow it; people's phone numbers stay in GAARSI.
        return {
          id: d.id,
          trackingCode: d.trackingCode,
          status: d.status,
          pickupText: d.pickupText,
          dropoffText: d.dropoffText,
          recipientName: d.recipientName,
          driver: d.driver
            ? { fullName: d.driver.fullName, vehicleType: d.driver.vehicleType }
            : null,
          distanceM: d.distanceM,
          feeAmount: d.feeAmount,
          currency: d.currency,
          failureReason: d.failureReason,
          createdAt: d.createdAt,
          assignedAt: d.assignedAt,
          pickedUpAt: d.pickedUpAt,
          deliveredAt: d.deliveredAt,
        };
      }),

    /** What a driver may do next with this status (buttons in the app). */
    nextForDriver: (status: DeliveryStatus) => nextStatuses(status, 'DRIVER'),
  };

  async function poolAllowed(db: Db, companyId: string): Promise<boolean> {
    const platform = await readConfig(db, 'features.openPool');
    if (!platform) return false;
    const { rows } = await db.query<{ open_pool_enabled: boolean }>(
      `SELECT open_pool_enabled FROM company_settings WHERE company_id = $1`,
      [companyId],
    );
    return rows[0]?.open_pool_enabled ?? false;
  }
}

export type DeliveriesService = ReturnType<typeof createDeliveriesService>;
