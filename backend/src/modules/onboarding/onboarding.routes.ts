import { Router } from 'express';
import type { RateLimiters } from '../../middleware/rateLimit.js';
import { validate } from '../../utils/validate.js';
import { registerCompanySchema } from './onboarding.schemas.js';
import type { OnboardingService } from './onboarding.service.js';

/** Public company application (no login). Shares the per-IP registration limit. */
export function createOnboardingRouter(
  onboarding: OnboardingService,
  limits: RateLimiters,
): Router {
  const router = Router();
  router.post('/register', limits.register, async (req, res) => {
    const input = validate(registerCompanySchema, req.body);
    res.status(201).json(await onboarding.registerCompany(input, { ip: req.ip }));
  });
  return router;
}
