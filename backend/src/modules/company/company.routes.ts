import { Router } from 'express';
import { requireAuth, requireCompanyRole } from '../../middleware/auth.js';
import type { AuthService } from '../auth/auth.service.js';
import { validate } from '../../utils/validate.js';
import type { CompanyService } from './company.service.js';
import { notFound } from '../../policies/index.js';
import {
  createStaffSchema,
  memberIdSchema,
  updateSettingsSchema,
  updateStaffSchema,
} from './company.schemas.js';
import { createDriverSchema, driverIdSchema, updateDriverSchema } from './drivers.schemas.js';
import type { DriversService } from './drivers.service.js';

/** Company Dashboard routes. Every route acts on the caller's own company only. */
export function createCompanyRouter(
  auth: AuthService,
  company: CompanyService,
  drivers: DriversService,
): Router {
  const router = Router();
  router.use(requireAuth(auth));

  router.get(
    '/settings',
    requireCompanyRole('COMPANY_ADMIN', 'COMPANY_STAFF'),
    async (req, res) => {
      res.json(await company.getSettings(req.tenant!));
    },
  );

  // Settings and staff accounts are for Company Admins only (permissions matrix, FR-CMP-10).
  router.patch('/settings', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    const input = validate(updateSettingsSchema, req.body);
    res.json(await company.updateSettings(req.tenant!, req.auth!.userId, input, { ip: req.ip }));
  });

  router.get('/staff', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    res.json({ data: await company.listStaff(req.tenant!, req.auth!.userId) });
  });

  router.post('/staff', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    const input = validate(createStaffSchema, req.body);
    // The response carries the temporary password: never cache it.
    res.set('Cache-Control', 'no-store');
    res
      .status(201)
      .json(await company.createStaff(req.tenant!, req.auth!.userId, input, { ip: req.ip }));
  });

  router.patch('/staff/:id', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    const id = memberIdSchema.safeParse(req.params.id);
    if (!id.success) throw notFound();
    const input = validate(updateStaffSchema, req.body);
    res.json({
      member: await company.updateStaff(req.tenant!, req.auth!.userId, id.data, input, {
        ip: req.ip,
      }),
    });
  });

  // Staff can view drivers; only admins create them (permissions matrix, FR-CMP-04).
  router.get('/drivers', requireCompanyRole('COMPANY_ADMIN', 'COMPANY_STAFF'), async (req, res) => {
    res.json({ data: await drivers.list(req.tenant!) });
  });

  router.post('/drivers', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    const input = validate(createDriverSchema, req.body);
    // The response carries the temporary password: never cache it.
    res.set('Cache-Control', 'no-store');
    res
      .status(201)
      .json(await drivers.create(req.tenant!, req.auth!.userId, input, { ip: req.ip }));
  });

  // Edit, deactivate or reactivate a driver: admins only (FR-CMP-04).
  router.patch('/drivers/:id', requireCompanyRole('COMPANY_ADMIN'), async (req, res) => {
    const id = driverIdSchema.safeParse(req.params.id);
    if (!id.success) throw notFound();
    const input = validate(updateDriverSchema, req.body);
    res.json({
      driver: await drivers.update(req.tenant!, req.auth!.userId, id.data, input, {
        ip: req.ip,
      }),
    });
  });

  return router;
}
