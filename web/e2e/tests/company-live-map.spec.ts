import { expect, test } from '@playwright/test';
import { COMPANY_URL, MOCK_API } from '../playwright.config';
import { logIn, mock, PHONES } from './helpers';

// Task 73 (FR-CMP-06): the live map shows online drivers and active deliveries, lists the
// same information beside the map, and refreshes without a reload.

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ page, request }) => {
  await mock(request, '/__test/reset');
  // Never load OpenStreetMap tiles from tests (OSM tile usage policy, doc 08).
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort());
});

test('drivers and active deliveries are on the map and in the lists', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto('/live-map');
  await expect(page.getByRole('heading', { level: 1, name: 'Live map' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Live · updated');
  await expect(
    page.getByRole('region', { name: /Map of online drivers and active deliveries/ }),
  ).toBeVisible();

  const online = page.getByRole('heading', { name: /Drivers online/ });
  await expect(online).toBeVisible();
  const active = page.getByRole('heading', { name: /Active deliveries \(\d+\)/ });
  await expect(active).toBeVisible();
  // Active deliveries link to their detail; finished ones are not listed.
  const first = page.getByRole('link', { name: /^GRS/ }).first();
  await expect(first).toHaveAttribute('href', /\/deliveries\/d1e1a7e0-/);
  await expect(page.getByText('Delivered', { exact: true })).toHaveCount(0);
  // Route lines and pins are drawn.
  await expect(page.locator('path.gaarsi-route').first()).toBeAttached();
});

test('refreshes by itself every few seconds', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto('/live-map');
  const refresh = page.waitForResponse((r) => r.url().endsWith('/live-map/data') && r.ok(), {
    timeout: 12_000,
  });
  await refresh;
});

test('the live data needs a signed-in company user', async ({ request }) => {
  const res = await request.get(`${MOCK_API}/api/v1/company/live`);
  expect(res.status()).toBe(401);
});
