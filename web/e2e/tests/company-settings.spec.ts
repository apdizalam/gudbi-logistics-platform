import { expect, test, type Page } from '@playwright/test';
import { COMPANY_URL } from '../playwright.config';
import { logIn, mock, mockStats, PHONES } from './helpers';

// Task 56 (FR-CMP-08, FR-CMP-10): company profile, pricing and rules, and staff accounts.

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

const ALI = '5a7f0c1e-0000-4000-8000-000000000002';
const HODAN = '5a7f0c1e-0000-4000-8000-000000000001';
const sections = (page: Page) => page.getByRole('navigation', { name: 'Settings sections' });
const staffTable = (page: Page) => page.getByRole('table', { name: 'Staff accounts' });
const staffRow = (page: Page, name: string) =>
  staffTable(page).getByRole('row').filter({ hasText: name });

async function open(page: Page, path: string, phone: string = PHONES.companyAdmin) {
  await logIn(page, phone);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
}

test('an admin sees the profile, pricing and rules with the saved values', async ({ page }) => {
  await open(page, '/settings');
  await expect(sections(page).getByRole('link', { name: 'Company' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const profile = page.getByRole('form', { name: 'Company profile' });
  await expect(profile.getByLabel('Company name')).toHaveValue('Borama Express');
  await expect(profile.getByLabel('Contact phone (optional)')).toHaveValue('+252634000100');
  await expect(profile.getByLabel('Contact email (optional)')).toHaveValue('');
  const pricing = page.getByRole('form', { name: 'Delivery pricing' });
  await expect(pricing.getByLabel('Base fee')).toHaveValue('1.50');
  await expect(pricing.getByLabel('Fee per km')).toHaveValue('0.50');
  await expect(pricing.getByLabel('Currency')).toHaveValue('USD');
  const rules = page.getByRole('form', { name: 'Dispatch rules' });
  await expect(rules.getByLabel('Deliveries a driver can carry at once')).toHaveValue('3');
  await expect(rules.getByLabel('Minutes a driver has to accept an assignment')).toHaveValue('10');
  await expect(rules.getByLabel('Open pool')).not.toBeChecked();
});

test('each card saves on its own and shows the saved values', async ({ page, request }) => {
  await open(page, '/settings');
  const pricing = page.getByRole('form', { name: 'Delivery pricing' });
  await pricing.getByLabel('Base fee').fill('2');
  await pricing.getByLabel('Fee per km').fill('0.75');
  await pricing.getByLabel('Currency').fill('sos');
  await pricing.getByRole('button', { name: 'Save pricing' }).click();
  await expect(pricing.getByRole('status')).toHaveText('Pricing saved.');
  await expect(pricing.getByLabel('Base fee')).toHaveValue('2.00');
  await expect(pricing.getByLabel('Currency')).toHaveValue('SOS');

  const rules = page.getByRole('form', { name: 'Dispatch rules' });
  await rules.getByLabel('Deliveries a driver can carry at once').fill('5');
  await rules.getByLabel('Open pool').check();
  await rules.getByRole('button', { name: 'Save rules' }).click();
  await expect(rules.getByRole('status')).toHaveText('Rules saved.');

  const profile = page.getByRole('form', { name: 'Company profile' });
  await profile.getByLabel('Contact phone (optional)').fill('');
  await profile.getByLabel('Contact email (optional)').fill('ops@borama.example');
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(profile.getByRole('status')).toHaveText('Profile saved.');
  expect((await mockStats(request)).settingsSaves).toBe(3);

  // A fresh load shows what was saved.
  await page.reload();
  await expect(page.getByLabel('Fee per km')).toHaveValue('0.75');
  await expect(page.getByLabel('Deliveries a driver can carry at once')).toHaveValue('5');
  await expect(page.getByLabel('Open pool')).toBeChecked();
  await expect(page.getByLabel('Contact phone (optional)')).toHaveValue('');
  await expect(page.getByLabel('Contact email (optional)')).toHaveValue('ops@borama.example');
});

test('mistakes are shown next to their fields, keep what was typed, and save nothing', async ({
  page,
  request,
}) => {
  await open(page, '/settings');
  const pricing = page.getByRole('form', { name: 'Delivery pricing' });
  await pricing.getByLabel('Base fee').fill('-1');
  await pricing.getByLabel('Fee per km').fill('0.755');
  await pricing.getByLabel('Currency').fill('U$');
  await pricing.getByRole('button', { name: 'Save pricing' }).click();
  await expect(pricing.getByText('Enter an amount like 2.50').first()).toBeVisible();
  await expect(pricing.getByLabel('Base fee')).toHaveAttribute('aria-invalid', 'true');
  await expect(pricing.getByLabel('Fee per km')).toHaveAttribute('aria-invalid', 'true');
  await expect(pricing.getByText('Use a 3-letter currency code')).toBeVisible();
  await expect(pricing.getByLabel('Fee per km')).toHaveValue('0.755');

  const rules = page.getByRole('form', { name: 'Dispatch rules' });
  await rules.getByLabel('Minutes a driver has to accept an assignment').fill('500');
  await rules.getByRole('button', { name: 'Save rules' }).click();
  await expect(rules.getByText('a whole number from 1 to 120')).toBeVisible();

  const profile = page.getByRole('form', { name: 'Company profile' });
  await profile.getByLabel('Company name').fill('B');
  await profile.getByLabel('Contact email (optional)').fill('not-an-email');
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(profile.getByText('The company name has 2 to 120 characters.')).toBeVisible();
  await expect(profile.getByText('Enter an email address like')).toBeVisible();
  expect((await mockStats(request)).settingsSaves).toBe(0);
});

test('staff can read the settings but not change them or manage accounts', async ({ page }) => {
  await open(page, '/settings', PHONES.staff);
  await expect(page.getByRole('form')).toHaveCount(0);
  await expect(sections(page)).toHaveCount(0);
  const card = page.getByRole('main');
  await expect(card).toContainText('Base fee1.50 USD');
  await expect(card).toContainText('Open poolOff');
  await expect(card).toContainText('Only Company Admins can change settings.');
  for (const path of ['/settings/staff', '/settings/staff/new', `/settings/staff/${HODAN}`]) {
    await page.goto(path);
    await expect(
      page.getByText(/^Only Company Admins (manage|can add) staff accounts$/),
    ).toBeVisible();
    await expect(page.getByRole('form')).toHaveCount(0);
  }
});

test('the staff list shows admins and staff with roles, marking you', async ({ page }) => {
  await open(page, '/settings');
  await sections(page).getByRole('link', { name: 'Staff accounts' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/settings/staff`);
  await expect(page).toHaveTitle('Staff accounts · GAARSI Company Dashboard');
  await expect(staffTable(page).getByRole('columnheader')).toHaveText([
    'Name',
    'Role',
    'Account',
    'Actions',
  ]);
  const hodan = staffRow(page, 'Hodan Admin');
  await expect(hodan).toContainText('(you)');
  await expect(hodan).toContainText('Company Admin');
  // You cannot manage your own account from here.
  await expect(hodan.getByRole('link')).toHaveCount(0);
  const ali = staffRow(page, 'Ali Staff');
  await expect(ali).toContainText('Staff (dispatcher)');
  await expect(ali).toContainText('Active');
  await expect(ali.getByRole('link', { name: 'Manage Ali Staff' })).toBeVisible();
});

test('an admin adds a staff account and sees the temporary password once', async ({ page }) => {
  await open(page, '/settings/staff');
  await page.getByRole('link', { name: 'Add staff account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Add staff account' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Add staff account' });

  await form.getByRole('button', { name: 'Add account' }).click();
  await expect(form.getByText('Enter their full name.')).toBeVisible();
  await expect(form.getByText('Enter the number in international format')).toBeVisible();

  // A phone that already has an account; what was typed stays.
  await form.getByLabel('Full name').fill('Ayaan Dispatcher');
  await form.getByLabel('Phone number').fill('+252630000004');
  await form.getByLabel('Role').selectOption('COMPANY_ADMIN');
  await form.getByRole('button', { name: 'Add account' }).click();
  await expect(form.getByText('An account with this phone number already exists.')).toBeVisible();
  await expect(form.getByLabel('Full name')).toHaveValue('Ayaan Dispatcher');
  await expect(form.getByLabel('Role')).toHaveValue('COMPANY_ADMIN');

  await form.getByLabel('Role').selectOption('COMPANY_STAFF');
  await form.getByLabel('Phone number').fill('+252 63 000 0088');
  await form.getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByRole('heading', { name: 'Ayaan Dispatcher was added' })).toBeFocused();
  await expect(page.getByTestId('temporary-password')).toHaveText('Wt4n-Rc8z-Lm2q');

  await page.getByRole('link', { name: 'Back to staff accounts' }).click();
  const row = staffRow(page, 'Ayaan Dispatcher');
  await expect(row).toContainText('Staff (dispatcher)');
  await expect(row).toContainText('Awaiting first login');
  // Going back does not show the password again.
  await page.goBack();
  await expect(page.getByTestId('temporary-password')).toHaveCount(0);
});

test('an admin changes a role, deactivates after confirming, and reactivates', async ({ page }) => {
  await open(page, `/settings/staff`);
  await staffRow(page, 'Ali Staff').getByRole('link', { name: 'Manage Ali Staff' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/settings/staff/${ALI}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ali Staff' })).toBeVisible();

  const role = page.getByRole('form', { name: 'Change role' });
  await role.getByLabel('Role').selectOption('COMPANY_ADMIN');
  await role.getByRole('button', { name: 'Save role' }).click();
  await expect(role.getByRole('status')).toContainText('Role saved.');
  await expect(role.getByLabel('Role')).toHaveValue('COMPANY_ADMIN');

  // Cancel in the confirmation changes nothing.
  await page.getByRole('button', { name: 'Deactivate account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Deactivate Ali Staff?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Deactivate account' }).click();
  await dialog.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/settings/staff?deactivated=${ALI}`);
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Ali Staff was deactivated. They have been signed out and can no longer sign in.',
  );
  await expect(staffRow(page, 'Ali Staff')).toContainText('Deactivated');
  await expect(staffRow(page, 'Ali Staff')).toContainText('Company Admin');

  await staffRow(page, 'Ali Staff').getByRole('link', { name: 'Manage Ali Staff' }).click();
  await page.getByRole('button', { name: 'Reactivate account' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/settings/staff?reactivated=${ALI}`);
  await expect(staffRow(page, 'Ali Staff')).toContainText('Active');
});

test('your own account cannot be changed, and unknown accounts are not found', async ({ page }) => {
  await logIn(page, PHONES.companyAdmin);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto(`/settings/staff/${HODAN}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Hodan Admin' })).toBeVisible();
  await expect(page.getByText('This is your own account.')).toBeVisible();
  await expect(page.getByRole('form')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Deactivate account' })).toHaveCount(0);

  await page.goto('/settings/staff/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('This page could not be found.')).toBeVisible();
});

test('settings pages are protected: signed-out visitors go to the login page', async ({ page }) => {
  for (const path of [
    '/settings',
    '/settings/staff',
    '/settings/staff/new',
    `/settings/staff/${ALI}`,
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});
