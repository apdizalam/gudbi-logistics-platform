// Company integrations (Order 66): API keys (FR-INT-01), signed webhooks with retries
// (FR-INT-02) and the integration settings a Company Admin manages (FR-CMP-09).
import type pg from 'pg';
import { withScope } from '../../db/scope.js';
import { notFound } from '../../policies/index.js';
import type { TenantContext } from '../../types/request.js';
import { AppError } from '../../utils/appError.js';
import { logger } from '../../utils/logger.js';
import { readConfig } from '../admin/config-reader.js';
import { recordAudit } from '../audit/audit.js';
import type { DeliveryChange } from '../deliveries/deliveries.service.js';
import {
  hashApiKey,
  looksLikeApiKey,
  newApiKey,
  newWebhookSecret,
  signWebhook,
  type SecretBox,
} from './crypto.js';
import { checkWebhookUrl } from './url-safety.js';

const MAX_ACTIVE_KEYS = 10;
/** Minutes to wait before each retry; after the last, the attempt is marked FAILED. */
export const RETRY_MINUTES = [1, 5, 30, 120, 360] as const;
const SEND_TIMEOUT_MS = 5_000;
const LOG_PAGE = 50;

export interface IntegrationsOptions {
  /** AES key material for webhook secrets (WEBHOOK_ENCRYPTION_KEY). Without it, no webhooks. */
  secretBox?: SecretBox;
  production?: boolean;
  /** For tests: the HTTP client. */
  fetch?: typeof fetch;
}

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdBy: { id: string; fullName: string } | null;
}

type Ctx = { ip?: string };

