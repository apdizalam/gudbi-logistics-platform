import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import { createCors } from './middleware/cors.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createRateLimiters, type RateLimits } from './middleware/rateLimit.js';
import { notFound } from './middleware/notFound.js';
import type { DatabaseHealthCheck } from './db/health.js';
import type pg from 'pg';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import type { AuthService } from './modules/auth/auth.service.js';
import type { CompanyService } from './modules/company/company.service.js';
import type { DriversService } from './modules/company/drivers.service.js';
import { createCompanyRouter } from './modules/company/company.routes.js';
import {
  createAvailableCompaniesRouter,
  createCompanyDeliveriesRouter,
  createCompanyReportsRouter,
  createDeliveriesRouter,
  createDriverRouter,
  createPlacesRouter,
} from './modules/deliveries/deliveries.routes.js';
import type { DeliveriesService } from './modules/deliveries/deliveries.service.js';
import type { ProfileService } from './modules/deliveries/profile.service.js';
import type { ReportsService } from './modules/deliveries/reports.service.js';
import {
  createIntegrationsRouter,
  createPartnerRouter,
} from './modules/integrations/integrations.routes.js';
import type { IntegrationsService } from './modules/integrations/integrations.service.js';
import { createGeocodingRouter } from './modules/geocoding/geocoding.routes.js';
import type { GeocodingService } from './modules/geocoding/geocoding.service.js';
import { createTrackingRouter } from './modules/tracking/tracking.routes.js';
import type { TrackingService } from './modules/tracking/tracking.service.js';
import type { DeliveryRouteService } from './modules/routing/delivery-route.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createMeRouter } from './modules/me/me.routes.js';
import { createOnboardingRouter } from './modules/onboarding/onboarding.routes.js';
import type { OnboardingService } from './modules/onboarding/onboarding.service.js';
import { logger } from './utils/logger.js';

export interface AppDeps {
  /** Database health check. Defaults to "not configured" (no database). */
  checkDatabase?: DatabaseHealthCheck;
  /** Auth endpoints are mounted only when a database-backed auth service is provided. */
  auth?: AuthService;
  /** Company Dashboard services (need auth too). */
  company?: CompanyService;
  drivers?: DriversService;
  /** Deliveries, the driver app and saved places (Phase 06). */
  deliveries?: DeliveriesService;
  profile?: ProfileService;
  reports?: ReportsService;
  integrations?: IntegrationsService;
  /** Live tracking (Phase 07). */
  tracking?: TrackingService;
  /** Road routes and arrival estimates for active deliveries (pgRouting). */
  routes?: DeliveryRouteService;
  /** Address and landmark search with a cache (task 135). */
  geocoding?: GeocodingService;
  /** Public company applications. */
  onboarding?: OnboardingService;
  /** Database pool for the Super Admin API (read-only platform queries). */
  adminPool?: pg.Pool;
  /** Browser origins allowed to call the API (CORS_ORIGINS). Default: none. */
  corsOrigins?: readonly string[];
  /** Overrides for rate limits (tests). Defaults follow SEC-07. */
  rateLimits?: Partial<RateLimits>;
  /**
   * Express "trust proxy" setting: how many proxies sit in front of the API. Needed behind a
   * load balancer so rate limits see the client's IP instead of the proxy's. Default: none.
   */
  trustProxy?: number;
}

/** App factory: builds a fresh Express app so tests can create isolated instances. */
export function createApp(deps: AppDeps = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  if (deps.trustProxy) app.set('trust proxy', deps.trustProxy);
  const limits = createRateLimiters(deps.rateLimits);

  // SEC-11: security headers. The API only serves JSON, so the strictest CSP applies.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(createCors(deps.corsOrigins ?? []));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 100 ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.use(createHealthRouter(deps.checkDatabase));
  app.use('/api', limits.api);
  if (deps.auth && deps.deliveries) {
    // Before the public /companies router, which would otherwise answer /available itself.
    app.use('/api/v1/companies', createAvailableCompaniesRouter(deps.auth, deps.deliveries));
  }
  if (deps.onboarding) {
    app.use('/api/v1/companies', createOnboardingRouter(deps.onboarding, limits));
  }
  if (deps.auth) {
    app.use('/api/v1/auth', createAuthRouter(deps.auth, limits));
    if (deps.profile) app.use('/api/v1/me/places', createPlacesRouter(deps.auth, deps.profile));
    app.use('/api/v1/me', createMeRouter(deps.auth));
    if (deps.adminPool) app.use('/api/v1/admin', createAdminRouter(deps.auth, deps.adminPool));
    if (deps.deliveries && deps.profile) {
      app.use('/api/v1/deliveries', createDeliveriesRouter(deps.auth, deps.deliveries));
      app.use(
        '/api/v1/company/deliveries',
        createCompanyDeliveriesRouter(deps.auth, deps.deliveries),
      );
      app.use('/api/v1/driver', createDriverRouter(deps.auth, deps.deliveries, deps.profile));
    }
    if (deps.reports)
      app.use('/api/v1/company', createCompanyReportsRouter(deps.auth, deps.reports));
    if (deps.integrations) {
      app.use('/api/v1/company', createIntegrationsRouter(deps.auth, deps.integrations));
      if (deps.deliveries)
        app.use('/api/v1/partner', createPartnerRouter(deps.integrations, deps.deliveries));
    }
    if (deps.company && deps.drivers) {
      app.use('/api/v1/company', createCompanyRouter(deps.auth, deps.company, deps.drivers));
    }
    if (deps.geocoding)
      app.use('/api/v1/geocode', createGeocodingRouter(deps.auth, deps.geocoding, limits.geocode));
    if (deps.tracking && deps.deliveries)
      app.use(
        '/api/v1',
        createTrackingRouter(deps.auth, deps.tracking, deps.deliveries, deps.routes),
      );
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
