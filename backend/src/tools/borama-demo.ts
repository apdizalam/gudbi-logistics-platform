// Live Borama demonstration on two Android emulators (task 135), against the isolated local
// database gudbi_roads_lab (PostGIS + pgRouting + the Borama road network). Never production.
//
//   pnpm --filter backend demo:borama serve            backend on gudbi_roads_lab, port 4000
//   pnpm --filter backend demo:borama setup [--reset]  fictional company, admin, driver,
//                                                      customer and one assigned delivery
//   pnpm --filter backend demo:borama assign           re-assign it (unaccepted assignments
//                                                      return to PENDING after 10 minutes)
//   pnpm --filter backend demo:borama drive [--serial emulator-5554] [--speed 30] [--auto]
//   pnpm --filter backend demo:borama pause | resume | restart | stop
//
// The GPS is SIMULATED: `drive` moves the driver emulator's location (adb emu geo fix) along road
// coordinates computed by pgRouting. The driver app then sends those positions to the backend
// every 5 s exactly as it would from a real GPS, and the customer app receives them through the
// backend and Socket.IO. Nothing is injected into the customer app. Status changes are made by
// the driver in the app (or, with --auto, by this tool through the same driver API).
//
// Everything created is fictional and marked: slug "demo-borama-live", phones in the reserved
// demo range +25263900xxxx, is_demo = true. The shared demo password comes from .env.demo and
// is never printed.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { demoPassword } from '../db/demo-seed.js';
import { hashPassword } from '../modules/auth/password.js';
import { createRoutingService, type LatLng } from '../modules/routing/routing.service.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LAB = 'gudbi_roads_lab';
const API = 'http://localhost:4000/api/v1';
const CONTROL = `${ROOT}database/osm/borama-demo-control.txt`;
const LOG = `${ROOT}database/osm/borama-demo-log.csv`;
const SLUG = 'demo-borama-live';
const PHONE = {
  approver: '+252639000299',
  admin: '+252639000201',
  driver: '+252639000202',
  customer: '+252639000203',
};

/** OpenStreetMap landmarks (verified in the task 135 coverage audit). */
const PLACES = {
  municipality: { lat: 9.9393782, lng: 43.1806269, name: 'Borama Municipal Government' },
  regionalHospital: { lat: 9.9370788, lng: 43.1797892, name: 'Borama Regional Hospital' },
  amoudUniversity: { lat: 9.945823, lng: 43.2251859, name: 'Amoud University' },
};
const START = PLACES.municipality;
const PICKUP = PLACES.regionalHospital;
const DROPOFF = PLACES.amoudUniversity;

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
};

function loadEnv() {
  if (existsSync(`${ROOT}.env`)) process.loadEnvFile(`${ROOT}.env`);
  // Blank values mean unset, as in the backend's own configuration.
  for (const [k, v] of Object.entries(process.env)) if (v === '') delete process.env[k];
  if (process.env.NODE_ENV === 'production') {
    console.error('The Borama demo never runs in production.');
    process.exit(1);
  }
}

