import { Router } from 'express';
import { requireAuth, requireCompanyRole } from '../../middleware/auth.js';
import { validate } from '../../utils/validate.js';
import { caller, callerOf } from '../deliveries/deliveries.routes.js';
import { deliveryIdSchema } from '../deliveries/deliveries.schemas.js';
import type { DeliveriesService } from '../deliveries/deliveries.service.js';
import type { AuthService } from '../auth/auth.service.js';
import { locationSchema } from './tracking.schemas.js';
import type { TrackingService } from './tracking.service.js';

/**
 * Live tracking over REST (Phase 07). The socket carries the same data faster; REST stays the
 * source of truth and the fallback when the connection drops (NFR-04).
 */
export function createTrackingRouter(
  auth: AuthService,
  tracking: TrackingService,
  deliveries: DeliveriesService,
): Router {
  const router = Router();

  // BR-07 / PRV-01: a driver's position, only for their own active delivery.
  router.post(
    '/driver/location',
    requireAuth(auth),
    requireCompanyRole('DRIVER'),
    async (req, res) => {
      const input = validate(locationSchema, req.body);
      const update = await tracking.ingest(req.tenant!, req.auth!.userId, input);
      res.status(201).json({ location: update });
    },
  );

  // FR-CUS-04 / PRV-02: the driver's latest position, for whoever may read the delivery.
  router.get(
    '/deliveries/:id/location',
    requireAuth(auth),
    caller('COMPANY_ADMIN', 'COMPANY_STAFF', 'DRIVER'),
    async (req, res) => {
      const id = validate(deliveryIdSchema, req.params.id);
      const who = callerOf(req);
      // The same rules as reading the delivery (a driver sees only their own assignments).
      await deliveries.get(who, id);
      res.json(
        await tracking.latest(
          who.kind === 'company'
            ? { companyId: who.companyId, userId: who.userId }
            : { userId: who.userId },
          id,
        ),
      );
    },
  );

  // FR-CMP-06: the company's live map.
  router.get(
    '/company/live',
    requireAuth(auth),
    requireCompanyRole('COMPANY_ADMIN', 'COMPANY_STAFF'),
    async (req, res) => {
      res.json(await tracking.live(req.tenant!, req.auth!.userId));
    },
  );

  return router;
}
