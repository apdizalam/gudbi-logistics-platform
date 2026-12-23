// Task 60: the deliveries schema. Integrity rules run as the owner; visibility runs as gaarsi_app
// with no WHERE clause, so only Row-Level Security decides what each scope sees.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { withScope, type DbScope } from '../src/db/scope.js';
import { phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const ownerUrl = process.env.TEST_DATABASE_URL;

const newPhone = phoneFactory('73');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const BORAMA = { lng: 43.1825, lat: 9.9361 };
let codeSeq = 0;
const trackingCode = () =>
  `T${Date.now().toString(36).toUpperCase()}${(++codeSeq).toString(36).toUpperCase()}`.padEnd(
    12,
    'X',
  );

interface Tenant {
  companyId: string;
  adminId: string;
  driverId: string;
}

describe.skipIf(!ownerUrl)('deliveries schema (integration)', () => {
  let owner: pg.Pool;
  let app: pg.Pool;
  let a: Tenant;
  let b: Tenant;
  let customer: string;
  let otherCustomer: string;

  const user = async (role = 'NONE') =>
    (
      await owner.query(
        `INSERT INTO users (full_name, phone, password_hash, platform_role)
         VALUES ('Schema Test', $1, $2, $3) RETURNING id`,
        [newPhone(), HASH, role],
      )
    ).rows[0].id as string;

  async function newTenant(label: string): Promise<Tenant> {
    const adminId = await user();
    const driverUserId = await user();
    const companyId = (
      await owner.query(`INSERT INTO companies (name, slug) VALUES ($1, $2) RETURNING id`, [
        `Deliveries Co ${label}`,
        `del-${label.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ])
    ).rows[0].id as string;
    await owner.query(
      `INSERT INTO company_members (company_id, user_id, role)
       VALUES ($1, $2, 'COMPANY_ADMIN'), ($1, $3, 'DRIVER')`,
      [companyId, adminId, driverUserId],
    );
    const driverId = (
      await owner.query(
        `INSERT INTO drivers (company_id, user_id, vehicle_type) VALUES ($1, $2, 'Motorbike')
         RETURNING id`,
        [companyId, driverUserId],
      )
    ).rows[0].id as string;
    return { companyId, adminId, driverId };
  }

  /** A delivery row as the owner writes it; `over` changes any column. */
  async function insertDelivery(
    t: Tenant,
    over: Record<string, unknown> = {},
    db: pg.Pool | pg.PoolClient = owner,
  ): Promise<string> {
    const row: Record<string, unknown> = {
      company_id: t.companyId,
      customer_id: customer,
      tracking_code: trackingCode(),
      pickup_text: 'Borama market',
      dropoff_text: 'Amoud University',
      recipient_name: 'Hodan Ali',
      recipient_phone: '+252634000111',
      parcel_description: 'Documents',
      size_category: 'SMALL',
      distance_m: 2400,
      fee_amount: '3.50',
      currency: 'USD',
      created_by: customer,
      ...over,
    };
    const cols = Object.keys(row);
    const { rows } = await db.query(
      `INSERT INTO deliveries (${cols.join(', ')}, pickup_point, dropoff_point)
       VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')},
               ST_MakePoint(${BORAMA.lng}, ${BORAMA.lat})::geography,
               ST_MakePoint(${BORAMA.lng + 0.01}, ${BORAMA.lat + 0.01})::geography)
       RETURNING id`,
      Object.values(row),
    );
    return rows[0].id;
  }

  const sqlState = async (work: Promise<unknown>) => {
    try {
      await work;
      return 'ok';
    } catch (err) {
      return (err as { code?: string }).code;
    }
  };

  const seen = async (scope: DbScope, sql: string) =>
    (await withScope(app, scope, (c) => c.query(sql))).rows;

  beforeAll(async () => {
    await migrate(ownerUrl!, 'up');
    owner = createPool(ownerUrl!);
    app = createPool(testAppDatabaseUrl());
    customer = await user('CUSTOMER');
    otherCustomer = await user('CUSTOMER');
    a = await newTenant('A');
    b = await newTenant('B');
  });
  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  describe('integrity', () => {
    it('a delivery’s driver must belong to its company (composite key)', async () => {
      expect(
        await sqlState(
          insertDelivery(a, { status: 'ASSIGNED', driver_id: b.driverId, assigned_at: new Date() }),
        ),
      ).toBe('23503');
      expect(
        await sqlState(
          insertDelivery(a, { status: 'ASSIGNED', driver_id: a.driverId, assigned_at: new Date() }),
        ),
      ).toBe('ok');
    });

    it('keeps status, driver, reason and cancellation consistent', async () => {
      const bad: Record<string, unknown>[] = [
        { status: 'LOST' },
        { status: 'ASSIGNED' }, // no driver
        { driver_id: a.driverId }, // PENDING with a driver
        { status: 'FAILED', driver_id: a.driverId }, // no reason
        { failure_reason: 'Nobody home' }, // reason without FAILED
        { status: 'CANCELLED' }, // no cancelled_by
        { cancelled_by: 'CUSTOMER' }, // cancelled_by while PENDING
        { size_category: 'HUGE' },
        { payment_method: 'CARD' },
        { fee_amount: '-1' },
        { distance_m: -5 },
        { recipient_phone: '0634000111' },
        { tracking_code: 'SHORT1' },
        { tracking_code: 'abcdefghijkl' },
      ];
      for (const over of bad) {
        expect(await sqlState(insertDelivery(a, over)), JSON.stringify(over)).toBe('23514');
      }
      expect(
        await sqlState(
          insertDelivery(a, {
            status: 'FAILED',
            driver_id: a.driverId,
            failure_reason: 'Recipient not reachable',
          }),
        ),
      ).toBe('ok');
      expect(
        await sqlState(insertDelivery(a, { status: 'CANCELLED', cancelled_by: 'CUSTOMER' })),
      ).toBe('ok');
    });

    it('tracking codes and idempotency keys are unique', async () => {
      const code = trackingCode();
      await insertDelivery(a, { tracking_code: code });
      expect(await sqlState(insertDelivery(b, { tracking_code: code }))).toBe('23505');
      await insertDelivery(a, { idempotency_key: 'key-12345678' });
      expect(await sqlState(insertDelivery(b, { idempotency_key: 'key-12345678' }))).toBe('23505');
      // Another creator may use the same key.
      expect(
        await sqlState(
          insertDelivery(a, { idempotency_key: 'key-12345678', created_by: a.adminId }),
        ),
      ).toBe('ok');
    });

    it('the timeline is append-only and tied to the delivery’s own company', async () => {
      const id = await insertDelivery(a);
      const { rows } = await owner.query(
        `INSERT INTO delivery_events (delivery_id, company_id, to_status) VALUES ($1, $2, 'PENDING')
         RETURNING id`,
        [id, a.companyId],
      );
      expect(
        await sqlState(
          owner.query(`UPDATE delivery_events SET note = 'changed' WHERE id = $1`, [rows[0].id]),
        ),
      ).not.toBe('ok');
      expect(
        await sqlState(owner.query(`DELETE FROM delivery_events WHERE id = $1`, [rows[0].id])),
      ).not.toBe('ok');
      expect(
        await sqlState(
          owner.query(
            `INSERT INTO delivery_events (delivery_id, company_id, to_status)
             VALUES ($1, $2, 'PENDING')`,
            [id, b.companyId],
          ),
        ),
      ).toBe('23503');
    });

    it('a customer cannot save two places with the same label', async () => {
      const place = (label: string) =>
        owner.query(
          `INSERT INTO saved_places (user_id, label, point, address_text)
           VALUES ($1, $2, ST_MakePoint(43.18, 9.93)::geography, 'Near the old market')`,
          [customer, label],
        );
      await place(`Home ${codeSeq}`);
      expect(await sqlState(place(`Home ${codeSeq}`))).toBe('23505');
    });

    it('the app role can read and write but never delete deliveries or events', async () => {
      const id = await insertDelivery(a);
      expect(
        await sqlState(
          withScope(app, { companyId: a.companyId }, (c) =>
            c.query(`DELETE FROM deliveries WHERE id = $1`, [id]),
          ),
        ),
      ).toBe('42501');
      expect(
        await sqlState(
          withScope(app, { companyId: a.companyId }, (c) => c.query(`DELETE FROM delivery_events`)),
        ),
      ).toBe('42501');
    });
  });

  describe('Row-Level Security', () => {
    it('a company sees only its own deliveries and events', async () => {
      const ofA = await insertDelivery(a);
      const ofB = await insertDelivery(b);
      await owner.query(
        `INSERT INTO delivery_events (delivery_id, company_id, to_status)
         VALUES ($1, $2, 'PENDING'), ($3, $4, 'PENDING')`,
        [ofA, a.companyId, ofB, b.companyId],
      );
      const deliveries = await seen(
        { companyId: a.companyId },
        `SELECT DISTINCT company_id::text AS c FROM deliveries`,
      );
      expect(deliveries).toEqual([{ c: a.companyId }]);
      const events = await seen(
        { companyId: a.companyId },
        `SELECT DISTINCT company_id::text AS c FROM delivery_events`,
      );
      expect(events).toEqual([{ c: a.companyId }]);
      expect(await seen({}, `SELECT id FROM deliveries`)).toEqual([]);
    });

    it('a company cannot write a delivery for another company or move one across', async () => {
      expect(
        await sqlState(
          withScope(app, { companyId: a.companyId }, (c) =>
            insertDelivery(
              b,
              {
                created_by: a.adminId,
                customer_id: null,
                contact_name: 'Walk In',
                contact_phone: '+252634000222',
              },
              c,
            ),
          ),
        ),
      ).toBe('42501');
      const id = await insertDelivery(a);
      const moved = await withScope(app, { companyId: a.companyId }, (c) =>
        sqlState(c.query(`UPDATE deliveries SET company_id = $2 WHERE id = $1`, [id, b.companyId])),
      );
      expect(moved).not.toBe('ok');
    });

    it('a customer sees only their own deliveries and timelines, across companies', async () => {
      const mineA = await insertDelivery(a);
      const mineB = await insertDelivery(b);
      const theirs = await insertDelivery(a, {
        customer_id: otherCustomer,
        created_by: otherCustomer,
      });
      await owner.query(
        `INSERT INTO delivery_events (delivery_id, company_id, to_status)
         VALUES ($1, $2, 'PENDING'), ($3, $2, 'PENDING')`,
        [mineA, a.companyId, theirs],
      );
      const ids = (await seen({ userId: customer }, `SELECT id::text FROM deliveries`)).map(
        (r) => r.id,
      );
      expect(ids).toEqual(expect.arrayContaining([mineA, mineB]));
      expect(ids).not.toContain(theirs);
      const timeline = await seen(
        { userId: customer },
        `SELECT DISTINCT delivery_id::text AS d FROM delivery_events`,
      );
      expect(timeline.map((r) => r.d)).not.toContain(theirs);
      expect(timeline.map((r) => r.d)).toContain(mineA);
    });

    it('a customer creates deliveries only for themself and changes only their own', async () => {
      const own = await withScope(app, { userId: customer }, (c) =>
        sqlState(insertDelivery(a, {}, c)),
      );
      expect(own).toBe('ok');
      const forSomeoneElse = await withScope(app, { userId: customer }, (c) =>
        sqlState(insertDelivery(a, { customer_id: otherCustomer, created_by: customer }, c)),
      );
      expect(forSomeoneElse).toBe('42501');
      const theirs = await insertDelivery(a, {
        customer_id: otherCustomer,
        created_by: otherCustomer,
      });
      const { rowCount } = await withScope(app, { userId: customer }, (c) =>
        c.query(`UPDATE deliveries SET notes = 'x' WHERE id = $1`, [theirs]),
      );
      expect(rowCount).toBe(0);
    });

    it('saved places belong to their owner only', async () => {
      await owner.query(
        `INSERT INTO saved_places (user_id, label, point, address_text)
         VALUES ($1, 'Shop', ST_MakePoint(43.18, 9.93)::geography, 'Main road')`,
        [otherCustomer],
      );
      const mine = await seen(
        { userId: customer },
        `SELECT DISTINCT user_id::text AS u FROM saved_places`,
      );
      expect(mine.every((r) => r.u === customer)).toBe(true);
      const stolen = await withScope(app, { userId: customer }, (c) =>
        sqlState(
          c.query(
            `INSERT INTO saved_places (user_id, label, point, address_text)
             VALUES ($1, 'Mine now', ST_MakePoint(43.18, 9.93)::geography, 'Main road')`,
            [otherCustomer],
          ),
        ),
      );
      expect(stolen).toBe('42501');
    });
  });
});