/** The same server and role as the given URL, on the lab database. Local servers only. */
function labUrl(url: string | undefined, name: string): string {
  if (!url) throw new Error(`${name} is not set`);
  const u = new URL(url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    throw new Error(`${name} is not a local database; the demo only uses ${LAB} on this computer`);
  u.pathname = `/${LAB}`;
  return u.toString();
}

// Access tokens expire after 15 minutes. A demo runs longer, so a token the API rejects is
// replaced by a fresh login for the same account, and later calls use the new one.
const accountOf = new Map<string, string>();
const renewed = new Map<string, string>();

async function call<T = Record<string, unknown>>(
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {},
  retry = true,
): Promise<T> {
  while (init.token && renewed.has(init.token)) init = { ...init, token: renewed.get(init.token) };
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { code?: string } };
  const phone = init.token ? accountOf.get(init.token) : undefined;
  if (res.status === 401 && retry && init.token && phone) {
    renewed.set(init.token, await login(phone));
    return call<T>(path, init, false);
  }
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${body.error?.code ?? ''}`);
  return body;
}

async function login(phone: string): Promise<string> {
  const body = await call<{ accessToken?: string; tokens?: { accessToken: string } }>(
    '/auth/login',
    { body: { phone, password: demoPassword().password } },
  );
  const token = body.accessToken ?? body.tokens?.accessToken;
  if (!token) throw new Error('login returned no access token');
  accountOf.set(token, phone);
  return token;
}

// ---------------------------------------------------------------------------------------------
// serve: the normal backend, on the lab database.

async function serve() {
  loadEnv();
  process.env.DATABASE_URL = labUrl(process.env.DATABASE_URL, 'DATABASE_URL');
  process.env.APP_DATABASE_URL = labUrl(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL');
  console.log(`GUDBI demo backend: database ${LAB} (isolated, local). Ctrl+C stops it.`);
  await import('../server.js');
}

// ---------------------------------------------------------------------------------------------
// setup: fictional people, then the delivery through the real company API.

async function setup() {
  loadEnv();
  const owner = new pg.Pool({
    connectionString: labUrl(process.env.DATABASE_URL, 'DATABASE_URL'),
    max: 2,
  });
  try {
    const db = (await owner.query<{ d: string }>('SELECT current_database() AS d')).rows[0]!.d;
    if (db !== LAB) throw new Error(`refusing to write to ${db}`);
    const hash = await hashPassword(demoPassword().password);
    const user = async (phone: string, fullName: string, role: string, lang: string) => {
      const found = await owner.query<{ id: string }>(`SELECT id FROM users WHERE phone = $1`, [
        phone,
      ]);
      if (found.rows[0]) return found.rows[0].id;
      const { rows } = await owner.query<{ id: string }>(
        `INSERT INTO users (full_name, phone, password_hash, platform_role, preferred_language)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [fullName, phone, hash, role, lang],
      );
      return rows[0]!.id;
    };
    const approver = await user(PHONE.approver, 'Demo Platform Admin', 'SUPER_ADMIN', 'en');
    const adminId = await user(PHONE.admin, 'Hodan Demo (company admin)', 'NONE', 'en');
    const driverUser = await user(PHONE.driver, 'Abdi Demo (driver)', 'NONE', 'en');
    const customerId = await user(PHONE.customer, 'Amina Demo (customer)', 'CUSTOMER', 'en');

    let company = (
      await owner.query<{ id: string }>(`SELECT id FROM companies WHERE slug = $1`, [SLUG])
    ).rows[0]?.id;
    if (!company) {
      company = (
        await owner.query<{ id: string }>(
          `INSERT INTO companies (name, slug, contact_phone, status, approved_by, approved_at)
           VALUES ('Borama Live Couriers (demo)', $1, $2, 'ACTIVE', $3, now()) RETURNING id`,
          [SLUG, PHONE.admin, approver],
        )
      ).rows[0]!.id;
      await owner.query(
        `INSERT INTO company_settings (company_id, base_fee, per_km_fee) VALUES ($1, 1.5, 0.5)`,
        [company],
      );
    }
    const member = (userId: string, role: string) =>
      owner.query(
        `INSERT INTO company_members (company_id, user_id, role)
         SELECT $1, $2, $3 WHERE NOT EXISTS (
           SELECT 1 FROM company_members WHERE company_id = $1 AND user_id = $2)`,
        [company, userId, role],
      );
    await member(adminId, 'COMPANY_ADMIN');
    await member(driverUser, 'DRIVER');
    let driverId = (
      await owner.query<{ id: string }>(`SELECT id FROM drivers WHERE user_id = $1`, [driverUser])
    ).rows[0]?.id;
    if (!driverId)
      driverId = (
        await owner.query<{ id: string }>(
          `INSERT INTO drivers (company_id, user_id, vehicle_type, availability)
           VALUES ($1, $2, 'Motorbike', 'ONLINE') RETURNING id`,
          [company, driverUser],
        )
      ).rows[0]!.id;
    else await owner.query(`UPDATE drivers SET availability = 'ONLINE' WHERE id = $1`, [driverId]);

    // One active delivery at a time.
    const open = (
      await owner.query<{ id: string; status: string }>(
        `SELECT id, status FROM deliveries
          WHERE company_id = $1 AND status NOT IN ('DELIVERED', 'CANCELLED', 'FAILED')`,
        [company],
      )
    ).rows;
    const adminToken = await login(PHONE.admin);
    if (open.length && !flag('reset')) {
      console.log(
        `An active demo delivery already exists (${open.length}). Run "setup --reset" to replace it.`,
      );
      return;
    }
    for (const d of open) {
      if (['PICKED_UP', 'IN_TRANSIT'].includes(d.status)) {
        await call(`/driver/deliveries/${d.id}/status`, {
          token: await login(PHONE.driver),
          body: { status: 'FAILED', reason: 'Demo reset' },
        });
      } else {
        await call(`/deliveries/${d.id}/cancel`, {
          token: adminToken,
          body: { reason: 'Demo reset' },
        });
      }
    }

    // The company creates the delivery (business model: company-created) and assigns it.
    const created = await call<{ delivery: { id: string; trackingCode: string } }>(
      '/company/deliveries',
      {
        token: adminToken,
        body: {
          customer: { fullName: 'Amina Demo (customer)', phone: PHONE.customer },
          pickup: { lat: PICKUP.lat, lng: PICKUP.lng, text: PICKUP.name },
          dropoff: { lat: DROPOFF.lat, lng: DROPOFF.lng, text: DROPOFF.name },
          recipientName: 'Amina Demo (customer)',
          recipientPhone: PHONE.customer,
          parcelDescription: 'Documents (demo parcel)',
          sizeCategory: 'SMALL',
          notes: 'Fictional demonstration delivery',
        },
      },
    );
    const id = created.delivery.id;
    // Stand-in for tasks 136/141 (not built yet): link the company-created delivery to the
    // customer's app account, so the customer app lists it. Lab database only.
    await owner.query(
      `UPDATE deliveries SET customer_id = $2, is_demo = true WHERE id = $1 AND company_id = $3`,
      [id, customerId, company],
    );
    await call(`/company/deliveries/${id}/assign`, { token: adminToken, body: { driverId } });
    writeFileSync(CONTROL, `run ${Date.now()}\n`);
    console.log('Demo ready (fictional data, database gudbi_roads_lab):');
    console.log(`  company   Borama Live Couriers (demo)`);
    console.log(`  driver    ${PHONE.driver}   customer ${PHONE.customer}   admin ${PHONE.admin}`);
    console.log(`  password  the DEMO_PASSWORD in .env.demo (not printed)`);
    console.log(
      `  delivery  ${created.delivery.trackingCode}: ${PICKUP.name} -> ${DROPOFF.name}, ASSIGNED`,
    );
  } finally {
    await owner.end();
  }
}

