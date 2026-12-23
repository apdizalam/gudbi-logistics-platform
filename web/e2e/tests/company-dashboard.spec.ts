import { expect, test } from '@playwright/test';
import { ADMIN_URL, COMPANY_URL } from '../playwright.config';
import { expectHttpOnlySession, logIn, mock, mockStats, PHONES } from './helpers';

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

test('a signed-out visitor is sent to the login page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Company Dashboard' })).toBeVisible();
});

test('a company admin lands on their company dashboard (httpOnly session)', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page).toHaveURL(`${COMPANY_URL}/`);
  await expect(page.getByTestId('company-name')).toHaveText('Borama Express');
  await expect(page.getByTestId('signed-in-as')).toContainText('Hodan Admin (Company Admin)');
  await expectHttpOnlySession(page);
});

test('company staff land on the company dashboard as staff', async ({ page }) => {
  await logIn(page, PHONES.staff);
  await expect(page.getByTestId('signed-in-as')).toContainText('Ali Staff (Staff)');
});

for (const [who, phone, message] of [
  ['a Super Admin', PHONES.superAdmin, 'Super Admins use the GAARSI Super Admin dashboard.'],
  ['a driver', PHONES.driver, 'Drivers use the GAARSI mobile app.'],
  ['a customer', PHONES.customer, 'Customers use the GAARSI mobile app.'],
] as const) {
  test(`${who} is refused and their new session is ended`, async ({ page, request }) => {
    await logIn(page, phone);
    await expect(page.getByTestId('login-error')).toHaveText(
      new RegExp(message.replace(/\./g, '\\.')),
    );
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.context().cookies()).filter((c) => c.name.includes('gaarsi_'))).toEqual([]);
    expect((await mockStats(request)).logouts).toBe(1);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });
}

test("a pending company's admin sees the backend's reason", async ({ page }) => {
  await logIn(page, PHONES.pendingCompany);
  await expect(page.getByTestId('login-error')).toHaveText(
    'Your company is waiting for approval by GAARSI',
  );
});

test('a wrong password shows the error and opens nothing', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin, 'wrong password');
  await expect(page.getByTestId('login-error')).toHaveText('Phone number or password is incorrect');
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

test('an expired access token is renewed once, even with many parallel requests', async ({
  page,
  request,
}) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await mock(request, '/__test/expire-access');

  // Several requests at once with the same expired token: one refresh, no reuse alarm.
  const urls = Array.from({ length: 5 }, () => `${COMPANY_URL}/`);
  const responses = await Promise.all(urls.map((u) => page.request.get(u)));
  for (const r of responses) expect(r.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('company-name')).toHaveText('Borama Express');
  const stats = await mockStats(request);
  expect(stats.reuseDetected).toBe(0);
  expect(stats.refreshCalls).toBe(1);
});

test('when the company is suspended mid-session, the next page is refused', async ({
  page,
  request,
}) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await mock(request, '/__test/suspend-company');
  await page.goto('/');
  await expect(page).toHaveURL(/\/login\?reason=refused$/);
  await expect(page.getByRole('status')).toHaveText('This account cannot use this dashboard.');
  expect((await page.context().cookies()).filter((c) => c.name.includes('gaarsi_'))).toEqual([]);
});

test('log out ends the session and closes the dashboard again', async ({ page, request }) => {
  await logIn(page, PHONES.companyAdmin);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login\?reason=signed-out$/);
  await expect(page.getByRole('status')).toHaveText('You have logged out.');
  expect((await mockStats(request)).logouts).toBe(1);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login(\?reason=expired)?$/);
});

test('a company session does not open the Super Admin dashboard', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto(`${ADMIN_URL}/`);
  await expect(page).toHaveURL(`${ADMIN_URL}/login`);
});

test('API routes answer 401 without a session', async ({ request }) => {
  const res = await request.get(`${COMPANY_URL}/api/anything`);
  expect(res.status()).toBe(401);
  expect((await res.json()).error.code).toBe('UNAUTHENTICATED');
});

test('the reason text comes only from a fixed list (nothing echoed from the URL)', async ({
  page,
}) => {
  await page.goto('/login?reason=%3Cb%3EPay%20here%3C%2Fb%3E');
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByText('Pay here')).toHaveCount(0);
});
