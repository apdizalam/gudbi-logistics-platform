import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import type { RateLimiters } from '../../middleware/rateLimit.js';
import { validate } from '../../utils/validate.js';
import {
  changePasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
} from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(auth: AuthService, limits: RateLimiters): Router {
  const router = Router();
  // Responses carry tokens: never cache them.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', limits.register, async (req, res) => {
    const input = validate(registerSchema, req.body);
    res.status(201).json(await auth.register(input, { ip: req.ip }));
  });

  router.post('/login', ...limits.login, async (req, res) => {
    const input = validate(loginSchema, req.body);
    res.status(200).json(await auth.login(input, { ip: req.ip }));
  });

  router.post('/refresh', limits.auth, async (req, res) => {
    const input = validate(refreshSchema, req.body);
    res.status(200).json(await auth.refresh(input, { ip: req.ip }));
  });

  router.post('/logout', limits.auth, async (req, res) => {
    const input = validate(refreshSchema, req.body);
    await auth.logout(input, { ip: req.ip });
    res.status(204).end();
  });

  router.post(
    '/change-password',
    limits.auth,
    requireAuth(auth, { allowPasswordChangePending: true }),
    async (req, res) => {
      const input = validate(changePasswordSchema, req.body);
      res.json(await auth.changePassword(req.auth!.userId, input, { ip: req.ip }));
    },
  );

  return router;
}
