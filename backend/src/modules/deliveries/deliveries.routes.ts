import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireAuth, requireCompanyRole, requirePlatformRole } from '../../middleware/auth.js';
import { notFound } from '../../policies/index.js';
import { AppError } from '../../utils/appError.js';
import { validate } from '../../utils/validate.js';
import type { AuthService } from '../auth/auth.service.js';
import {
  assignSchema,
  cancelSchema,
  companyCreateSchema,
  customerCreateSchema,
  deliveryIdSchema,
  driverStatusSchema,
  idempotencyKeySchema,
  listSchema,
  quoteSchema,
  savePlaceSchema,
} from './deliveries.schemas.js';
import type { Caller, DeliveriesService } from './deliveries.service.js';
import type { ProfileService } from './profile.service.js';
import type { ReportsService } from './reports.service.js';

const idOf = (req: Request): string => {
  const id = deliveryIdSchema.safeParse(req.params.id);
  if (!id.success) throw notFound();
  return id.data;
};

/** The optional Idempotency-Key header (doc 12): a retried create returns the first delivery. */
function idempotencyKey(req: Request): string | null {
  const raw = req.headers['idempotency-key'];
  if (raw === undefined) return null;
  const key = idempotencyKeySchema.safeParse(raw);
  if (!key.success)
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are missing or invalid', [
      { field: 'Idempotency-Key', message: 'must be 8 to 100 letters, digits or . _ : -' },
    ]);
  return key.data;
}

/**
 * Customers act as themselves; company admins and staff (and drivers, where a route allows)
 * act for their one active company. Anyone else is refused.
 */
export function caller(...companyRoles: Parameters<typeof requireCompanyRole>): RequestHandler {
  const company = requireCompanyRole(...companyRoles);
  return (req, res, next) => {
    if (req.auth?.platformRole === 'CUSTOMER' && req.auth.memberships.length === 0) return next();
    company(req, res, next);
  };
}

export const callerOf = (req: Request): Caller =>
  req.tenant
    ? {
        kind: 'company',
        userId: req.auth!.userId,
        companyId: req.tenant.companyId,
        role: req.tenant.role,
      }
    : { kind: 'customer', userId: req.auth!.userId };

/** /api/v1/deliveries: customers' own deliveries, and the shared quote, detail and timeline. */
export function createDeliveriesRouter(auth: AuthService, deliveries: DeliveriesService): Router {
  const router = Router();
  router.use(requireAuth(auth));
  const customer = requirePlatformRole('CUSTOMER');

  router.post('/quote', caller('COMPANY_ADMIN', 'COMPANY_STAFF'), async (req, res) => {
    const input = validate(quoteSchema, req.body);
    res.json(await deliveries.quote(callerOf(req), input.companyId, input.pickup, input.dropoff));
  });

  router.post('/', customer, async (req, res) => {
    const key = idempotencyKey(req);
    const input = validate(customerCreateSchema, req.body);
    const result = await deliveries.createForCustomer(req.auth!.userId, input, key);
    res.status(result.created ? 201 : 200).json({ delivery: result.delivery });
  });

  router.get('/mine', customer, async (req, res) => {
    const list = validate(listSchema, req.query);
    res.json(await deliveries.listMine(req.auth!.userId, list));
  });

  const anyone = caller('COMPANY_ADMIN', 'COMPANY_STAFF', 'DRIVER');
  router.get('/:id', anyone, async (req, res) => {
    res.json({ delivery: await deliveries.get(callerOf(req), idOf(req)) });
  });

  router.get('/:id/events', anyone, async (req, res) => {
    res.json({ data: await deliveries.events(callerOf(req), idOf(req)) });
  });

  router.post('/:id/cancel', caller('COMPANY_ADMIN', 'COMPANY_STAFF'), async (req, res) => {
    const id = idOf(req);
    const { reason } = validate(cancelSchema, req.body ?? {});
    res.json({ delivery: await deliveries.cancel(callerOf(req), id, reason, { ip: req.ip }) });
  });

  return router;
}

/** /api/v1/company/deliveries: the dispatcher's view (FR-CMP-03, FR-CMP-05). */
export function createCompanyDeliveriesRouter(
  auth: AuthService,
  deliveries: DeliveriesService,
): Router {
  const router = Router();
  router.use(requireAuth(auth), requireCompanyRole('COMPANY_ADMIN', 'COMPANY_STAFF'));

  router.get('/', async (req, res) => {
    const list = validate(listSchema, req.query);
    res.json(await deliveries.listForCompany(req.tenant!, req.auth!.userId, list));
  });

  router.post('/', async (req, res) => {
    const key = idempotencyKey(req);
    const input = validate(companyCreateSchema, req.body);
    const result = await deliveries.createForCompany(req.tenant!, req.auth!.userId, input, key, {
      ip: req.ip,
    });
    res.status(result.created ? 201 : 200).json({ delivery: result.delivery });
  });

  router.get('/:id', async (req, res) => {
    res.json({ delivery: await deliveries.get(callerOf(req), idOf(req)) });
  });

  router.get('/:id/eligible-drivers', async (req, res) => {
    res.json({
      data: await deliveries.eligibleDrivers(req.tenant!, req.auth!.userId, idOf(req)),
    });
  });

  router.post('/:id/assign', async (req, res) => {
    const id = idOf(req);
    const { driverId } = validate(assignSchema, req.body);
    res.json({
      delivery: await deliveries.assign(req.tenant!, req.auth!.userId, id, driverId, {
        ip: req.ip,
      }),
    });
  });

  router.post('/:id/unassign', async (req, res) => {
    res.json({
      delivery: await deliveries.unassign(req.tenant!, req.auth!.userId, idOf(req), {
        ip: req.ip,
      }),
    });
  });

  return router;
}

