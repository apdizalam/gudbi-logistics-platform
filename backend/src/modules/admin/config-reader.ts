import type { Queryable } from '../audit/audit.js';
import { CONFIG, type ConfigKey, type ConfigValues } from './config.js';

/**
 * FR-ADM-07: one platform setting as the modules use it: the stored value when it is valid,
 * otherwise the default. Reading never fails a request.
 */
export async function readConfig<K extends ConfigKey>(
  db: Queryable,
  key: K,
): Promise<ConfigValues[K]> {
  const { rows } = await db.query<{ value: unknown }>(
    `SELECT value FROM platform_config WHERE key = $1`,
    [key],
  );
  const parsed = rows[0] ? CONFIG[key].schema.safeParse(rows[0].value) : null;
  return (parsed?.success ? parsed.data : CONFIG[key].default) as ConfigValues[K];
}

/** Inside the platform's service area (a rectangle)? */
export const inArea = (
  area: ConfigValues['serviceArea'],
  p: { lat: number; lng: number },
): boolean =>
  p.lat >= area.south && p.lat <= area.north && p.lng >= area.west && p.lng <= area.east;