// ---------------------------------------------------------------------------------------------
// assign: (re)assign the demo delivery to the demo driver. The backend returns an assignment the
// driver has not accepted within 10 minutes to PENDING, so run this just before the demo.

async function assign() {
  loadEnv();
  const owner = new pg.Pool({
    connectionString: labUrl(process.env.DATABASE_URL, 'DATABASE_URL'),
    max: 1,
  });
  try {
    const row = (
      await owner.query<{ id: string; tracking_code: string; status: string; driver: string }>(
        `SELECT d.id, d.tracking_code, d.status, dr.id AS driver
           FROM deliveries d JOIN companies c ON c.id = d.company_id
           JOIN drivers dr ON dr.company_id = c.id
           JOIN users u ON u.id = dr.user_id AND u.phone = $2
          WHERE c.slug = $1 AND d.status NOT IN ('DELIVERED', 'CANCELLED', 'FAILED')
          ORDER BY d.created_at DESC LIMIT 1`,
        [SLUG, PHONE.driver],
      )
    ).rows[0];
    if (!row) throw new Error('no active demo delivery: run "setup" first');
    if (row.status !== 'PENDING') {
      console.log(`${row.tracking_code} is ${row.status}; nothing to assign.`);
      return;
    }
    await call(`/company/deliveries/${row.id}/assign`, {
      token: await login(PHONE.admin),
      body: { driverId: row.driver },
    });
    console.log(
      `${row.tracking_code} assigned to the demo driver. Accept it in the driver app within 10 minutes.`,
    );
  } finally {
    await owner.end();
  }
}

// ---------------------------------------------------------------------------------------------
// drive: simulated GPS along pgRouting roads, injected into the driver emulator.

