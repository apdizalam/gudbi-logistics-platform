// FR-INT-03: a mock partner system, the only "external company" GAARSI is integrated with.
// It stands in for a shop's own software: it receives GAARSI's signed webhooks and checks them,
// and it can send a delivery through the partner API.
//
//   pnpm mock:partner                 listen for webhooks on http://localhost:4800/webhooks
//   pnpm mock:partner create          create one demo delivery, then print its tracking code
//   pnpm mock:partner status <code>   read a delivery's status
//
// Environment (never printed): PARTNER_API_KEY (gk_…) for create/status, PARTNER_WEBHOOK_SECRET
// (whsec_…) to verify webhooks, GAARSI_API_URL (default http://localhost:4000),
// MOCK_PARTNER_PORT (default 4800).
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { verifyWebhook } from '../modules/integrations/crypto.js';

const api = process.env.GAARSI_API_URL ?? 'http://localhost:4000';
const port = Number(process.env.MOCK_PARTNER_PORT ?? 4800);
const [command, arg] = process.argv.slice(2);

function apiKey(): string {
  const key = process.env.PARTNER_API_KEY;
  if (!key) {
    console.error('Set PARTNER_API_KEY to a key from Company Dashboard → Settings → Integrations.');
    process.exit(1);
  }
  return key;
}

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${api}/api/v1/partner${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `mock-partner-${randomUUID()}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    console.error(`GAARSI answered ${res.status}:`, JSON.stringify(json.error ?? json));
    process.exit(1);
  }
  return json;
}

if (command === 'create') {
  // A demonstration order from "Hodan's Shop" in Borama (fictional).
  const { delivery } = await call('POST', '/deliveries', {
    customer: { fullName: "Hodan's Shop (demo partner)", phone: '+252634000510' },
    pickup: { lat: 9.9356, lng: 43.1828, text: "Hodan's Shop, Borama main market" },
    dropoff: { lat: 9.9512, lng: 43.1942, text: 'Amoud University gate', landmark: 'Main gate' },
    recipientName: 'Sahra Ahmed',
    recipientPhone: '+252634000511',
    parcelDescription: 'Demo order: two textbooks',
    sizeCategory: 'SMALL',
    notes: 'Created by the GAARSI mock partner (demonstration only)',
  });
  console.log(JSON.stringify(delivery, null, 2));
} else if (command === 'status') {
  if (!arg) {
    console.error('Usage: pnpm mock:partner status <tracking code>');
    process.exit(1);
  }
  console.log(JSON.stringify((await call('GET', `/deliveries/${arg}`)).delivery, null, 2));
} else {
  const secret = process.env.PARTNER_WEBHOOK_SECRET;
  if (!secret) console.warn('PARTNER_WEBHOOK_SECRET is not set: signatures cannot be checked.');
  createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/webhooks') {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const signature = req.headers['x-gaarsi-signature'];
      const valid =
        Boolean(secret) &&
        verifyWebhook(secret!, body, typeof signature === 'string' ? signature : undefined);
      let summary: string;
      try {
        const event = JSON.parse(body) as { type: string; data: Record<string, unknown> };
        summary = `${event.type} ${String(event.data.trackingCode)} → ${String(event.data.status)}`;
      } catch {
        summary = 'unreadable body';
      }
      console.log(`${new Date().toISOString()}  ${valid ? 'VALID  ' : 'INVALID'}  ${summary}`);
      // A real partner rejects what it cannot verify, so GAARSI retries later.
      res.writeHead(valid ? 200 : 401).end();
    });
  }).listen(port, () => {
    console.log(`Mock partner listening on http://localhost:${port}/webhooks (demo only)`);
  });
}
