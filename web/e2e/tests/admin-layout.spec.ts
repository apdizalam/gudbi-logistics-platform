import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, COMPANY_URL } from '../playwright.config';
import { logIn, mock, PHONES } from './helpers';

// Task 53 smoke test: the Super Admin Dashboard's own layout, navigation and protection.

test.use({ baseURL: ADMIN_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

const SECTIONS = [
  ['Overview', '/', 'Platform overview'],
  ['Companies', '/companies', 'Companies'],
  ['Users', '/users', 'Users'],
  ['Platform configuration', '/configuration', 'Platform configuration'],
  ['Audit logs', '/audit-logs', 'Audit logs'],
] as const;

const nav = (page: Page) => page.getByRole('navigation', { name: 'Super Admin' });

async function signIn(page: Page) {
  await logIn(page, PHONES.superAdmin);
  await expect(page.getByTestId('signed-in-as')).toContainText('Platform Admin (Super Admin)');
}

test('the platform sidebar is marked PLATFORM ADMIN, with an orange top border', async ({
  page,
}) => {
  await signIn(page);
  const sidebar = page.locator('aside[data-variant="platform"]');
  await expect(sidebar.getByText('PLATFORM ADMIN')).toBeVisible();
  // 4 px orange top border: the brand orange from the tokens.
  const border = await sidebar.evaluate((el) => {
    const s = getComputedStyle(el);
    return { width: s.borderTopWidth, color: s.borderTopColor };
  });
  expect(border.width).toBe('4px');
  expect(border.color).toBe('rgb(255, 138, 36)');
  await expect(nav(page).getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
  await expect(nav(page).getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('heading', { level: 1, name: 'Platform overview' })).toBeVisible();
  await expect(page).toHaveTitle('Overview · GAARSI Super Admin');
});

test('it is visually distinct from the Company Dashboard', async ({ page, browser }) => {
  // The company side first, in its own browser context, then the platform console.
  const context = await browser.newContext({ baseURL: COMPANY_URL });
  const company = await context.newPage();
  await logIn(company, PHONES.companyAdmin);
  await expect(company.getByTestId('company-name')).toHaveText('Borama Express', {
    timeout: 15_000,
  });
  const companySidebar = company.locator('aside[data-variant="company"]');
  await expect(companySidebar).toBeVisible();
  await expect(companySidebar.getByText('PLATFORM ADMIN')).toHaveCount(0);
  expect(await companySidebar.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px');
  await context.close();

  await signIn(page);
  await expect(
    page.locator('aside[data-variant="platform"]').getByText('PLATFORM ADMIN'),
  ).toBeVisible();
  // Different sections, too: nothing company-specific in the platform console.
  await expect(nav(page).getByRole('link', { name: 'Deliveries' })).toHaveCount(0);
});

test('every section opens from the sidebar and is marked as the current page', async ({ page }) => {
  await signIn(page);
  for (const [name, path, heading] of SECTIONS.slice(1)) {
    await nav(page).getByRole('link', { name }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}${path}`);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(nav(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page).toHaveTitle(`${name} · GAARSI Super Admin`);
    await expect(page.getByTestId('signed-in-as')).toContainText('Platform Admin (Super Admin)');
  }
  await page.goto('/companies');
  await expect(page.getByRole('heading', { level: 1, name: 'Companies' })).toBeVisible();
});

test('every section is protected: signed-out visitors go to the login page', async ({ page }) => {
  for (const [, path] of SECTIONS) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('a company session does not open any platform section', async ({ page }) => {
  await page.goto(`${COMPANY_URL}/login`);
  await page.getByLabel('Phone number').fill(PHONES.companyAdmin);
  await page.getByLabel('Password').fill('passphrase 1');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/`);
  for (const path of ['/companies', '/configuration', '/audit-logs']) {
    await page.goto(`${ADMIN_URL}${path}`);
    await expect(page).toHaveURL(`${ADMIN_URL}/login`);
  }
});

test('keyboard: Skip to content comes first, then the sidebar links', async ({ page }) => {
  await signIn(page);
  await page.goto('/');
  // Tab only once the page has finished loading: the sidebar streams in, and a Tab pressed
  // while it is swapped in loses its place (flaky in CI).
  await expect(nav(page).getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nav(page).getByRole('link', { name: 'Overview' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nav(page).getByRole('link', { name: 'Companies' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${ADMIN_URL}/companies`);
});

test('small screens: PLATFORM ADMIN stays visible and the menu works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(nav(page)).toBeHidden();
  await expect(page.getByText('PLATFORM ADMIN').first()).toBeVisible();

  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole('link', { name: 'Users' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/users`);
  await expect(nav(page)).toBeHidden();

  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.keyboard.press('Escape');
  await expect(nav(page)).toBeHidden();
});