export function createIntegrationsService(pool: pg.Pool, options: IntegrationsOptions = {}) {
  const send = options.fetch ?? fetch;
  const production = options.production ?? false;
  const scope = (tenant: TenantContext, userId: string) => ({
    companyId: tenant.companyId,
    userId,
  });

  const notConfigured = () =>
    new AppError(
      503,
      'WEBHOOKS_NOT_CONFIGURED',
      'Webhooks are not set up on this server yet (WEBHOOK_ENCRYPTION_KEY).',
    );

  async function listKeys(db: pg.PoolClient): Promise<ApiKeyView[]> {
    const { rows } = await db.query<{
      id: string;
      name: string;
      prefix: string;
      created_at: Date;
      last_used_at: Date | null;
      revoked_at: Date | null;
      created_by: string;
      full_name: string | null;
    }>(
      `SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, k.revoked_at, k.created_by,
              u.full_name
       FROM api_keys k LEFT JOIN users u ON u.id = k.created_by
       ORDER BY k.revoked_at IS NOT NULL, k.created_at DESC`,
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.prefix,
      createdAt: r.created_at.toISOString(),
      lastUsedAt: r.last_used_at?.toISOString() ?? null,
      revokedAt: r.revoked_at?.toISOString() ?? null,
      createdBy: r.full_name ? { id: r.created_by, fullName: r.full_name } : null,
    }));
  }

  /** Queues one event for the company's webhook, if it has one (inside the company's scope). */
  async function enqueue(db: pg.PoolClient, change: DeliveryChange): Promise<boolean> {
    const { rows } = await db.query<{ webhook_url: string | null }>(
      `SELECT webhook_url FROM company_settings WHERE company_id = $1`,
      [change.companyId],
    );
    if (!rows[0]?.webhook_url) return false;
    const type = change.from === null ? 'delivery.created' : 'delivery.status_changed';
    await db.query(
      `INSERT INTO webhook_deliveries (company_id, delivery_id, event_type, payload)
       VALUES ($1, $2, $3, $4)`,
      [
        change.companyId,
        change.deliveryId,
        type,
        {
          type,
          occurredAt: change.at,
          data: {
            deliveryId: change.deliveryId,
            trackingCode: change.trackingCode,
            status: change.status,
            previousStatus: change.from,
          },
        },
      ],
    );
    return true;
  }

  return {
    // ---- API keys (FR-INT-01) ----

    listKeys: (tenant: TenantContext, userId: string) =>
      withScope(pool, scope(tenant, userId), listKeys),

    /** The key is in this response only; afterwards only its prefix is known. */
    createKey: (tenant: TenantContext, userId: string, name: string, ctx: Ctx = {}) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        const { rows } = await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM api_keys WHERE revoked_at IS NULL`,
        );
        if (rows[0]!.n >= MAX_ACTIVE_KEYS)
          throw new AppError(
            409,
            'TOO_MANY_KEYS',
            `A company can have ${MAX_ACTIVE_KEYS} active keys. Revoke one first.`,
          );
        const { key, prefix, hash } = newApiKey();
        const created = await db.query<{ id: string }>(
          `INSERT INTO api_keys (company_id, name, prefix, key_hash, created_by)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [tenant.companyId, name, prefix, hash, userId],
        );
        const id = created.rows[0]!.id;
        await recordAudit(db, {
          action: 'api_key.created',
          actor: { userId, role: tenant.role },
          companyId: tenant.companyId,
          target: { type: 'api_key', id },
          metadata: { name, prefix },
          ip: ctx.ip ?? null,
        });
        const view = (await listKeys(db)).find((k) => k.id === id)!;
        return { apiKey: view, key };
      }),

    revokeKey: (tenant: TenantContext, userId: string, id: string, ctx: Ctx = {}) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        const { rows } = await db.query<{ name: string; prefix: string }>(
          `UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL
           RETURNING name, prefix`,
          [id],
        );
        if (!rows[0]) throw notFound(); // unknown, another company's, or already revoked
        await recordAudit(db, {
          action: 'api_key.revoked',
          actor: { userId, role: tenant.role },
          companyId: tenant.companyId,
          target: { type: 'api_key', id },
          metadata: { name: rows[0].name, prefix: rows[0].prefix },
          ip: ctx.ip ?? null,
        });
        return (await listKeys(db)).find((k) => k.id === id)!;
      }),

    /**
     * A partner's key → its company, when the key is valid, not revoked, the company ACTIVE and
     * the platform's partner API switched on. Null otherwise (the caller answers 401).
     */
    async resolveKey(
      raw: string,
    ): Promise<{ companyId: string; keyId: string; createdBy: string } | 'DISABLED' | null> {
      if (!looksLikeApiKey(raw)) return null;
      const client = await pool.connect();
      try {
        if (!(await readConfig(client, 'features.partnerApi'))) return 'DISABLED';
        const { rows } = await client.query<{
          key_id: string;
          company_id: string;
          created_by: string;
        }>(`SELECT key_id, company_id, created_by FROM gaarsi_api_key_company($1)`, [
          hashApiKey(raw),
        ]);
        const r = rows[0];
        return r ? { companyId: r.company_id, keyId: r.key_id, createdBy: r.created_by } : null;
      } finally {
        client.release();
      }
    },

    // ---- Webhook settings and log (FR-CMP-09) ----

    getWebhook: (tenant: TenantContext, userId: string) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        const { rows } = await db.query<{ webhook_url: string | null; has_secret: boolean }>(
          `SELECT webhook_url, webhook_secret_encrypted IS NOT NULL AS has_secret
           FROM company_settings WHERE company_id = $1`,
          [tenant.companyId],
        );
        return {
          url: rows[0]?.webhook_url ?? null,
          hasSecret: rows[0]?.has_secret ?? false,
          configured: Boolean(options.secretBox),
        };
      }),

    /** Sets the URL and a new signing secret, returned once. */
    setWebhook: (tenant: TenantContext, userId: string, url: string, ctx: Ctx = {}) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        if (!options.secretBox) throw notConfigured();
        const check = await checkWebhookUrl(url, production);
        if (!check.ok)
          throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
            { field: 'url', message: check.reason },
          ]);
        const secret = newWebhookSecret();
        await db.query(
          `UPDATE company_settings SET webhook_url = $2, webhook_secret_encrypted = $3
           WHERE company_id = $1`,
          [tenant.companyId, url, options.secretBox.seal(secret)],
        );
        await recordAudit(db, {
          action: 'company.settings_updated',
          actor: { userId, role: tenant.role },
          companyId: tenant.companyId,
          target: { type: 'company', id: tenant.companyId },
          metadata: { webhook: { url, signingKeyRotated: true } },
          ip: ctx.ip ?? null,
        });
        return { url, secret };
      }),

    removeWebhook: (tenant: TenantContext, userId: string, ctx: Ctx = {}) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        await db.query(
          `UPDATE company_settings SET webhook_url = NULL, webhook_secret_encrypted = NULL
           WHERE company_id = $1`,
          [tenant.companyId],
        );
        // Queued attempts would have nowhere to go.
        await db.query(
          `UPDATE webhook_deliveries SET status = 'FAILED', last_error = 'Webhook removed'
           WHERE status = 'PENDING'`,
        );
        await recordAudit(db, {
          action: 'company.settings_updated',
          actor: { userId, role: tenant.role },
          companyId: tenant.companyId,
          target: { type: 'company', id: tenant.companyId },
          metadata: { webhook: { url: null } },
          ip: ctx.ip ?? null,
        });
      }),

    webhookLog: (tenant: TenantContext, userId: string, before?: string) =>
      withScope(pool, scope(tenant, userId), async (db) => {
        const { rows } = await db.query<{
          id: string;
          event_type: string;
          delivery_id: string | null;
          tracking_code: string | null;
          status: string;
          attempts: number;
          next_attempt_at: Date;
          last_response_code: number | null;
          last_error: string | null;
          created_at: Date;
          updated_at: Date;
        }>(
          `SELECT w.id, w.event_type, w.delivery_id, d.tracking_code, w.status, w.attempts,
                  w.next_attempt_at, w.last_response_code, w.last_error, w.created_at,
                  w.updated_at
           FROM webhook_deliveries w LEFT JOIN deliveries d ON d.id = w.delivery_id
           WHERE ($1::timestamptz IS NULL OR w.created_at < $1)
           ORDER BY w.created_at DESC LIMIT $2`,
          [before ?? null, LOG_PAGE + 1],
        );
        const page = rows.slice(0, LOG_PAGE);
        return {
          data: page.map((r) => ({
            id: r.id,
            eventType: r.event_type,
            deliveryId: r.delivery_id,
            trackingCode: r.tracking_code,
            status: r.status,
            attempts: r.attempts,
            nextAttemptAt: r.status === 'PENDING' ? r.next_attempt_at.toISOString() : null,
            lastResponseCode: r.last_response_code,
            lastError: r.last_error,
            createdAt: r.created_at.toISOString(),
            updatedAt: r.updated_at.toISOString(),
          })),
          nextBefore:
            rows.length > LOG_PAGE ? page[page.length - 1]!.created_at.toISOString() : null,
        };
      }),

    // ---- The queue and the sender (FR-INT-02) ----

    /** Called for every committed delivery change. */
    onDeliveryChange: (change: DeliveryChange) =>
      withScope(pool, { companyId: change.companyId }, (db) => enqueue(db, change)),

    /**
     * Sends every due attempt once. 2xx is delivered; anything else (or no answer in 5 s) is
     * retried after 1, 5, 30, 120 and 360 minutes, then marked FAILED.
     */
    async processDue(limit = 50): Promise<{ sent: number; failed: number; retried: number }> {
      const result = { sent: 0, failed: 0, retried: 0 };
      const { rows: due } = await pool.query<{ id: string; company_id: string }>(
        `SELECT id, company_id FROM gaarsi_due_webhooks($1)`,
        [limit],
      );
      for (const item of due) {
        await withScope(pool, { companyId: item.company_id }, async (db) => {
          const { rows } = await db.query<{
            id: string;
            event_type: string;
            payload: unknown;
            attempts: number;
            status: string;
            webhook_url: string | null;
            webhook_secret_encrypted: string | null;
          }>(
            `SELECT w.id, w.event_type, w.payload, w.attempts, w.status, s.webhook_url,
                    s.webhook_secret_encrypted
             FROM webhook_deliveries w JOIN company_settings s ON s.company_id = w.company_id
             WHERE w.id = $1 FOR UPDATE OF w SKIP LOCKED`,
            [item.id],
          );
          const w = rows[0];
          if (!w || w.status !== 'PENDING') return; // another worker has it, or it is done
          const attempts = w.attempts + 1;
          const finish = async (code: number | null, error: string | null, ok: boolean) => {
            const last = attempts > RETRY_MINUTES.length;
            const status = ok ? 'SENT' : last ? 'FAILED' : 'PENDING';
            await db.query(
              `UPDATE webhook_deliveries
               SET status = $2, attempts = $3, last_response_code = $4, last_error = $5,
                   next_attempt_at = now() + make_interval(mins => $6)
               WHERE id = $1`,
              [w.id, status, attempts, code, error, ok || last ? 0 : RETRY_MINUTES[attempts - 1]],
            );
            if (ok) result.sent += 1;
            else if (last) result.failed += 1;
            else result.retried += 1;
          };
          if (!w.webhook_url || !w.webhook_secret_encrypted || !options.secretBox)
            return finish(null, 'No webhook configured', false);
          const check = await checkWebhookUrl(w.webhook_url, production);
          if (!check.ok) return finish(null, `URL ${check.reason}`, false);
          let secret: string;
          try {
            secret = options.secretBox.open(w.webhook_secret_encrypted);
          } catch {
            return finish(null, 'The signing secret cannot be read; set the webhook again', false);
          }
          const body = JSON.stringify({ id: w.id, ...(w.payload as object) });
          const timestamp = Math.floor(Date.now() / 1000);
          try {
            const res = await send(w.webhook_url, {
              method: 'POST',
              redirect: 'manual',
              signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'GAARSI-Webhooks/1.0',
                'X-Gaarsi-Event': w.event_type,
                'X-Gaarsi-Webhook-Id': w.id,
                'X-Gaarsi-Signature': signWebhook(secret, body, timestamp),
              },
              body,
            });
            await finish(res.status, res.ok ? null : `HTTP ${res.status}`, res.ok);
          } catch (err) {
            const name = (err as Error).name;
            await finish(
              null,
              name === 'TimeoutError' ? 'No answer within 5 seconds' : 'Could not connect',
              false,
            );
          }
        });
      }
      if (result.sent + result.failed + result.retried > 0)
        logger.info(result, 'Webhook attempts processed');
      return result;
    },
  };
}

export type IntegrationsService = ReturnType<typeof createIntegrationsService>;