const toRad = (d: number) => (d * Math.PI) / 180;
function meters(a: LatLng, b: LatLng): number {
  const x = toRad(b.lng - a.lng) * Math.cos(toRad((a.lat + b.lat) / 2));
  const y = toRad(b.lat - a.lat);
  return Math.sqrt(x * x + y * y) * 6_371_000;
}
const lengthOf = (path: LatLng[]) => path.slice(1).reduce((s, p, i) => s + meters(path[i]!, p), 0);
function pointAt(path: LatLng[], distance: number): LatLng {
  let left = distance;
  for (let i = 1; i < path.length; i++) {
    const seg = meters(path[i - 1]!, path[i]!);
    if (left <= seg && seg > 0) {
      const t = left / seg;
      return {
        lat: path[i - 1]!.lat + (path[i]!.lat - path[i - 1]!.lat) * t,
        lng: path[i - 1]!.lng + (path[i]!.lng - path[i - 1]!.lng) * t,
      };
    }
    left -= seg;
  }
  return path[path.length - 1]!;
}
function cutAt(path: LatLng[], distance: number): LatLng[] {
  const out: LatLng[] = [path[0]!];
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = meters(path[i - 1]!, path[i]!);
    if (run + seg >= distance) break;
    run += seg;
    out.push(path[i]!);
  }
  out.push(pointAt(path, distance));
  return out;
}
const minDistanceTo = (p: LatLng, path: LatLng[]) => Math.min(...path.map((q) => meters(p, q)));

function adb(serial: string, ...rest: string[]) {
  const exe = `${process.env.ANDROID_HOME ?? 'C:/Android/Sdk'}/platform-tools/adb.exe`;
  return spawnSync(exe, ['-s', serial, ...rest], { encoding: 'utf8', timeout: 10_000 });
}

