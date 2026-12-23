// `pnpm db:demo`: fictional demonstration data for the portfolio and screenshots, focused on
// Borama. Everything it creates is marked so it is never mistaken for real activity:
//   - companies have a slug starting with "demo-",
//   - every person has a phone number in the reserved demo range +25263900xxxx,
//   - every delivery has is_demo = true (the apps and dashboards label these "Demo").
// It never changes anything else, and it refuses to run in production. Run it once; a second
// run does nothing (delete the demo database or use a fresh one to start again).
//
// Demo accounts share one password, kept out of the repository: DEMO_PASSWORD from the
// environment, or from the git-ignored repo-root file .env.demo. When neither exists, a random
// one is generated and written to .env.demo (never printed).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { ConfigError, loadConfig, loadDotEnv } from '../config/env.js';
import { hashPassword } from '../modules/auth/password.js';
import { newTrackingCode } from '../modules/deliveries/tracking.js';
import { createPool } from './pool.js';

const DEMO_ENV = fileURLToPath(new URL('../../../.env.demo', import.meta.url));

/** The demo password: from the environment, .env.demo, or a new random one saved there. */
export function demoPassword(): { password: string; created: boolean } {
  if (process.env.DEMO_PASSWORD) return { password: process.env.DEMO_PASSWORD, created: false };
  if (existsSync(DEMO_ENV)) {
    const line = readFileSync(DEMO_ENV, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('DEMO_PASSWORD='));
    const value = line?.slice('DEMO_PASSWORD='.length).trim();
    if (value) return { password: value, created: false };
  }
  // Three words of base64url: easy to type on a phone, long enough for the password rules.
  const password = `demo-${randomBytes(6).toString('base64url')}-${randomBytes(6).toString('base64url')}`;
  writeFileSync(
    DEMO_ENV,
    `# Password of every GAARSI demo account (pnpm db:demo). Local only; never commit.\nDEMO_PASSWORD=${password}\n`,
  );
  return { password, created: true };
}

/** A small seeded random generator, so every run makes the same demo story. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Place {
  name: string;
  landmark: string;
  lat: number;
  lng: number;
}

/** Well-known spots in Borama (approximate points; fictional demo use only). */
export const BORAMA: Place[] = [
  {
    name: 'Borama, Suuqa Weyn',
    landmark: 'Main entrance of the central market',
    lat: 9.9356,
    lng: 43.1834,
  },
  {
    name: 'Borama, Amoud University',
    landmark: 'Main gate, next to the bus stop',
    lat: 9.9628,
    lng: 43.2096,
  },
  { name: 'Borama, General Hospital', landmark: 'Outpatient entrance', lat: 9.9398, lng: 43.1789 },
  {
    name: 'Borama, Sheikh Ali Jowhar road',
    landmark: 'Blue gate opposite the pharmacy',
    lat: 9.9331,
    lng: 43.1872,
  },
  { name: 'Borama, Hodan', landmark: 'Behind the Hodan primary school', lat: 9.9288, lng: 43.1758 },
  {
    name: 'Borama, Badda Cas',
    landmark: 'Green house beside the water tank',
    lat: 9.9423,
    lng: 43.1904,
  },
  {
    name: 'Borama, Dila road',
    landmark: 'Petrol station at the junction',
    lat: 9.9247,
    lng: 43.1951,
  },
  {
    name: 'Borama, Airport road',
    landmark: 'Shop with the yellow sign',
    lat: 9.9476,
    lng: 43.1662,
  },
  {
    name: 'Borama, Masjid Jaamac',
    landmark: 'Shops on the east side of the mosque',
    lat: 9.9371,
    lng: 43.1816,
  },
  { name: 'Borama, Shirwac', landmark: 'Corner of the football pitch', lat: 9.9451, lng: 43.1748 },
  { name: 'Borama, Biyo Kulule', landmark: 'Near the new tarmac road', lat: 9.9213, lng: 43.1838 },
  {
    name: 'Borama, Sheedaha',
    landmark: 'Two-storey house with a red door',
    lat: 9.9502,
    lng: 43.1927,
  },
];

const PARCELS = [
  'Textbooks for Amoud University',
  'Mobile phone and charger',
  'Medicine from the pharmacy',
  'Fabric and two dresses',
  'Laptop in a padded bag',
  'Documents in an envelope',
  'Spare parts for a motorbike',
  'Baby clothes',
  'Camel milk, two bottles',
  'Kitchen utensils',
  'Shoes, one pair',
  'Perfume and incense (uunsi)',
];

