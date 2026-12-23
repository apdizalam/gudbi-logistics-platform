import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, COMPANY_URL, MOCK_API } from '../playwright.config';
import { logIn, mock, PHONES } from './helpers';

// Task 59 (NFR-02): every page of both dashboards, at phone, tablet and laptop widths, has
// no serious or critical WCAG 2.1 A/AA problem (axe, plus the WCAG 2.2 AA rules such as
// target size) and never scrolls sideways.

test.beforeEach(async ({ page, request }) => {
  await mock(request, '/__test/reset');
  // Never load OpenStreetMap tiles from tests (OSM tile usage policy, doc 08).
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort());
});

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  laptop: { width: 1280, height: 800 },
} as const;

const delivery = (n: number) => `d1e1a7e0-0000-4000-8000-${String(n).padStart(12, '0')}`;

const COMPANY_PAGES = [
  '/',
  '/deliveries',
  '/deliveries/new',
  `/deliveries/${delivery(1)}`,
  `/deliveries/${delivery(6)}`,
  '/assign',
  '/live-map',
  '/drivers',
  '/drivers/new',
  '/drivers/7f1c2a9e-0000-4000-8000-000000000001',
  '/reports',
  '/notifications',
  '/settings',
  '/settings/staff',
  '/settings/staff/new',
  '/settings/staff/5a7f0c1e-0000-4000-8000-000000000002',
];
const ADMIN_PAGES = [
  '/',
  '/companies',
  '/companies?status=PENDING',
  '/companies/c1000000-0000-4000-8000-000000000001',
  '/companies/c1000000-0000-4000-8000-000000000002',
  '/users',
  '/users/u-admin',
  '/configuration',
  '/audit-logs',
];

/** Serious and critical axe findings, in words, so a failure says what and where. */
async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Each page once loaded: its main heading shows, then the scan runs. */
async function check(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect.soft(await scan(page), `axe on ${path}`).toEqual([]);
  expect.soft(await sideways(page), `sideways scroll on ${path}`).toBeLessThanOrEqual(0);
}

const DASHBOARDS = [
  { name: 'company dashboard', url: COMPANY_URL, phone: PHONES.companyAdmin, pages: COMPANY_PAGES },
  { name: 'super admin dashboard', url: ADMIN_URL, phone: PHONES.superAdmin, pages: ADMIN_PAGES },
];

for (const [size, viewport] of Object.entries(VIEWPORTS)) {
  for (const dashboard of DASHBOARDS) {
    test.describe(`${size} (${viewport.width}px)`, () => {
      test.use({ viewport, baseURL: dashboard.url });

      test(`${dashboard.name}: login and every page`, async ({ page }) => {
        test.setTimeout(180_000);
        await page.goto('/login');
        await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
        expect.soft(await scan(page), 'axe on /login').toEqual([]);
        expect.soft(await sideways(page), 'sideways scroll on /login').toBeLessThanOrEqual(0);
        await logIn(page, dashboard.phone);
        await expect(page).toHaveURL(`${dashboard.url}/`);
        for (const path of dashboard.pages) await check(page, path);
      });
    });
  }
}

// Light theme only until task 111: a computer set to dark still gets the accessible light pages.
for (const dashboard of DASHBOARDS) {
  test.describe('computer set to dark mode', () => {
    test.use({ viewport: VIEWPORTS.laptop, baseURL: dashboard.url, colorScheme: 'dark' });

    test(`${dashboard.name}: still readable (light theme, no contrast problems)`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.goto('/login');
      await logIn(page, dashboard.phone);
      await expect(page).toHaveURL(`${dashboard.url}/`);
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
      ).toBe('light');
      for (const path of dashboard.pages) await check(page, path);
    });
  });
}

/**
 * Tabs through a page: every stop is on screen and shows a focus indicator (outline or ring),
 * and focus never lands on something hidden. Returns what each stop was, for the message.
 */
async function tabThrough(page: Page, stops: number) {
  const seen: string[] = [];
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return {
        name: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`,
        visible: r.width > 0 && r.height > 0 && css.visibility !== 'hidden',
        indicator: css.outlineStyle !== 'none' || css.boxShadow !== 'none',
      };
    });
    if (!stop) break;
    seen.push(stop.name);
    expect.soft(stop.visible, `${stop.name} is visible when focused`).toBe(true);
    expect.soft(stop.indicator, `${stop.name} shows where focus is`).toBe(true);
  }
  return seen;
}

for (const dashboard of DASHBOARDS) {
  test.describe(`keyboard: ${dashboard.name}`, () => {
    test.use({ baseURL: dashboard.url, viewport: VIEWPORTS.laptop });

    test('every Tab stop on the main pages is visible and shows a focus ring', async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('/login');
      // Phone number, password, then Log in: nothing else in the way.
      expect(await tabThrough(page, 3)).toEqual(['input ""', 'input ""', 'button "Log in"']);
      await expect(page.getByRole('button', { name: 'Log in' })).toBeFocused();
      await logIn(page, dashboard.phone);
      await expect(page).toHaveURL(`${dashboard.url}/`);
      for (const path of dashboard.pages.slice(0, 8)) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(await tabThrough(page, 25), path).not.toHaveLength(0);
      }
    });
  });
}

test.describe('keyboard: dialogs', () => {
  test.use({ baseURL: ADMIN_URL, viewport: VIEWPORTS.laptop });

  test('open with Enter, focus stays inside, Escape closes and focus returns', async ({
    page,
    request,
  }) => {
    await logIn(page, PHONES.superAdmin);
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await page.goto('/users/u-admin');
    const opener = page.getByRole('button', { name: 'Deactivate account' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Deactivate Hodan Admin?' });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    // Nothing happened: the account is untouched.
    const res = await request.get(`${MOCK_API}/__test/stats`);
    expect((await res.json()).userActions ?? 0).toBe(0);
  });
});
