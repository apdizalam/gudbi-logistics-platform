// Company integrations (Order 66: FR-INT-01 to FR-INT-03, FR-CMP-09) through the real HTTP
// endpoints against gudbi_test: hashed API keys, the partner API, signed webhooks and retries,
// with a local HTTP server standing in for the partner (no external company is involved).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createDeliveriesService } from '../src/modules/deliveries/deliveries.service.js';
import { createProfileService } from '../src/modules/deliveries/profile.service.js';
import {
  createSecretBox,
  hashApiKey,
  newApiKey,
  signWebhook,
  verifyWebhook,
} from '../src/modules/integrations/crypto.js';
import {
  createIntegrationsService,
  type IntegrationsService,
} from '../src/modules/integrations/integrations.service.js';
import { checkWebhookUrl, isPrivateAddress } from '../src/modules/integrations/url-safety.js';
import { GENEROUS_LIMITS, newRunId, phoneFactory, testAppDatabaseUrl } from './helpers.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.TEST_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.TEST_DATABASE_URL;

const tokens = createTokenService({
  accessSecret: 'test-access-secret-that-is-long-enough-123456',
  refreshSecret: 'test-refresh-secret-that-is-long-enough-12345',
});
const runId = newRunId();
let seq = 0;
const newPhone = phoneFactory('75');
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash-for-tests';
const box = createSecretBox('test-webhook-encryption-key-that-is-long-enough');