async function drive() {
  loadEnv();
  const serial = option('serial', 'emulator-5554');
  const kmh = Number(option('speed', '30'));
  const auto = flag('auto');
  // Resume an interrupted run: --resume-leg 2 --resume-m 5500 continues leg 2 from 5,500 m.
  const resumeLeg = Number(option('resume-leg', '1'));
  const resumeM = Number(option('resume-m', '0'));
  const ping = adb(serial, 'emu', 'geo', 'fix', String(START.lng), String(START.lat));
  if (ping.status !== 0) throw new Error(`cannot reach the driver emulator ${serial}`);

  const app = new pg.Pool({
    connectionString: labUrl(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL'),
    max: 2,
  });
  const owner = new pg.Pool({
    connectionString: labUrl(process.env.DATABASE_URL, 'DATABASE_URL'),
    max: 1,
  });
  const routing = createRoutingService(app);
  if (!(await routing.status()).ready)
    throw new Error('pgRouting or the road network is not ready');
  const delivery = (
    await owner.query<{ id: string; tracking_code: string; status: string }>(
      `SELECT d.id, d.tracking_code, d.status FROM deliveries d JOIN companies c ON c.id = d.company_id
        WHERE c.slug = $1 AND d.status NOT IN ('DELIVERED', 'CANCELLED', 'FAILED')
        ORDER BY d.created_at DESC LIMIT 1`,
      [SLUG],
    )
  ).rows[0];
  if (!delivery) throw new Error('no active demo delivery: run "setup" first');
  const driverToken = await login(PHONE.driver);
  const customerToken = await login(PHONE.customer);

  // Road paths from pgRouting: start -> pickup, then pickup -> drop-off with a deliberate detour.
  const leg1 = await routing.route(START, PICKUP);
  const main = await routing.route(PICKUP, DROPOFF);
  if (!leg1 || !main) throw new Error('pgRouting found no route between the demo landmarks');
  const branchAt = lengthOf(main.path) * 0.35;
  const branch = pointAt(main.path, branchAt);
  const ahead = pointAt(main.path, branchAt + 80);
  const bearing = Math.atan2(ahead.lat - branch.lat, ahead.lng - branch.lng);
  let detour: LatLng[] | null = null;
  for (const offset of [400, -400, 600, -600]) {
    const side = bearing + Math.PI / 2;
    const w = {
      lat: branch.lat + (Math.sin(side) * offset) / 111_320,
      lng: branch.lng + (Math.cos(side) * offset) / (111_320 * Math.cos(toRad(branch.lat))),
    };
    const a = await routing.route(branch, w);
    const b = await routing.route(w, DROPOFF);
    if (!a || !b) continue;
    const off = Math.max(...a.path.map((p) => minDistanceTo(p, main.path)));
    if (off > 150) {
      detour = [...cutAt(main.path, branchAt), ...a.path, ...b.path];
      break;
    }
  }
  const leg2 = detour ?? main.path;
  const legs = [
    { name: 'to pickup', path: leg1.path },
    { name: 'to drop-off (with a deliberate different road)', path: leg2 },
  ];
  console.log(
    'SIMULATED GPS: emulator location injection along pgRouting roads (not a physical GPS test).',
  );
  console.log(
    `Delivery ${delivery.tracking_code}. Speed ${kmh} km/h. Leg 1 ${lengthOf(leg1.path).toFixed(0)} m (pgRouting ${leg1.distanceM.toFixed(0)} m); planned main route ${main.distanceM.toFixed(0)} m, driven leg 2 ${lengthOf(leg2).toFixed(0)} m${detour ? ' including the detour' : ' (no detour found)'}.`,
  );
  console.log(
    'Controls: p pause, r resume, s restart leg, q stop (or: demo:borama pause|resume|restart|stop).',
  );
  writeFileSync(
    LOG,
    'time,phase,lat,lng,driven_m,backend_available,backend_distance_m,backend_eta_s,backend_rerouted,backend_reason,status\n',
  );

  let paused = false;
  let stop = false;
  let restart = false;
  let controlAt = existsSync(CONTROL) ? statSync(CONTROL).mtimeMs : 0;
  const control = (c: string) => {
    if (c === 'p' || c === 'pause') {
      paused = true;
      console.log('Paused.');
    }
    if (c === 'r' || c === 'resume') {
      paused = false;
      console.log('Resumed.');
    }
    if (c === 's' || c === 'restart') {
      restart = true;
      console.log('Restarting this leg.');
    }
    if (c === 'q' || c === 'stop') {
      stop = true;
      console.log('Stopping.');
    }
  };
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.on('data', (b) => {
      const c = b.toString();
      if (c === '\u0003') stop = true;
      control(c);
    });
  }
  const readControl = () => {
    if (!existsSync(CONTROL)) return;
    const at = statSync(CONTROL).mtimeMs;
    if (at === controlAt) return;
    controlAt = at;
    control(readFileSync(CONTROL, 'utf8').split(/\s/)[0] ?? '');
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const status = async () =>
    (
      await call<{ delivery: { status: string } }>(`/deliveries/${delivery.id}`, {
        token: driverToken,
      })
    ).delivery.status;
  const backend = async (): Promise<Record<string, unknown>> => {
    const r = await call<{ route: Record<string, unknown> }>(`/deliveries/${delivery.id}/route`, {
      token: customerToken,
    });
    return r.route;
  };
  const waitFor = async (wanted: string[], action?: () => Promise<void>) => {
    if (auto && action && !wanted.includes(await status())) await action();
    let said = false;
    for (;;) {
      readControl();
      if (stop) return false;
      const s = await status();
      if (wanted.includes(s)) return true;
      if (!said) {
        said = true;
        console.log(`Waiting for the driver app: ${wanted.join(' or ')} (now ${s}).`);
      }
      await sleep(2000);
    }
  };

  // 1. The driver accepts in the app (location sharing starts at ACCEPTED).
  if (
    !(await waitFor(['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'], async () => {
      await call(`/driver/deliveries/${delivery.id}/accept`, { token: driverToken, body: {} });
    }))
  )
    return cleanup();

  const started = Date.now();
  for (const [index, leg] of legs.entries()) {
    if (index < resumeLeg - 1) continue;
    if (index === 1) {
      const ok = await waitFor(['PICKED_UP', 'IN_TRANSIT'], async () => {
        await call(`/driver/deliveries/${delivery.id}/status`, {
          token: driverToken,
          body: { status: 'PICKED_UP' },
        });
        await call(`/driver/deliveries/${delivery.id}/status`, {
          token: driverToken,
          body: { status: 'IN_TRANSIT' },
        });
      });
      if (!ok) return cleanup();
    }
    console.log(`Leg ${index + 1}: ${leg.name}.`);
    const total = lengthOf(leg.path);
    let driven = index === resumeLeg - 1 ? Math.max(0, resumeM) : 0;
    let lastReport = 0;
    while (driven < total) {
      readControl();
      if (stop) return cleanup();
      if (restart) {
        restart = false;
        driven = 0;
      }
      if (!paused) {
        // Realistic town speed: slower near the ends of a leg, a little variation otherwise.
        const nearEnd = Math.min(driven, total - driven) < 120 ? 0.5 : 1;
        driven = Math.min(total, driven + (kmh / 3.6) * nearEnd * (0.85 + Math.random() * 0.3));
        const p = pointAt(leg.path, driven);
        adb(serial, 'emu', 'geo', 'fix', p.lng.toFixed(6), p.lat.toFixed(6));
        if (Date.now() - lastReport >= 10_000) {
          lastReport = Date.now();
          const r = await backend().catch((e: Error): Record<string, unknown> => ({
            available: false,
            reason: e.message,
          }));
          const s = await status();
          appendFileSync(
            LOG,
            [
              new Date().toISOString(),
              `leg${index + 1}`,
              p.lat.toFixed(6),
              p.lng.toFixed(6),
              driven.toFixed(0),
              r.available,
              r.distanceM ?? '',
              r.durationS ?? '',
              r.rerouted ?? '',
              r.reason ?? '',
              s,
            ].join(',') + '\n',
          );
          console.log(
            `  ${((Date.now() - started) / 1000).toFixed(0)} s  driven ${driven.toFixed(0)}/${total.toFixed(0)} m  ` +
              (r.available
                ? `backend: ${Number(r.distanceM).toFixed(0)} m left, ETA ${(Number(r.durationS) / 60).toFixed(1)} min${r.rerouted ? ', REROUTED' : ''}`
                : `backend: no estimate (${String(r.reason)})`) +
              `  status ${s}`,
          );
        }
      }
      await sleep(1000);
    }
    console.log(`Arrived: ${index === 0 ? PICKUP.name : DROPOFF.name}.`);
  }
  // 10-11. The driver completes the delivery in the app.
  const done = await waitFor(['DELIVERED'], async () => {
    await call(`/driver/deliveries/${delivery.id}/status`, {
      token: driverToken,
      body: { status: 'DELIVERED', receivedBy: 'Amina Demo (customer)' },
    });
  });
  if (done) {
    // 12. Location sharing stops: the customer no longer gets a position, and no new points arrive.
    const before = Number(
      (
        await owner.query(`SELECT count(*) FROM location_points WHERE delivery_id = $1`, [
          delivery.id,
        ])
      ).rows[0].count,
    );
    await sleep(20_000);
    const after = Number(
      (
        await owner.query(`SELECT count(*) FROM location_points WHERE delivery_id = $1`, [
          delivery.id,
        ])
      ).rows[0].count,
    );
    const loc = await call<{ location: unknown }>(`/deliveries/${delivery.id}/location`, {
      token: customerToken,
    });
    console.log(
      `Delivered. Customer position after completion: ${loc.location === null ? 'none (hidden)' : 'STILL SHOWN'}. History points ${before} -> ${after} in 20 s after completion.`,
    );
  }
  return cleanup();

  async function cleanup() {
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    await app.end();
    await owner.end();
    console.log(`Log: ${LOG}`);
    process.exit(0);
  }
}

// ---------------------------------------------------------------------------------------------

async function main() {
  if (['pause', 'resume', 'restart', 'stop'].includes(command)) {
    writeFileSync(CONTROL, `${command} ${Date.now()}\n`);
    console.log(`Sent "${command}" to the running simulation.`);
    return;
  }
  if (command === 'serve') return serve();
  if (command === 'setup') return setup();
  if (command === 'assign') return assign();
  if (command === 'drive') return drive();
  console.log(
    'Usage: demo:borama serve | setup [--reset] | assign | drive [--serial S] [--speed KMH] [--auto] [--resume-leg N --resume-m M] | pause | resume | restart | stop',
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
