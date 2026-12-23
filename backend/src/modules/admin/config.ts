import { z } from 'zod';

/**
 * FR-ADM-07: every platform setting, its rules and its default. The database stores only
 * changed values (platform_config); a key that is not here is refused. Each module reads its
 * settings through getConfig() when it is built (AI from Phase 06, the open pool with
 * dispatch, the partner API with integrations).
 */
const lng = z.number().min(-180).max(180);
const lat = z.number().min(-90).max(90);

/** Where GAARSI operates: a rectangle, south-west to north-east corner. */
export const serviceAreaSchema = z
  .strictObject({ south: lat, west: lng, north: lat, east: lng })
  .refine((a) => a.south < a.north && a.west < a.east, {
    message: 'south must be below north and west left of east',
  });

export const CONFIG = {
  'ai.enabled': {
    schema: z.boolean(),
    default: false,
    label: 'AI features on',
  },
  'ai.dailyLimitPerUser': {
    schema: z.number().int().min(0).max(1000),
    default: 20,
    label: 'AI requests per user per day',
  },
  'ai.dailyLimitPlatform': {
    schema: z.number().int().min(0).max(1_000_000),
    default: 2000,
    label: 'AI requests per day across the platform',
  },
  serviceArea: {
    schema: serviceAreaSchema,
    // Somaliland, roughly.
    default: { south: 8, west: 42.6, north: 11.5, east: 49 },
    label: 'Supported service area',
  },
  'features.openPool': {
    schema: z.boolean(),
    default: true,
    label: 'Companies may use the open pool',
  },
  'features.partnerApi': {
    schema: z.boolean(),
    default: false,
    label: 'Partner API and webhooks',
  },
} as const;

export type ConfigKey = keyof typeof CONFIG;
export type ConfigValues = { [K in ConfigKey]: z.infer<(typeof CONFIG)[K]['schema']> };

export const CONFIG_KEYS = Object.keys(CONFIG) as ConfigKey[];

/** A PATCH body: any subset of the settings, each checked by its own rule; nothing else. */
export const updateConfigSchema = z
  .strictObject(
    Object.fromEntries(CONFIG_KEYS.map((k) => [k, CONFIG[k].schema.optional()])) as {
      [K in ConfigKey]: z.ZodOptional<(typeof CONFIG)[K]['schema']>;
    },
  )
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to change' });
