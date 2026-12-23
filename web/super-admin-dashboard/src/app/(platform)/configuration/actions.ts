'use server';

import { refresh } from 'next/cache';
import { backend } from '../../../lib/backend';
import { currentAdmin } from '../../../lib/session';

export type ConfigSection = 'ai' | 'area' | 'features';

export interface ConfigState {
  errors?: Record<string, string>;
  message?: string;
  saved?: boolean;
  /** What was typed, so a failed attempt keeps it. */
  values?: Record<string, string>;
}

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};

/** The same rules as the backend's configuration, so a mistake shows next to its field. */
function read(section: ConfigSection, form: FormData) {
  const errors: Record<string, string> = {};
  const whole = (name: string, max: number) => {
    const raw = text(form, name);
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || n > max)
      errors[name] = `Enter a whole number from 0 to ${max.toLocaleString('en-US')}.`;
    return n;
  };
  const decimal = (name: string, limit: number) => {
    const raw = text(form, name);
    const n = Number(raw);
    if (!/^-?\d{1,3}(\.\d{1,6})?$/.test(raw) || Math.abs(n) > limit)
      errors[name] = `Enter degrees from -${limit} to ${limit}, e.g. 9.56.`;
    return n;
  };

  if (section === 'ai') {
    return {
      errors,
      body: {
        'ai.enabled': form.get('aiEnabled') === 'on',
        'ai.dailyLimitPerUser': whole('aiDailyLimitPerUser', 1000),
        'ai.dailyLimitPlatform': whole('aiDailyLimitPlatform', 1_000_000),
      },
    };
  }
  if (section === 'area') {
    const area = {
      south: decimal('south', 90),
      west: decimal('west', 180),
      north: decimal('north', 90),
      east: decimal('east', 180),
    };
    if (!errors.south && !errors.north && area.south >= area.north)
      errors.north = 'North must be greater than south.';
    if (!errors.west && !errors.east && area.west >= area.east)
      errors.east = 'East must be greater than west.';
    return { errors, body: { serviceArea: area } };
  }
  return {
    errors,
    body: {
      'features.openPool': form.get('openPool') === 'on',
      'features.partnerApi': form.get('partnerApi') === 'on',
    },
  };
}

const CHECKBOXES: Record<ConfigSection, string[]> = {
  ai: ['aiEnabled'],
  area: [],
  features: ['openPool', 'partnerApi'],
};

/** FR-ADM-07: saves one card of settings. Checks the session itself (the backend checks too). */
export async function saveConfig(
  section: ConfigSection,
  _prev: ConfigState,
  form: FormData,
): Promise<ConfigState> {
  await currentAdmin();
  const values = Object.fromEntries(
    [...form.keys()].filter((k) => !k.startsWith('$')).map((k) => [k, text(form, k)]),
  );
  for (const box of CHECKBOXES[section]) values[box] = form.get(box) === 'on' ? 'on' : '';
  const { errors, body } = read(section, form);
  if (Object.keys(errors).length) return { errors, values };
  const result = await backend('PATCH', '/admin/config', body);
  if (!result.ok) return { message: result.error.message, values };
  refresh();
  return { saved: true };
}
