// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** The light-theme values of @gudbi/ui-tokens, read from the real file. */
const css = readFileSync(
  fileURLToPath(new URL('../../ui-tokens/tokens.css', import.meta.url)),
  'utf8',
);
const root = css.slice(0, css.indexOf('@media'));
const vars = new Map<string, string>();
for (const m of root.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars.set(m[1], m[2].trim());

function colour(name: string): string {
  const value = vars.get(name);
  if (!value) throw new Error(`No token --${name}`);
  const ref = /^var\(--([\w-]+)\)$/.exec(value);
  return ref ? colour(ref[1]) : value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg: string, bg: string): number {
  const [a, b] = [luminance(colour(fg)), luminance(colour(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** Every text-on-surface pair the components use (WCAG AA: 4.5:1 for normal text). */
const pairs: Array<[string, string, string]> = [
  ['primary button', 'accent-foreground', 'accent'],
  ['secondary button', 'primary', 'surface'],
  ['danger button', 'gudbi-white', 'gudbi-error-text'],
  ['body text', 'foreground', 'surface'],
  ['hint on card', 'muted-foreground', 'surface'],
  ['hint on page', 'muted-foreground', 'background'],
  ['table header', 'muted-foreground', 'gudbi-slate-100'],
  ['field error', 'gudbi-error-text', 'surface'],
  ['pill: pending/cancelled', 'muted-foreground', 'gudbi-slate-100'],
  ['pill: assigned', 'gudbi-info-text', 'gudbi-info-surface'],
  ['pill: accepted', 'gudbi-navy', 'gudbi-navy-surface'],
  ['pill: picked up/in transit', 'accent-text', 'gudbi-orange-surface'],
  ['pill: delivered', 'gudbi-success-text', 'gudbi-success-surface'],
  ['pill: failed', 'gudbi-error-text', 'gudbi-error-surface'],
  ['sidebar link', 'gudbi-white', 'gudbi-navy'],
  ['sidebar current link', 'gudbi-navy', 'gudbi-white'],
  ['PLATFORM ADMIN label', 'gudbi-navy', 'gudbi-orange'],
  ['empty-state icon', 'gudbi-navy', 'gudbi-navy-surface'],
];

describe('token contrast', () => {
  it.each(pairs)('%s is at least 4.5:1', (_, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('white on orange stays forbidden (doc 02): it is below 3:1', () => {
    expect(ratio('gudbi-white', 'gudbi-orange')).toBeLessThan(3);
  });
});
