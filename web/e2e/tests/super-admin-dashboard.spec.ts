import { expect, test } from '@playwright/test';
import { ADMIN_URL } from '../playwright.config';
import { expectHttpOnlySession, logIn, mock, mockStats, PHONES } from './helpers';

test.use({ baseURL: ADMIN_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

test('a signed-out visitor is sent to the login page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Super Admin' })).toBeVisible();
});

test('a Super Admin lands on the platform overview (httpOnly session)', async ({ page }) => {
  await logIn(page, PHONES.superAdmin);
  await expect(page).toHaveURL(`${ADMIN_URL}/`);
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
  await expect(page.getByTestId('signed-in-as')).toContainText('Platform Admin (Super Admin)');
  await expectHttpOnlySession(page);
});

for (const [who, phone] of [
  ['a company admin', PHONES.companyAdmin],
  ['company staff', PHONES.staff],
  ['a driver', PHONES.driver],
  ['a customer', PHONES.customer],
] as const) {
  test(`${who} is rejected by the Super Admin app`, async ({ page, request }) => {
    await logIn(page, phone);
    await expect(page.getByTestId('login-error')).toHaveText(
      'This dashboard is only for GAARSI Super Admins. Company accounts use the Company Dashboard.',
    );
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.context().cookies()).filter((c) => c.name.includes('gaarsi_'))).toEqual([]);
    expect((await mockStats(request)).logouts).toBe(1);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });
}

test('log out ends the session', async ({ page }) => {
  await logIn(page, PHONES.superAdmin);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login\?reason=signed-out$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login(\?reason=expired)?$/);
});

test('a forged session cookie is refused and cleared', async ({ request }) => {
  // Sent straight to the server (production builds use __Host- cookie names).
  const res = await request.get(`${ADMIN_URL}/`, {
    headers: {
      cookie: '__Host-gaarsi_admin_access=a.u-super.999; __Host-gaarsi_admin_refresh=r.u-super.999',
    },
    maxRedirects: 0,
  });
  expect(res.status()).toBe(307);
  expect(res.headers()['location']).toMatch(/\/login\?reason=expired$/);
  const cleared = res
    .headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value);
  expect(cleared.some((c) => /^__Host-gaarsi_admin_access=;/.test(c))).toBe(true);
  expect(cleared.some((c) => /^__Host-gaarsi_admin_refresh=;/.test(c))).toBe(true);
});
