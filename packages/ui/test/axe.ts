import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Runs axe on [container] and fails with the rule ids it reports. Colour contrast cannot be
 * measured in jsdom (no layout or paint), so it is checked from the tokens in contrast.test.ts.
 */
export async function expectNoAxeViolations(container: Element) {
  const result = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(
    result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);
}
