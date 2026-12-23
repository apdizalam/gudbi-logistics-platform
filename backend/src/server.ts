import { createApp } from './app.js';
import { ConfigError, loadConfig, loadDotEnv } from './config/env.js';
import { APP_VERSION } from './config/version.js';
import { randomBytes } from 'node:crypto';
import { createDatabaseHealthCheck } from './db/health.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createCompanyService } from './modules/company/company.service.js';
import { createDriversService } from './modules/company/drivers.service.js';
import { createDeliveriesService } from './modules/deliveries/deliveries.service.js';
import { createProfileService } from './modules/deliveries/profile.service.js';
import { createReportsService } from './modules/deliveries/reports.service.js';
import { createSecretBox } from './modules/integrations/crypto.js';
import { createIntegrationsService } from './modules/integrations/integrations.service.js';
import { createOnboardingService } from './modules/onboarding/onboarding.service.js';
import { createTrackingService } from './modules/tracking/tracking.service.js';
import { createRoutingProvider } from './modules/routing/provider.js';
import { createNominatimGeocoder } from './modules/geocoding/nominatim.js';
import {
  createGeocodingService,
  createPgGeocodeCache,
} from './modules/geocoding/geocoding.service.js';
import { createDeliveryRouteService } from './modules/routing/delivery-route.js';
import { createRealtime } from './sockets/realtime.js';
import { createTokenService } from './modules/auth/tokens.js';
import { createPool } from './db/pool.js';
import { logger } from './utils/logger.js';

