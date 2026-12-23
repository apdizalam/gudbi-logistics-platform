// Simulated driver GPS for the demo data (pnpm demo:drive), so the live maps move for demos
// and screenshots without a phone on the road.
//
// It signs in as each demo driver through the real API, goes online, and sends a position
// every 5 seconds along the route of their accepted, picked-up or in-transit DEMO deliveries,
// exactly as the driver app does. It refuses anything that is not a demo record, never runs
// against production, and prints no password. Positions are labelled as simulated in the log;
// the deliveries themselves are marked as demo in every app.
//
//   pnpm demo:drive                      # API at http://localhost:4000
//   API_URL=http://localhost:4000 pnpm demo:drive
import { demoPassword } from '../db/demo-seed.js';

const API = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const EVERY_MS = 5_000;
/** Steps from pickup to destination (about 4 minutes at one step every 5 s). */
const STEPS = 48;
/** Demo driver phones (pnpm db:demo): Borama Express and Awdal Swift. */
const DRIVERS = ['41', '42', '43', '44', '45', '51', '52'].map((n) => `+2526390000${n}`);

if (process.env.NODE_ENV === 'production') {
  console.error('The demo GPS simulator never runs in production.');
  process.exit(1);
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(API)) {
  console.error('The demo GPS simulator only talks to a local API (localhost).');
  process.exit(1);
}

interface Point {
  lat: number;
  lng: number;
}
interface Job {
  id: string;
  trackingCode: string;
  status: string;
  isDemo: boolean;
  pickup: Point | null;
  dropoff: Point | null;
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const res = await fetch(`${API}/api/v1${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { code: string } };
  if (!res.ok) throw new Error(`${path}: ${res.status} ${body.error?.code ?? ''}`.trim());
  return body;
}

/** A gentle bend between two points, so the marker does not move on a ruler line. */
function along(a: Point, b: Point, t: number): Point {
  const bend = Math.sin(Math.PI * t) * 0.0012;
  return {
    lat: a.lat + (b.lat - a.lat) * t + bend * (b.lng - a.lng > 0 ? 1 : -1),
    lng: a.lng + (b.lng - a.lng) * t - bend * (b.lat - a.lat > 0 ? 1 : -1),
  };
}

function heading(a: Point, b: Point): number {
  const deg = (Math.atan2(b.lng - a.lng, b.lat - a.lat) * 180) / Math.PI;
  return (deg + 360) % 360;
}

type TokenBody = {
  accessToken?: string;
  refreshToken?: string;
  tokens?: { accessToken: string; refreshToken: string };
};
const tokensOf = (b: TokenBody) => ({
  token: (b.accessToken ?? b.tokens?.accessToken)!,
  refreshToken: (b.refreshToken ?? b.tokens?.refreshToken)!,
});

/** Milliseconds until a JWT expires (its `exp`), read without verifying. */
function expiresInMs(jwt: string): number {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()) as {
      exp?: number;
    };
    return payload.exp ? payload.exp * 1000 - Date.now() : Infinity;
  } catch {
    return 0;
  }
}

async function main() {
  const { password, created } = demoPassword();
  if (created) {
    console.error('No demo password was found: run pnpm db:demo first.');
    process.exit(1);
  }

  const drivers: Array<{
    phone: string;
    token: string;
    refreshToken: string;
    job: Job;
    step: number;
  }> = [];
  for (const phone of DRIVERS) {
    let token: string;
    let refreshToken: string;
    try {
      ({ token, refreshToken } = tokensOf(
        await call<TokenBody>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ phone, password }),
        }),
      ));
    } catch {
      continue; // not a demo driver in this database
    }
    const { data } = await call<{ data: Job[] }>('/driver/deliveries?limit=50', { token });
    const job = data.find(
      (j) =>
        j.isDemo &&
        ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(j.status) &&
        j.pickup &&
        j.dropoff,
    );
    if (!job) continue;
    await call('/driver/availability', {
      method: 'PATCH',
      token,
      body: JSON.stringify({ availability: 'ONLINE' }),
    });
    // In transit starts halfway: the parcel is already on its way.
    drivers.push({
      phone,
      token,
      refreshToken,
      job,
      step: job.status === 'IN_TRANSIT' ? STEPS / 2 : 0,
    });
    console.log(
      `Simulated GPS (demo): driver ${phone.slice(-2)} on ${job.trackingCode} (${job.status})`,
    );
  }
  if (!drivers.length) {
    console.log('No demo driver has an accepted, picked-up or in-transit demo delivery.');
    return;
  }

  const tick = async () => {
    // Access tokens are short-lived: renew at most one per tick, so the drivers spread their
    // refreshes and stay under the sign-in rate limit.
    const due = drivers.find((d) => expiresInMs(d.token) < 90_000);
    if (due) {
      try {
        ({ token: due.token, refreshToken: due.refreshToken } = tokensOf(
          await call<TokenBody>('/auth/refresh', {
            method: 'POST',
            body: JSON.stringify({ refreshToken: due.refreshToken }),
          }),
        ));
      } catch (err) {
        console.warn(`Simulated GPS (demo): token refresh postponed (${(err as Error).message})`);
      }
    }
    for (const d of drivers) {
      const t = (d.step % (STEPS + 1)) / STEPS;
      const here = along(d.job.pickup!, d.job.dropoff!, t);
      const next = along(d.job.pickup!, d.job.dropoff!, Math.min(1, t + 1 / STEPS));
      try {
        await call('/driver/location', {
          method: 'POST',
          token: d.token,
          body: JSON.stringify({
            deliveryId: d.job.id,
            lat: Number(here.lat.toFixed(6)),
            lng: Number(here.lng.toFixed(6)),
            accuracy: 6,
            speed: 7.5,
            heading: Math.round(heading(here, next)) % 360,
          }),
        });
      } catch (err) {
        console.warn(
          `Simulated GPS (demo): ${d.job.trackingCode} skipped (${(err as Error).message})`,
        );
      }
      // Back and forth along the route, for as long as the simulator runs.
      d.step = d.step >= STEPS ? 0 : d.step + 1;
    }
  };
  await tick();
  const timer = setInterval(() => void tick(), EVERY_MS);
  console.log('Sending simulated demo positions every 5 seconds. Press Ctrl+C to stop.');
  process.on('SIGINT', () => {
    clearInterval(timer);
    process.exit(0);
  });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
