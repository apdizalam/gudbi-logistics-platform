import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireAuth, requireCompanyRole } from '../../middleware/auth.js';
import { notFound } from '../../policies/index.js';
import { AppError } from '../../utils/appError.js';
import { validate } from '../../utils/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import { companyCreateSchema, idempotencyKeySchema } from '../deliveries/deliveries.schemas.js';
import type { DeliveriesService } from '../deliveries/deliveries.service.js';
import type { IntegrationsService } from './integrations.service.js';

const keyNameSchema = z.strictObject({ name: z.string().trim().min(2).max(60) });
const webhookSchema = z.strictObject({ url: z.string().trim().max(500) });
const logSchema = z.object({ before: z.iso.datetime({ offset: true }).optional() });
const trackingSchema = z.string().regex(/^[A-Za-z0-9]{10,16}$/);

/** /api/v1/company: API keys and webhook (FR-CMP-09). Company Admins only. */
export function createIntegrationsRouter(
  auth: AuthService,
  integrations: IntegrationsService,
): Router {
  const router = Router();
  const admin = [requireAuth(auth), requireCompanyRole('COMPANY_ADMIN')];

  router.get('/api-keys', ...admin, async (req, res) => {
    res.json({ data: await integrations.listKeys(req.tenant!, req.auth!.userId) });
  });

  router.post('/api-keys', ...admin, async (req, res) => {
    const { name } = validate(keyNameSchema, req.body);
    res.set('Cache-Control', 'no-store'); // the key is in this response only
    res
      .status(201)
      .json(await integrations.createKey(req.tenant!, req.auth!.userId, name, { ip: req.ip }));
  });

  router.delete('/api-keys/:id', ...admin, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw notFound();
    res.json({
      apiKey: await integrations.revokeKey(req.tenant!, req.auth!.userId, id.data, { ip: req.ip }),
    });
  });

  router.get('/webhook', ...admin, async (req, res) => {
    res.json({ webhook: await integrations.getWebhook(req.tenant!, req.auth!.userId) });
  });

  router.put('/webhook', ...admin, async (req, res) => {
    const { url } = validate(webhookSchema, req.body);
    res.set('Cache-Control', 'no-store'); // the signing secret is in this response only
    res.json({
      webhook: await integrations.setWebhook(req.tenant!, req.auth!.userId, url, { ip: req.ip }),
    });
  });

  router.delete('/webhook', ...admin, async (req, res) => {
    await integrations.removeWebhook(req.tenant!, req.auth!.userId, { ip: req.ip });
    res.status(204).end();
  });

  router.get('/webhooks/log', ...admin, async (req, res) => {
    const { before } = validate(logSchema, req.query);
    res.json(await integrations.webhookLog(req.tenant!, req.auth!.userId, before));
  });

  return router;
}

interface PartnerRequest extends Request {
  partner?: { companyId: string; keyId: string; createdBy: string };
}

/** `Authorization: Bearer gk_…` or `X-Api-Key: gk_…`. */
function requireApiKey(integrations: IntegrationsService): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    const raw =
      (typeof header === 'string' && /^Bearer (\S+)$/.exec(header)?.[1]) ||
      (typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : '');
    const found = raw ? await integrations.resolveKey(raw) : null;
    if (found === 'DISABLED')
      return next(new AppError(403, 'PARTNER_API_DISABLED', 'The partner API is turned off'));
    if (!found) return next(new AppError(401, 'INVALID_API_KEY', 'The API key is not valid'));
    (req as PartnerRequest).partner = found;
    next();
  };
}

/** /api/v1/partner: a company's own systems, with an API key (FR-INT-01). */
export function createPartnerRouter(
  integrations: IntegrationsService,
  deliveries: DeliveriesService,
): Router {
  const router = Router();
  router.use(requireApiKey(integrations));

  router.post('/deliveries', async (req, res) => {
    const { partner } = req as PartnerRequest;
    const rawKey = req.headers['idempotency-key'];
    let key: string | null = null;
    if (rawKey !== undefined) {
      const parsed = idempotencyKeySchema.safeParse(rawKey);
      if (!parsed.success)
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
          { field: 'Idempotency-Key', message: 'must be 8 to 100 letters, digits or . _ : -' },
        ]);
      key = parsed.data;
    }
    const input = validate(companyCreateSchema, req.body);
    const result = await deliveries.createForCompany(
      { companyId: partner!.companyId, role: 'COMPANY_ADMIN' },
      partner!.createdBy,
      input,
      key,
      { ip: req.ip, apiKeyId: partner!.keyId },
    );
    const d = result.delivery;
    res.status(result.created ? 201 : 200).json({
      delivery: await deliveries.byTrackingCode(partner!.companyId, d.trackingCode),
    });
  });

  router.get('/deliveries/:trackingCode', async (req, res) => {
    const code = trackingSchema.safeParse(req.params.trackingCode);
    if (!code.success) throw notFound();
    const { partner } = req as PartnerRequest;
    res.json({ delivery: await deliveries.byTrackingCode(partner!.companyId, code.data) });
  });

  return router;
}