const RECIPIENTS = [
  'Ayaan Warsame Nuur',
  'Abdiqani Mohamed Jibril',
  'Najma Hussein Aden',
  'Guled Ahmed Dirie',
  'Hibo Abdi Samatar',
  'Mustafe Ali Gaas',
  'Ifrah Yusuf Haybe',
  'Sakariye Omar Bulhan',
  'Khadra Ismail Roble',
  'Abdirisak Farah Kahin',
];

const WALK_INS = [
  'Faisal Abdi Kaariye',
  'Sagal Muse Bile',
  'Deeqa Hassan Gurey',
  'Ilyas Ahmed Waberi',
];

const FAILURES = [
  'Recipient did not answer the phone',
  'Address could not be found',
  'Recipient refused the parcel',
];

const DEMO_PHONE = (n: number) => `+2526390${String(n).padStart(5, '0')}`;

export interface DemoSummary {
  outcome: 'created' | 'already_exists';
  companies: number;
  people: number;
  deliveries: number;
}

type Status =
  | 'PENDING'
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

const PATH: Status[] = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];

/**
 * Creates the demo data in one transaction. Companies are approved by the first Super Admin,
 * or by a new "Demo Super Admin" when the database has none.
 */
export async function seedDemo(
  pool: pg.Pool,
  password: string,
  now = new Date(),
): Promise<DemoSummary> {
  const client = await pool.connect();
  const rand = rng(20261218);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  let people = 0;
  let deliveries = 0;
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('gaarsi.seed.demo'))`);
    const done = await client.query(
      `SELECT 1 FROM companies WHERE slug = 'demo-borama-express-logistics'`,
    );
    if (done.rowCount) {
      await client.query('ROLLBACK');
      return { outcome: 'already_exists', companies: 0, people: 0, deliveries: 0 };
    }
    const admin = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE platform_role = 'SUPER_ADMIN' ORDER BY created_at LIMIT 1`,
    );
    const hash = await hashPassword(password);
    // A database with no Super Admin yet (a fresh demo machine) gets a demo one, in the demo
    // phone range like every other demo account.
    let approver = admin.rows[0]?.id;
    if (!approver) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, phone, password_hash, platform_role, preferred_language)
         VALUES ('Demo Super Admin', $1, $2, 'SUPER_ADMIN', 'en') RETURNING id`,
        [DEMO_PHONE(99), hash],
      );
      approver = rows[0]!.id;
      people++;
    }

    const user = async (n: number, fullName: string, role: 'CUSTOMER' | 'NONE', lang = 'so') => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, phone, password_hash, platform_role, preferred_language)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [fullName, DEMO_PHONE(n), hash, role, lang],
      );
      people++;
      return rows[0]!.id;
    };

    const company = async (
      slug: string,
      name: string,
      phone: number,
      status: 'ACTIVE' | 'PENDING' | 'SUSPENDED',
      settings: { base: number; perKm: number; openPool: boolean },
      reason?: string,
    ) => {
      const approved = status !== 'PENDING';
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO companies (name, slug, contact_phone, contact_email, status, status_reason,
                                approved_by, approved_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          name,
          slug,
          DEMO_PHONE(phone),
          `${slug
            .replace(/^demo-/, '')
            .split('-')
            .slice(0, 2)
            .join('-')}@demo.gaarsi.example`,
          status,
          reason ?? null,
          approved ? approver : null,
          approved ? new Date(now.getTime() - 40 * 86_400_000) : null,
          new Date(now.getTime() - 45 * 86_400_000),
        ],
      );
      const id = rows[0]!.id;
      await client.query(
        `INSERT INTO company_settings (company_id, base_fee, per_km_fee, currency,
                                       max_concurrent_per_driver, assignment_timeout_min,
                                       open_pool_enabled)
         VALUES ($1, $2, $3, 'USD', 3, 60, $4)`,
        [id, settings.base, settings.perKm, settings.openPool],
      );
      return id;
    };

    const member = (companyId: string, userId: string, role: string) =>
      client.query(`INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`, [
        companyId,
        userId,
        role,
      ]);

    const driver = async (
      companyId: string,
      n: number,
      fullName: string,
      vehicle: string,
      plate: string,
      online: boolean,
      at?: Place,
    ) => {
      const userId = await user(n, fullName, 'NONE');
      await member(companyId, userId, 'DRIVER');
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO drivers (company_id, user_id, vehicle_type, plate_number, availability,
                              last_location, last_location_at)
         VALUES ($1, $2, $3, $4, $5,
                 CASE WHEN $6::float8 IS NULL THEN NULL
                      ELSE ST_SetSRID(ST_MakePoint($7, $6), 4326)::geography END,
                 CASE WHEN $6::float8 IS NULL THEN NULL ELSE $8::timestamptz END)
         RETURNING id`,
        [
          companyId,
          userId,
          vehicle,
          plate,
          online ? 'ONLINE' : 'OFFLINE',
          at?.lat ?? null,
          at?.lng ?? null,
          now,
        ],
      );
      return { id: rows[0]!.id, userId };
    };

    // Companies: two active in Borama, one waiting for approval, one suspended.
    const borama = await company(
      'demo-borama-express-logistics',
      'Borama Express Logistics',
      1,
      'ACTIVE',
      {
        base: 1,
        perKm: 0.5,
        openPool: true,
      },
    );
    const awdal = await company('demo-awdal-swift-couriers', 'Awdal Swift Couriers', 2, 'ACTIVE', {
      base: 1.5,
      perKm: 0.4,
      openPool: false,
    });
    const amoud = await company('demo-amoud-parcel-service', 'Amoud Parcel Service', 3, 'PENDING', {
      base: 1,
      perKm: 0.45,
      openPool: false,
    });
    await company(
      'demo-saylac-coast-cargo',
      'Saylac Coast Cargo',
      4,
      'SUSPENDED',
      { base: 2, perKm: 0.6, openPool: false },
      'Demo: suspended while its documents are renewed',
    );

    // Company people.
    const boramaAdmin = await user(11, 'Hodan Ahmed Farah', 'NONE', 'en');
    await member(borama, boramaAdmin, 'COMPANY_ADMIN');
    const boramaStaff = await user(12, 'Abdirahman Yusuf Elmi', 'NONE');
    await member(borama, boramaStaff, 'COMPANY_STAFF');
    const awdalAdmin = await user(21, 'Sahra Mohamed Ali', 'NONE', 'en');
    await member(awdal, awdalAdmin, 'COMPANY_ADMIN');
    const amoudAdmin = await user(31, 'Mukhtar Ibrahim Abdi', 'NONE');
    await member(amoud, amoudAdmin, 'COMPANY_ADMIN');

    // Drivers: most of Borama Express is online around town.
    const [market, uni, hospital, jowhar, hodan, baddaCas, dila, airport] = BORAMA as [
      Place,
      Place,
      Place,
      Place,
      Place,
      Place,
      Place,
      Place,
    ];
    const omar = await driver(
      borama,
      41,
      'Omar Abdi Hassan',
      'Motorbike',
      'SL B 2231',
      true,
      market,
    );
    const khadar = await driver(
      borama,
      42,
      'Khadar Jama Ismail',
      'Bajaj',
      'SL B 4410',
      true,
      jowhar,
    );
    const liban = await driver(
      borama,
      43,
      'Liban Osman Duale',
      'Toyota Probox',
      'SL B 7782',
      true,
      baddaCas,
    );
    const mahad = await driver(borama, 44, 'Mahad Said Egal', 'Motorbike', 'SL B 1905', false);
    const hamda = await driver(
      borama,
      45,
      'Hamda Nur Abdillahi',
      'Bajaj',
      'SL B 3360',
      true,
      hospital,
    );
    const awdalDrivers = [
      await driver(awdal, 51, 'Yonis Ahmed Gedi', 'Motorbike', 'SL B 5521', true, airport),
      await driver(awdal, 52, 'Bashir Ali Mire', 'Toyota Probox', 'SL B 6604', false),
    ];
    const boramaDrivers = [omar, khadar, liban, mahad, hamda];

    // Customers.
    const amina = await user(101, 'Amina Abdillahi Robleh', 'CUSTOMER', 'so');
    const customers = [
      amina,
      await user(102, 'Ayaan Warsame Nuur', 'CUSTOMER', 'en'),
      await user(103, 'Abdiqani Mohamed Jibril', 'CUSTOMER'),
      await user(104, 'Najma Hussein Aden', 'CUSTOMER'),
      await user(105, 'Guled Ahmed Dirie', 'CUSTOMER', 'en'),
    ];
    for (const [label, p] of [
      ['Home', hodan],
      ['Work', uni],
    ] as const) {
      await client.query(
        `INSERT INTO saved_places (user_id, label, point, address_text, landmark)
         VALUES ($1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, $6)`,
        [amina, label, p.lng, p.lat, p.name, p.landmark],
      );
    }

    // Deliveries.
    const settingsOf: Record<string, { base: number; perKm: number }> = {
      [borama]: { base: 1, perKm: 0.5 },
      [awdal]: { base: 1.5, perKm: 0.4 },
    };
    const minutes = (m: number) => new Date(now.getTime() - m * 60_000);

    const delivery = async (spec: {
      company: string;
      customer: string | null;
      drivers: { id: string; userId: string }[];
      status: Status;
      /** Minutes ago it was created. */
      age: number;
      from?: Place;
      to?: Place;
      driver?: { id: string; userId: string };
    }) => {
      const from = spec.from ?? pick(BORAMA);
      let to = spec.to ?? pick(BORAMA);
      while (to === from) to = pick(BORAMA);
      const fee = settingsOf[spec.company]!;
      const created = minutes(spec.age);
      const staff = spec.company === borama ? boramaStaff : awdalAdmin;
      const needsDriver = spec.status !== 'PENDING' && spec.status !== 'CANCELLED';
      const d = needsDriver ? (spec.driver ?? pick(spec.drivers)) : null;
      const reached = spec.status === 'FAILED' ? 4 : PATH.indexOf(spec.status);
      // One step every few minutes after creation; never later than now.
      const gap = Math.min(6 + rand() * 9, spec.age / (Math.max(reached, 1) + 2));
      const stepAt = (i: number) => new Date(created.getTime() + i * gap * 60_000);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO deliveries (
           company_id, customer_id, driver_id, tracking_code, status,
           pickup_point, pickup_text, pickup_landmark, dropoff_point, dropoff_text, dropoff_landmark,
           recipient_name, recipient_phone, parcel_description, size_category, notes,
           distance_m, fee_amount, currency, created_by,
           assigned_at, accepted_at, picked_up_at, delivered_at,
           failure_reason, cancelled_by, is_demo, created_at, updated_at,
           contact_name, contact_phone)
         SELECT $1, $2, $3, $4, $5,
                p, $8, $9, q, $12, $13,
                $14, $15, $16, $17, $18,
                round(ST_Distance(p, q))::int,
                round(($19 + $20 * ST_Distance(p, q) / 1000)::numeric, 2), 'USD', $21,
                $22, $23, $24, $25, $26, $27, true, $28, $29, $30, $31
           FROM (SELECT ST_SetSRID(ST_MakePoint($7, $6), 4326)::geography AS p,
                        ST_SetSRID(ST_MakePoint($11, $10), 4326)::geography AS q) pts
         RETURNING id`,
        [
          spec.company,
          spec.customer,
          d?.id ?? null,
          newTrackingCode(),
          spec.status,
          from.lat,
          from.lng,
          from.name,
          from.landmark,
          to.lat,
          to.lng,
          to.name,
          to.landmark,
          pick(RECIPIENTS),
          DEMO_PHONE(200 + Math.floor(rand() * 800)),
          pick(PARCELS),
          pick(['SMALL', 'SMALL', 'MEDIUM', 'MEDIUM', 'LARGE']),
          rand() < 0.3 ? 'Please call the recipient before arriving.' : null,
          fee.base,
          fee.perKm,
          spec.customer ?? staff,
          reached >= 1 ? stepAt(1) : null,
          reached >= 2 ? stepAt(2) : null,
          reached >= 3 ? stepAt(3) : null,
          spec.status === 'DELIVERED' ? stepAt(5) : null,
          spec.status === 'FAILED' ? pick(FAILURES) : null,
          spec.status === 'CANCELLED' ? (spec.customer ? 'CUSTOMER' : 'COMPANY') : null,
          created,
          spec.status === 'DELIVERED' ? stepAt(5) : created,
          // A walk-in or phone customer (no app account) is kept as a contact.
          spec.customer ? null : pick(WALK_INS),
          spec.customer ? null : DEMO_PHONE(1000 + Math.floor(rand() * 900)),
        ],
      );
      const id = rows[0]!.id;
      deliveries++;
      // The timeline (BR-02), in order, with who made each change.
      const event = (
        i: number,
        fromS: Status | null,
        toS: Status,
        actor: string | null,
        role: string | null,
        note: string | null = null,
      ) =>
        client.query(
          `INSERT INTO delivery_events (delivery_id, company_id, actor_user_id, actor_role,
                                        from_status, to_status, note, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, spec.company, actor, role, fromS, toS, note, i === 0 ? created : stepAt(i)],
        );
      await event(
        0,
        null,
        'PENDING',
        spec.customer ?? staff,
        spec.customer ? 'CUSTOMER' : 'COMPANY_STAFF',
      );
      if (spec.status === 'CANCELLED') {
        await event(
          1,
          'PENDING',
          'CANCELLED',
          spec.customer ?? staff,
          spec.customer ? 'CUSTOMER' : 'COMPANY_STAFF',
          'Plans changed',
        );
        return id;
      }
      const last = spec.status === 'FAILED' ? 4 : reached;
      for (let i = 1; i <= last; i++) {
        const byStaff = i === 1;
        await event(
          i,
          PATH[i - 1]!,
          PATH[i]!,
          byStaff ? staff : d!.userId,
          byStaff ? 'COMPANY_STAFF' : 'DRIVER',
        );
      }
      if (spec.status === 'FAILED')
        await event(5, 'IN_TRANSIT', 'FAILED', d!.userId, 'DRIVER', null);
      return id;
    };

    // History: the last 14 days, mostly delivered.
    for (let day = 14; day >= 1; day--) {
      const count = 2 + Math.floor(rand() * 4);
      for (let i = 0; i < count; i++) {
        const roll = rand();
        const status: Status = roll < 0.8 ? 'DELIVERED' : roll < 0.9 ? 'FAILED' : 'CANCELLED';
        const onBorama = rand() < 0.75;
        await delivery({
          company: onBorama ? borama : awdal,
          customer: rand() < 0.7 ? pick(customers) : null,
          drivers: onBorama ? boramaDrivers : awdalDrivers,
          status,
          age: day * 1440 - Math.floor(rand() * 600),
        });
      }
    }

    // Today: deliveries in every state, for the dashboards' alerts and the apps.
    const today: [Status, number, string | null, { id: string; userId: string } | undefined][] = [
      ['DELIVERED', 300, amina, omar],
      ['DELIVERED', 240, null, khadar],
      ['DELIVERED', 200, customers[2]!, liban],
      ['FAILED', 180, customers[3]!, hamda],
      ['IN_TRANSIT', 35, amina, omar],
      ['IN_TRANSIT', 28, customers[1]!, liban],
      ['PICKED_UP', 22, customers[4]!, khadar],
      ['ACCEPTED', 15, null, hamda],
      ['ASSIGNED', 6, amina, omar],
      ['ASSIGNED', 4, customers[2]!, khadar],
      ['PENDING', 26, customers[3]!, undefined], // waited long enough for the overview alert
      ['PENDING', 3, amina, undefined],
      ['PENDING', 1, null, undefined],
    ];
    for (const [status, age, customer, d] of today) {
      await delivery({ company: borama, customer, drivers: boramaDrivers, status, age, driver: d });
    }
    await delivery({
      company: awdal,
      customer: customers[1]!,
      drivers: awdalDrivers,
      status: 'IN_TRANSIT',
      age: 20,
      from: dila,
      to: uni,
    });

    await client.query('COMMIT');
    return { outcome: 'created', companies: 4, people, deliveries };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const config = loadConfig(process.env);
  if (config.NODE_ENV === 'production') throw new Error('Demo data is never added in production.');
  if (!config.DATABASE_URL) throw new Error('DATABASE_URL is not set (see .env.example).');
  const { password, created } = demoPassword();
  const pool = createPool(config.DATABASE_URL);
  try {
    const result = await seedDemo(pool, password);
    if (result.outcome === 'already_exists') {
      console.log('Demo data is already in this database; nothing changed.');
      return;
    }
    console.log(
      `Demo data added: ${result.companies} companies, ${result.people} people, ${result.deliveries} deliveries (all marked as demo).`,
    );
    console.log(
      created
        ? 'The demo password was generated and saved in .env.demo (repo root, git-ignored).'
        : 'Demo accounts use the password in DEMO_PASSWORD / .env.demo.',
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof ConfigError || err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