const vehicleSchema = z.strictObject({
  vehicleType: z.string().trim().min(2).max(40),
  plateNumber: z
    .string()
    .trim()
    .max(20)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || v.length >= 2, 'must be at least 2 characters'),
});
const availabilitySchema = z.strictObject({ availability: z.enum(['ONLINE', 'OFFLINE']) });
const declineSchema = z.strictObject({ reason: z.string().trim().max(300).optional() });

/** /api/v1/driver: the driver app (FR-DRV-02 to FR-DRV-09). */
export function createDriverRouter(
  auth: AuthService,
  deliveries: DeliveriesService,
  profile: ProfileService,
): Router {
  const router = Router();
  router.use(requireAuth(auth), requireCompanyRole('DRIVER'));

  router.get('/me', async (req, res) => {
    res.json({ driver: await profile.driverMe(req.tenant!, req.auth!.userId) });
  });

  router.patch('/me', async (req, res) => {
    const input = validate(vehicleSchema, req.body);
    res.json({ driver: await profile.updateDriverMe(req.tenant!, req.auth!.userId, input) });
  });

  router.patch('/availability', async (req, res) => {
    const { availability } = validate(availabilitySchema, req.body);
    const driver = await profile.setAvailability(req.tenant!, req.auth!.userId, availability);
    res.json({ availability: driver.availability, driver });
  });

  router.get('/deliveries', async (req, res) => {
    const list = validate(listSchema, req.query);
    res.json(await deliveries.listForDriver(req.tenant!, req.auth!.userId, list));
  });

  router.get('/pool', async (req, res) => {
    res.json(await deliveries.pool(req.tenant!, req.auth!.userId));
  });

  router.post('/pool/:id/claim', async (req, res) => {
    res.json({ delivery: await deliveries.claim(req.tenant!, req.auth!.userId, idOf(req)) });
  });

  router.post('/deliveries/:id/accept', async (req, res) => {
    res.json({ delivery: await deliveries.accept(req.tenant!, req.auth!.userId, idOf(req)) });
  });

  router.post('/deliveries/:id/decline', async (req, res) => {
    const id = idOf(req);
    const { reason } = validate(declineSchema, req.body ?? {});
    res.json(await deliveries.decline(req.tenant!, req.auth!.userId, id, reason ?? null));
  });

  router.post('/deliveries/:id/status', async (req, res) => {
    const id = idOf(req);
    const input = validate(driverStatusSchema, req.body);
    res.json({
      delivery: await deliveries.updateStatus(req.tenant!, req.auth!.userId, id, input),
    });
  });

  return router;
}

/** /api/v1/me/places: a customer's saved places (FR-CUS-09). */
export function createPlacesRouter(auth: AuthService, profile: ProfileService): Router {
  const router = Router();
  router.use(requireAuth(auth), requirePlatformRole('CUSTOMER'));

  router.get('/', async (req, res) => {
    res.json({ places: await profile.places(req.auth!.userId) });
  });

  router.post('/', async (req, res) => {
    const input = validate(savePlaceSchema, req.body);
    res.status(201).json({ place: await profile.savePlace(req.auth!.userId, input) });
  });

  router.delete('/:id', async (req, res) => {
    await profile.deletePlace(req.auth!.userId, idOf(req));
    res.status(204).end();
  });

  return router;
}

/** GET /api/v1/companies/available: ACTIVE companies a customer may send with (BR-10). */
export function createAvailableCompaniesRouter(
  auth: AuthService,
  deliveries: DeliveriesService,
): Router {
  const router = Router();
  router.get(
    '/available',
    requireAuth(auth),
    requirePlatformRole('CUSTOMER'),
    async (_req, res) => {
      res.json({ companies: await deliveries.availableCompanies() });
    },
  );
  return router;
}

const reportSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    format: z.enum(['json', 'csv']).default('json'),
  })
  .refine((r) => r.from <= r.to, { message: 'must be on or after "from"', path: ['to'] });
const companyAuditSchema = z.object({
  action: z
    .string()
    .regex(/^[a-z_]+(\.[a-z_]+)?$/)
    .optional(),
  cursor: z.string().max(200).optional(),
});

/** /api/v1/company: dashboard counts, reports and the audit log (FR-CMP-02, FR-CMP-07). */
export function createCompanyReportsRouter(auth: AuthService, reports: ReportsService): Router {
  const router = Router();
  const staff = [requireAuth(auth), requireCompanyRole('COMPANY_ADMIN', 'COMPANY_STAFF')];

  router.get('/dashboard', ...staff, async (req, res) => {
    res.json(await reports.dashboard(req.tenant!, req.auth!.userId));
  });

  router.get('/reports/summary', ...staff, async (req, res) => {
    const { format, ...range } = validate(reportSchema, req.query);
    if (format === 'csv') {
      const csv = await reports.csv(req.tenant!, req.auth!.userId, range);
      res
        .type('text/csv; charset=utf-8')
        .set(
          'Content-Disposition',
          `attachment; filename="gaarsi-deliveries-${range.from}-to-${range.to}.csv"`,
        )
        .set('Cache-Control', 'no-store')
        .send(csv);
      return;
    }
    res.json(await reports.summary(req.tenant!, req.auth!.userId, range));
  });

  router.get(
    '/audit-logs',
    requireAuth(auth),
    requireCompanyRole('COMPANY_ADMIN'),
    async (req, res) => {
      const filter = validate(companyAuditSchema, req.query);
      res.json(await reports.auditLogs(req.tenant!, req.auth!.userId, filter));
    },
  );

  return router;
}