describe('integration secrets (unit)', () => {
  it('signs webhooks so a partner can verify them, and rejects tampering and replays', () => {
    const body = JSON.stringify({ type: 'delivery.created' });
    const now = Math.floor(Date.now() / 1000);
    const header = signWebhook('whsec_test', body, now);
    expect(header).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(verifyWebhook('whsec_test', body, header, now)).toBe(true);
    expect(verifyWebhook('whsec_test', `${body} `, header, now)).toBe(false);
    expect(verifyWebhook('whsec_other', body, header, now)).toBe(false);
    expect(verifyWebhook('whsec_test', body, header, now + 600)).toBe(false); // too old
    expect(verifyWebhook('whsec_test', body, undefined, now)).toBe(false);
  });

  it('keeps webhook secrets encrypted, readable only with the same key', () => {
    const sealed = box.seal('whsec_abc');
    expect(sealed).not.toContain('whsec_abc');
    expect(box.seal('whsec_abc')).not.toBe(sealed); // a fresh IV each time
    expect(box.open(sealed)).toBe('whsec_abc');
    const other = createSecretBox('another-key-that-is-also-long-enough-123');
    expect(() => other.open(sealed)).toThrow();
  });

  it('makes API keys that are random, prefixed and stored only as a hash', () => {
    const a = newApiKey();
    const b = newApiKey();
    expect(a.key).toMatch(/^gk_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
    expect(a.key.startsWith(`gk_${a.prefix}_`)).toBe(true);
    expect(a.hash).toBe(hashApiKey(a.key));
    expect(a.key).not.toBe(b.key);
  });

  it('refuses webhook URLs that reach inside the network (SSRF)', async () => {
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.5'])
      expect(isPrivateAddress(ip), ip).toBe(true);
    expect(isPrivateAddress('::1')).toBe(true);
    expect(isPrivateAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    expect(await checkWebhookUrl('http://localhost:4800/webhooks', false)).toEqual({ ok: true });
    expect((await checkWebhookUrl('http://localhost:4800/webhooks', true)).ok).toBe(false);
    expect((await checkWebhookUrl('http://partner.example/hook', false)).ok).toBe(false);
    expect((await checkWebhookUrl('https://user:pw@partner.example/', false)).ok).toBe(false);
    expect((await checkWebhookUrl('https://127.0.0.1/hook', true)).ok).toBe(false);
  });
});

describe.skipIf(!url)('company integrations (integration)', () => {
  let pool: pg.Pool;
  let appPool: pg.Pool;
  let app: Express;
  let integrations: IntegrationsService;
  const listening = new Set<Promise<unknown>>();
  let receiver: Server;
  let receiverUrl: string;
  /** What the receiver answers next, and what it got. */
  const inbox: Array<{ body: string; signature: string | undefined; event: string | undefined }> =
    [];
  let answer = 200;
  let previousPartnerFlag: unknown;

  beforeAll(async () => {
    await migrate(url!, 'up');
    pool = createPool(url!);
    appPool = createPool(testAppDatabaseUrl());
    const deliveries = createDeliveriesService(appPool);
    integrations = createIntegrationsService(appPool, { secretBox: box });
    // The listener queues after the commit, outside the request; tests wait for it to finish
    // instead of guessing a delay (a fixed 100 ms was too short on a busy machine).
    deliveries.onChange((c) => {
      const queuing = integrations.onDeliveryChange(c).finally(() => listening.delete(queuing));
      listening.add(queuing);
    });
    app = createApp({
      auth: createAuthService(appPool, tokens),
      deliveries,
      profile: createProfileService(appPool),
      integrations,
      rateLimits: GENEROUS_LIMITS,
    });
    receiver = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        inbox.push({
          body: Buffer.concat(chunks).toString('utf8'),
          signature: req.headers['x-gudbi-signature'] as string | undefined,
          event: req.headers['x-gudbi-event'] as string | undefined,
        });
        res.writeHead(answer).end();
      });
    });
    await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
    receiverUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hooks`;
    const prev = await pool.query(
      `SELECT value FROM platform_config WHERE key = 'features.partnerApi'`,
    );
    previousPartnerFlag = prev.rows[0]?.value;
    await setPartnerApi(true);
  });
  afterAll(async () => {
    if (pool) {
      if (previousPartnerFlag === undefined)
        await pool.query(`DELETE FROM platform_config WHERE key = 'features.partnerApi'`);
      else await setPartnerApi(previousPartnerFlag as boolean);
    }
    await new Promise((resolve) => receiver?.close(resolve));
    await appPool?.end();
    await pool?.end();
  });

  async function setPartnerApi(on: boolean) {
    await pool.query(
      `INSERT INTO platform_config (key, value) VALUES ('features.partnerApi', $1::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify(on)],
    );
  }

  async function newUser(platformRole = 'NONE') {
    const { rows } = await pool.query(
      `INSERT INTO users (full_name, phone, password_hash, platform_role)
       VALUES ('Integration Test', $1, $2, $3) RETURNING id`,
      [newPhone(), HASH, platformRole],
    );
    return rows[0].id as string;
  }

  async function newCompany(status = 'ACTIVE') {
    const approver = await newUser('SUPER_ADMIN');
    const { rows } = await pool.query(
      `INSERT INTO companies (name, slug, status, approved_by, approved_at)
       VALUES ($1, $2, $3, $4, now()) RETURNING id`,
      [`Partner Co ${runId}-${++seq}`, `partner-co-${runId}-${seq}`, status, approver],
    );
    const id = rows[0].id as string;
    await pool.query(`INSERT INTO company_settings (company_id, base_fee) VALUES ($1, 2)`, [id]);
    const member = async (role: string) => {
      const u = await newUser();
      await pool.query(
        `INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)`,
        [id, u, role],
      );
      return u;
    };
    return { id, admin: await member('COMPANY_ADMIN'), staff: await member('COMPANY_STAFF') };
  }

  const bearer = async (userId: string) => {
    const { rows } = await pool.query(
      `SELECT platform_role, token_version FROM users WHERE id = $1`,
      [userId],
    );
    return `Bearer ${await tokens.signAccessToken({
      sub: userId,
      role: rows[0].platform_role,
      tv: rows[0].token_version,
    })}`;
  };

  const order = {
    customer: { fullName: "Hodan's Shop", phone: '+252634000520' },
    pickup: { lat: 9.9356, lng: 43.1828, text: 'Borama main market' },
    dropoff: { lat: 9.9512, lng: 43.1942, text: 'Amoud University gate' },
    recipientName: 'Sahra Ahmed',
    recipientPhone: '+252634000521',
    parcelDescription: 'Two textbooks',
    sizeCategory: 'SMALL',
  };

  let company: Awaited<ReturnType<typeof newCompany>>;
  beforeEach(async () => {
    company = await newCompany();
    answer = 200;
    inbox.length = 0;
  });

  async function createKey(c = company) {
    const res = await request(app)
      .post('/api/v1/company/api-keys')
      .set('Authorization', await bearer(c.admin))
      .send({ name: 'Shop system' });
    expect(res.status).toBe(201);
    return res.body as { key: string; apiKey: { id: string; prefix: string } };
  }

  describe('API keys (FR-INT-01)', () => {
    it('are shown once, listed by prefix only, stored as a hash, and audited', async () => {
      const { key, apiKey } = await createKey();
      expect(key.startsWith(`gk_${apiKey.prefix}_`)).toBe(true);
      const list = await request(app)
        .get('/api/v1/company/api-keys')
        .set('Authorization', await bearer(company.admin));
      expect(JSON.stringify(list.body)).not.toContain(key);
      expect(list.body.data).toMatchObject([
        { id: apiKey.id, name: 'Shop system', revokedAt: null },
      ]);
      const stored = await pool.query(`SELECT key_hash FROM api_keys WHERE id = $1`, [apiKey.id]);
      expect(stored.rows[0].key_hash).toBe(hashApiKey(key));
      const audit = await pool.query(`SELECT action FROM audit_logs WHERE target_id = $1`, [
        apiKey.id,
      ]);
      expect(audit.rows).toEqual([{ action: 'api_key.created' }]);
    });

    it('are managed by Company Admins only', async () => {
      const res = await request(app)
        .post('/api/v1/company/api-keys')
        .set('Authorization', await bearer(company.staff))
        .send({ name: 'Sneaky' });
      expect(res.status).toBe(403);
    });

    it('let a partner create and read its company’s deliveries', async () => {
      const { key, apiKey } = await createKey();
      const created = await request(app)
        .post('/api/v1/partner/deliveries')
        .set('Authorization', `Bearer ${key}`)
        .set('Idempotency-Key', `partner-${runId}-${seq}`)
        .send(order);
      expect(created.status).toBe(201);
      const d = created.body.delivery;
      expect(d).toMatchObject({ status: 'PENDING', recipientName: 'Sahra Ahmed' });
      expect(d).not.toHaveProperty('recipientPhone');
      const row = await pool.query(`SELECT company_id FROM deliveries WHERE id = $1`, [d.id]);
      expect(row.rows[0].company_id).toBe(company.id);
      const event = await pool.query(
        `SELECT actor_role FROM delivery_events WHERE delivery_id = $1`,
        [d.id],
      );
      expect(event.rows).toEqual([{ actor_role: 'PARTNER_API' }]);
      const audit = await pool.query(`SELECT metadata FROM audit_logs WHERE target_id = $1`, [
        d.id,
      ]);
      expect(audit.rows[0].metadata).toEqual({ via: 'api_key', integrationKeyId: apiKey.id });

      const read = await request(app)
        .get(`/api/v1/partner/deliveries/${d.trackingCode}`)
        .set('X-Api-Key', key);
      expect(read.status).toBe(200);
      expect(read.body.delivery.id).toBe(d.id);
      const lastUsed = await pool.query(`SELECT last_used_at FROM api_keys WHERE id = $1`, [
        apiKey.id,
      ]);
      expect(lastUsed.rows[0].last_used_at).not.toBeNull();
    });

    it("never reach another company's deliveries", async () => {
      const other = await newCompany();
      const theirs = await createKey(other);
      const made = await request(app)
        .post('/api/v1/partner/deliveries')
        .set('Authorization', `Bearer ${theirs.key}`)
        .send(order);
      const { key } = await createKey();
      const res = await request(app)
        .get(`/api/v1/partner/deliveries/${made.body.delivery.trackingCode}`)
        .set('Authorization', `Bearer ${key}`);
      expect(res.status).toBe(404);
    });

    it('stop working when revoked, for suspended companies, or when the platform turns them off', async () => {
      const { key, apiKey } = await createKey();
      const call = () =>
        request(app).get('/api/v1/partner/deliveries/GAAAAAAAAAAA').set('X-Api-Key', key);
      expect((await call()).status).toBe(404); // valid key, unknown delivery

      await setPartnerApi(false);
      const off = await call();
      await setPartnerApi(true);
      expect(off.status).toBe(403);
      expect(off.body.error.code).toBe('PARTNER_API_DISABLED');

      await pool.query(`UPDATE companies SET status = 'SUSPENDED' WHERE id = $1`, [company.id]);
      expect((await call()).status).toBe(401);
      await pool.query(`UPDATE companies SET status = 'ACTIVE' WHERE id = $1`, [company.id]);

      const revoked = await request(app)
        .delete(`/api/v1/company/api-keys/${apiKey.id}`)
        .set('Authorization', await bearer(company.admin));
      expect(revoked.body.apiKey.revokedAt).not.toBeNull();
      const after = await call();
      expect(after.status).toBe(401);
      expect(after.body.error.code).toBe('INVALID_API_KEY');

      for (const bad of ['', 'gk_short', `${key}x`]) {
        const res = await request(app)
          .get('/api/v1/partner/deliveries/GAAAAAAAAAAA')
          .set('X-Api-Key', bad);
        expect(res.status, bad).toBe(401);
      }
    });
  });

  describe('webhooks (FR-INT-02, FR-CMP-09)', () => {
    async function setWebhook(c = company, target = receiverUrl) {
      const res = await request(app)
        .put('/api/v1/company/webhook')
        .set('Authorization', await bearer(c.admin))
        .send({ url: target });
      expect(res.status).toBe(200);
      return res.body.webhook.secret as string;
    }

    async function newDelivery(c = company) {
      const res = await request(app)
        .post('/api/v1/company/deliveries')
        .set('Authorization', await bearer(c.staff))
        .send(order);
      expect(res.status).toBe(201);
      await Promise.all([...listening]);
      return res.body.delivery as { id: string; trackingCode: string };
    }

    const queued = async (deliveryId: string) =>
      (
        await pool.query(
          `SELECT id, status, attempts, last_response_code, last_error,
                  next_attempt_at > now() AS later
           FROM webhook_deliveries WHERE delivery_id = $1 ORDER BY created_at`,
          [deliveryId],
        )
      ).rows;

    it('stores the URL and an encrypted secret, shown once', async () => {
      const secret = await setWebhook();
      expect(secret).toMatch(/^whsec_/);
      const row = await pool.query(
        `SELECT webhook_url, webhook_secret_encrypted FROM company_settings WHERE company_id = $1`,
        [company.id],
      );
      expect(row.rows[0].webhook_url).toBe(receiverUrl);
      expect(row.rows[0].webhook_secret_encrypted).not.toContain(secret);
      expect(box.open(row.rows[0].webhook_secret_encrypted)).toBe(secret);
      const view = await request(app)
        .get('/api/v1/company/webhook')
        .set('Authorization', await bearer(company.admin));
      expect(view.body.webhook).toEqual({ url: receiverUrl, hasSecret: true, configured: true });
    });

    it('sends signed events the partner can verify', async () => {
      const secret = await setWebhook();
      const d = await newDelivery();
      const [row] = await queued(d.id);
      expect(row).toMatchObject({ status: 'PENDING', attempts: 0 });
      await integrations.processDue(500);
      expect(await queued(d.id)).toMatchObject([
        { status: 'SENT', attempts: 1, last_response_code: 200 },
      ]);
      const got = inbox.find((m) => m.body.includes(d.trackingCode))!;
      expect(got.event).toBe('delivery.created');
      expect(verifyWebhook(secret, got.body, got.signature)).toBe(true);
      expect(JSON.parse(got.body)).toMatchObject({
        id: row.id,
        type: 'delivery.created',
        data: { trackingCode: d.trackingCode, status: 'PENDING', previousStatus: null },
      });
    });

    it('retries after a failure, then gives up after the last attempt', async () => {
      await setWebhook();
      const d = await newDelivery();
      answer = 500;
      await integrations.processDue(500);
      expect(await queued(d.id)).toMatchObject([
        {
          status: 'PENDING',
          attempts: 1,
          last_response_code: 500,
          last_error: 'HTTP 500',
          later: true,
        },
      ]);
      // Not due yet: left alone.
      await integrations.processDue(500);
      expect((await queued(d.id))[0].attempts).toBe(1);

      // Due again, and the partner is back.
      answer = 200;
      await pool.query(
        `UPDATE webhook_deliveries SET next_attempt_at = now() WHERE delivery_id = $1`,
        [d.id],
      );
      await integrations.processDue(500);
      expect(await queued(d.id)).toMatchObject([{ status: 'SENT', attempts: 2 }]);

      // The last of six attempts fails: FAILED, no more retries.
      const e = await newDelivery();
      answer = 503;
      await pool.query(`UPDATE webhook_deliveries SET attempts = 5 WHERE delivery_id = $1`, [e.id]);
      await integrations.processDue(500);
      expect(await queued(e.id)).toMatchObject([{ status: 'FAILED', attempts: 6 }]);
    });

    it('records an unreachable partner as a failed attempt', async () => {
      const closed = createServer();
      await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
      const port = (closed.address() as AddressInfo).port;
      await new Promise((r) => closed.close(r));
      await setWebhook(company, `http://127.0.0.1:${port}/gone`);
      const d = await newDelivery();
      await integrations.processDue(500);
      expect(await queued(d.id)).toMatchObject([
        { status: 'PENDING', attempts: 1, last_error: 'Could not connect' },
      ]);
    });

    it('queues nothing for companies without a webhook, and shows the log to admins only', async () => {
      const d = await newDelivery();
      expect(await queued(d.id)).toEqual([]);
      await setWebhook();
      const e = await newDelivery();
      const log = await request(app)
        .get('/api/v1/company/webhooks/log')
        .set('Authorization', await bearer(company.admin));
      expect(log.status).toBe(200);
      expect(log.body.data).toMatchObject([
        { eventType: 'delivery.created', trackingCode: e.trackingCode, status: 'PENDING' },
      ]);
      const staff = await request(app)
        .get('/api/v1/company/webhooks/log')
        .set('Authorization', await bearer(company.staff));
      expect(staff.status).toBe(403);
    });

    it('refuses bad URLs, and removing the webhook stops pending attempts', async () => {
      const bad = await request(app)
        .put('/api/v1/company/webhook')
        .set('Authorization', await bearer(company.admin))
        .send({ url: 'http://partner.example/hook' });
      expect(bad.status).toBe(400);
      await setWebhook();
      const d = await newDelivery();
      const removed = await request(app)
        .delete('/api/v1/company/webhook')
        .set('Authorization', await bearer(company.admin));
      expect(removed.status).toBe(204);
      expect(await queued(d.id)).toMatchObject([
        { status: 'FAILED', last_error: 'Webhook removed' },
      ]);
    });

    it('cannot be set up when the server has no encryption key', async () => {
      const bare = createApp({
        auth: createAuthService(appPool, tokens),
        integrations: createIntegrationsService(appPool),
        rateLimits: GENEROUS_LIMITS,
      });
      const res = await request(bare)
        .put('/api/v1/company/webhook')
        .set('Authorization', await bearer(company.admin))
        .send({ url: receiverUrl });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('WEBHOOKS_NOT_CONFIGURED');
    });
  });
});
