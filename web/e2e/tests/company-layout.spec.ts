import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, COMPANY_URL } from '../playwright.config';
import { logIn, mock, PHONES } from './helpers';

// Task 52 smoke test: the Company Dashboard's layout, navigation and protected sections.

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ page, request }) => {
  await mock(request, '/__test/reset');
  // Never load OpenStreetMap tiles from tests (OSM tile usage policy, doc 08).
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort());
});

const SECTIONS = [
  ['Overview', '/'],
  ['Deliveries', '/deliveries'],
  ['Assign', '/assign'],
  ['Drivers', '/drivers'],
  ['Live map', '/live-map'],
  ['Reports', '/reports'],
  ['Notifications', '/notifications'],
  ['Settings', '/settings'],
] as const;

const nav = (page: Page) => page.getByRole('navigation', { name: 'Company Dashboard' });

async function signIn(page: Page) {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toHaveText('Borama Express');
}

test('the navy sidebar lists every section, with the company name and the current page', async ({
  page,
}) => {
  await signIn(page);
  const links = nav(page).getByRole('link');
  await expect(links).toHaveText(SECTIONS.map(([name]) => name));
  await expect(nav(page).getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.locator('aside[data-variant="company"]')).toContainText('Borama Express');
  await expect(page.locator('aside[data-variant="company"]')).not.toContainText('PLATFORM ADMIN');
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  await expect(page.getByText('Welcome back, Hodan.')).toBeVisible();
  await expect(page).toHaveTitle('Overview · GAARSI Company Dashboard');
});

test('every section opens from the sidebar and is marked as the current page', async ({ page }) => {
  await signIn(page);
  for (const [name, path] of SECTIONS.slice(1)) {
    await nav(page).getByRole('link', { name }).click();
    await expect(page).toHaveURL(`${COMPANY_URL}${path}`);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(nav(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page).toHaveTitle(`${name} · GAARSI Company Dashboard`);
    // The header stays on every page.
    await expect(page.getByTestId('signed-in-as')).toContainText('Hodan Admin (Company Admin)');
  }
});

test('a section opened directly by its address keeps the layout', async ({ page }) => {
  await signIn(page);
  await page.goto('/drivers');
  await expect(page.getByRole('heading', { level: 1, name: 'Drivers' })).toBeVisible();
  await expect(page.getByTestId('company-name')).toHaveText('Borama Express');
  await expect(nav(page).getByRole('link', { name: 'Drivers' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('staff see the same layout, labelled as staff', async ({ page }) => {
  await logIn(page, PHONES.staff);
  await expect(page.getByTestId('signed-in-as')).toContainText('Ali Staff (Staff)');
  await expect(nav(page).getByRole('link')).toHaveCount(SECTIONS.length);
});

test('every section is protected: signed-out visitors go to the login page', async ({ page }) => {
  for (const [, path] of SECTIONS) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('a Super Admin session does not open any company section', async ({ page }) => {
  await page.goto(`${ADMIN_URL}/login`);
  await page.getByLabel('Phone number').fill(PHONES.superAdmin);
  await page.getByLabel('Password').fill('passphrase 1');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/`);
  for (const path of ['/settings', '/deliveries']) {
    await page.goto(`${COMPANY_URL}${path}`);
    await expect(page).toHaveURL(`${COMPANY_URL}/login`);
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
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(nav(page).getByRole('link', { name: 'Overview' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nav(page).getByRole('link', { name: 'Deliveries' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${COMPANY_URL}/deliveries`);
});

test('small screens: the sidebar opens from Menu and closes after choosing a section', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(nav(page)).toBeHidden();

  const menu = page.getByRole('button', { name: 'Open menu' });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(nav(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  await nav(page).getByRole('link', { name: 'Reports' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/reports`);
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(nav(page)).toBeHidden();

  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(nav(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(nav(page)).toBeHidden();
});