let config;
try {
  loadDotEnv();
  config = loadConfig(process.env);
} catch (err) {
  // Fail fast with a readable message; never print variable values.
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

if (config.LOG_LEVEL) logger.level = config.LOG_LEVEL;

const { PORT: port, NODE_ENV: env } = config;

// SEC-05: the API runs as gudbi_app (APP_DATABASE_URL), which Row-Level Security applies to.
// Required in production; in development it falls back to the owner with a warning.
const databaseUrl = config.APP_DATABASE_URL ?? config.DATABASE_URL;
if (!config.APP_DATABASE_URL && config.DATABASE_URL) {
  logger.warn(
    'APP_DATABASE_URL is not set: using the table owner, so Row-Level Security is not enforced (development only). Run node scripts/setup-local-db.mjs',
  );
}
const pool = databaseUrl ? createPool(databaseUrl) : undefined;
pool?.on('error', (err) => logger.error({ err: err.message }, 'Idle database client error'));
if (!pool) logger.warn('DATABASE_URL is not set: running without a database');

// JWT secrets are required in production (config validation). In development, missing secrets are
// replaced by random ones for this process only, so tokens stop working after a restart.
function devSecret(name: string, value: string | undefined): string {
  if (value) return value;
  logger.warn(`${name} is not set: using a random secret for this run (development only)`);
  return randomBytes(48).toString('base64url');
}
const tokens = createTokenService({
  accessSecret: devSecret('JWT_ACCESS_SECRET', config.JWT_ACCESS_SECRET),
  refreshSecret: devSecret('JWT_REFRESH_SECRET', config.JWT_REFRESH_SECRET),
});

const deliveries = pool ? createDeliveriesService(pool) : undefined;
const tracking = pool
  ? createTrackingService(pool, {
      historyIntervalS: config.LOCATION_HISTORY_INTERVAL_S,
      retentionHours: config.LOCATION_RETENTION_HOURS,
    })
  : undefined;
// Task 135: the routing and geocoding providers are chosen by configuration.
const routing = createRoutingProvider(config.ROUTING_PROVIDER, {
  pool,
  osrmUrl: config.ROUTING_OSRM_URL,
});
logger.info(
  {
    routing: config.ROUTING_PROVIDER,
    geocoder: config.GEOCODER,
    gpsHistoryEveryS: config.LOCATION_HISTORY_INTERVAL_S,
    gpsRetentionHours: config.LOCATION_RETENTION_HOURS,
  },
  'Map services',
);
const routes = pool ? createDeliveryRouteService(routing) : undefined;
const geocoding = pool
  ? createGeocodingService({
      geocoder:
        config.GEOCODER === 'nominatim' && config.GEOCODER_USER_AGENT
          ? createNominatimGeocoder({
              userAgent: config.GEOCODER_USER_AGENT,
              baseUrl: config.GEOCODER_URL,
            })
          : null,
      cache: createPgGeocodeCache(pool),
    })
  : undefined;
// A finished, cancelled or reassigned delivery has no route to keep.
if (deliveries && routes)
  deliveries.onChange((change) => {
    if (!['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(change.status))
      routes.forget(change.deliveryId);
  });
const auth = pool ? createAuthService(pool, tokens) : undefined;
if (!config.WEBHOOK_ENCRYPTION_KEY)
  logger.warn('WEBHOOK_ENCRYPTION_KEY is not set: companies cannot set up webhooks');
const integrations = pool
  ? createIntegrationsService(pool, {
      secretBox: config.WEBHOOK_ENCRYPTION_KEY
        ? createSecretBox(config.WEBHOOK_ENCRYPTION_KEY)
        : undefined,
      production: env === 'production',
    })
  : undefined;
// FR-INT-02: every committed delivery change is queued for the company's webhook.
if (deliveries && integrations) {
  deliveries.onChange((change) => {
    integrations
      .onDeliveryChange(change)
      .catch((err: Error) => logger.error({ err: err.message }, 'Could not queue a webhook'));
  });
}

const app = createApp({
  corsOrigins: config.CORS_ORIGINS,
  trustProxy: config.TRUST_PROXY,
  checkDatabase: pool ? createDatabaseHealthCheck(pool) : undefined,
  auth,
  company: pool ? createCompanyService(pool) : undefined,
  drivers: pool ? createDriversService(pool) : undefined,
  deliveries,
  profile: pool ? createProfileService(pool) : undefined,
  reports: pool ? createReportsService(pool) : undefined,
  integrations,
  tracking,
  routes,
  geocoding,
  onboarding: pool ? createOnboardingService(pool) : undefined,
  adminPool: pool,
});

const server = app.listen(port, () => {
  logger.info(
    { port, env, version: APP_VERSION, database: Boolean(pool) },
    'GUDBI backend listening',
  );
});

// Real-time updates on the same port (SEC-08: token-authenticated sockets).
const realtime =
  auth && deliveries && tracking
    ? createRealtime(server, { auth, deliveries, tracking, corsOrigins: [...config.CORS_ORIGINS] })
    : undefined;

// PRV-03: location history older than LOCATION_RETENTION_HOURS is removed at startup and then
// every 15 minutes.
const purgeLocations = () =>
  tracking
    ?.purge()
    .then((n) => {
      if (n) logger.info({ removed: n }, 'Old location points removed');
    })
    .catch((err: Error) => logger.error({ err: err.message }, 'Location retention failed'));
void purgeLocations();
const retention = tracking ? setInterval(() => void purgeLocations(), 15 * 60_000) : undefined;
retention?.unref();

// BR-05: assignments not accepted in time go back to the queue. Checked every 30 seconds.
const expiry = deliveries
  ? setInterval(() => {
      deliveries
        .expireAssignments()
        .then((n) => {
          if (n) logger.info({ expired: n }, 'Assignments returned to the queue');
        })
        .catch((err: Error) => logger.error({ err: err.message }, 'Assignment expiry failed'));
    }, 30_000)
  : undefined;
expiry?.unref();

// Webhook attempts that are due, every 15 seconds.
const webhooks = integrations
  ? setInterval(() => {
      integrations
        .processDue()
        .catch((err: Error) => logger.error({ err: err.message }, 'Webhook sending failed'));
    }, 15_000)
  : undefined;
webhooks?.unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    logger.info({ signal }, 'Shutting down');
    if (expiry) clearInterval(expiry);
    if (webhooks) clearInterval(webhooks);
    if (retention) clearInterval(retention);
    void realtime?.close();
    server.close(() => {
      void (pool ? pool.end() : Promise.resolve()).finally(() => process.exit(0));
    });
  });
}
