import { expect, test, type Page } from '@playwright/test';
import { COMPANY_URL } from '../playwright.config';
import { logIn, mock, PHONES } from './helpers';

// Task 54 (FR-CMP-04): list, create, edit, deactivate and reactivate drivers.

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

const OMAR = '7f1c2a9e-0000-4000-8000-000000000001';
const table = (page: Page) => page.getByRole('table', { name: 'Your drivers' });
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ hasText: name });

async function openDrivers(page: Page, phone: string = PHONES.companyAdmin) {
  await logIn(page, phone);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto('/drivers');
  await expect(page.getByRole('heading', { level: 1, name: 'Drivers' })).toBeVisible();
}

test('the list shows each driver, their vehicle, availability and account', async ({ page }) => {
  await openDrivers(page);
  await expect(page.getByTestId('driver-summary')).toHaveText('2 active drivers · 1 online now');
  await expect(table(page).getByRole('columnheader')).toHaveText([
    'Driver',
    'Vehicle',
    'Availability',
    'Current load',
    'Account',
    'Actions',
  ]);
  const omar = row(page, 'Omar Driver');
  await expect(omar).toContainText('+252630000004');
  await expect(omar).toContainText('MotorbikeBRM 1234');
  await expect(omar).toContainText('Online');
  await expect(omar).toContainText('Active');
  await expect(omar).toContainText('Not available yet');
  const sahra = row(page, 'Sahra Warsame');
  await expect(sahra).toContainText('No plate');
  await expect(sahra).toContainText('Offline');
  await expect(sahra).toContainText('Awaiting first login');
  // Online drivers come first.
  await expect(table(page).getByRole('row').nth(1)).toContainText('Omar Driver');
});

test('an admin adds a driver and sees the temporary password once', async ({ page }) => {
  await openDrivers(page);
  await page.getByRole('link', { name: 'Add driver' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/drivers/new`);
  await expect(page.getByRole('heading', { level: 1, name: 'Add driver' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Add driver' });

  // Nothing filled in: each mistake is shown next to its field.
  await form.getByRole('button', { name: 'Add driver' }).click();
  await expect(form.getByText('Enter the driver’s full name.')).toBeVisible();
  await expect(form.getByText('Enter the number in international format')).toBeVisible();
  await expect(form.getByText('Choose a vehicle.')).toBeVisible();

  // A phone that already has an account; what was typed stays.
  await form.getByLabel('Full name').fill('Ayaan Warsame');
  await form.getByLabel('Phone number').fill('+252630000004');
  await form.getByLabel('Vehicle').selectOption('Tuk-tuk');
  await form.getByRole('button', { name: 'Add driver' }).click();
  await expect(form.getByText('An account with this phone number already exists.')).toBeVisible();
  await expect(form.getByLabel('Full name')).toHaveValue('Ayaan Warsame');
  await expect(form.getByLabel('Phone number')).toHaveAttribute('aria-invalid', 'true');

  await form.getByLabel('Phone number').fill('+252 63 000 0099');
  await form.getByLabel('Plate number (optional)').fill('HRG 77');
  await form.getByRole('button', { name: 'Add driver' }).click();
  await expect(page.getByRole('heading', { name: 'Ayaan Warsame was added' })).toBeFocused();
  await expect(page.getByTestId('temporary-password')).toHaveText('Kq7m-Xp3r-Hn8w');
  await expect(page.getByText('+252630000099')).toBeVisible();
  await expect(page).toHaveURL(`${COMPANY_URL}/drivers/new`);

  await page.getByRole('link', { name: 'Back to drivers' }).click();
  await expect(row(page, 'Ayaan Warsame')).toContainText('Awaiting first login');
  await expect(row(page, 'Ayaan Warsame')).toContainText('Tuk-tukHRG 77');
  await expect(page.getByTestId('driver-summary')).toHaveText('3 active drivers · 1 online now');
  // The password is shown only once: not kept in the page, not back with the Back button.
  await expect(page.getByText('Kq7m-Xp3r-Hn8w')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(`${COMPANY_URL}/drivers/new`);
  await expect(page.getByRole('form', { name: 'Add driver' })).toBeVisible();
  await expect(page.getByText('Kq7m-Xp3r-Hn8w')).toHaveCount(0);
});

test('"Add another driver" starts a fresh form', async ({ page }) => {
  await openDrivers(page);
  await page.goto('/drivers/new');
  const form = page.getByRole('form', { name: 'Add driver' });
  await form.getByLabel('Full name').fill('Faisal Noor');
  await form.getByLabel('Phone number').fill('+252630000098');
  await form.getByLabel('Vehicle').selectOption('Car');
  await form.getByRole('button', { name: 'Add driver' }).click();
  await page.getByRole('button', { name: 'Add another driver' }).click();
  await expect(page.getByTestId('temporary-password')).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Add driver' }).getByLabel('Full name')).toHaveValue(
    '',
  );
});

test('an admin edits a driver’s name, vehicle and plate', async ({ page }) => {
  await openDrivers(page);
  await row(page, 'Sahra Warsame').getByRole('link', { name: 'Edit Sahra Warsame' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sahra Warsame' })).toBeVisible();
  await expect(page).toHaveTitle('Driver · GAARSI Company Dashboard');
  const form = page.getByRole('form', { name: 'Driver details' });

  await form.getByLabel('Full name').fill('');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form.getByText('Enter the driver’s full name.')).toBeVisible();

  await form.getByLabel('Full name').fill('Sahra Warsame Ali');
  await form.getByLabel('Vehicle').selectOption('Motorbike');
  await form.getByLabel('Plate number (optional)').fill('BRM 5050');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form.getByRole('status')).toHaveText('Changes saved.');
  await expect(page.getByRole('heading', { level: 1, name: 'Sahra Warsame Ali' })).toBeVisible();

  await page.getByRole('link', { name: '← All drivers' }).click();
  await expect(row(page, 'Sahra Warsame Ali')).toContainText('MotorbikeBRM 5050');
  // The sidebar keeps Drivers as the current section on the driver's page.
  await page.goto(`/drivers/${OMAR}`);
  await expect(
    page
      .getByRole('navigation', { name: 'Company Dashboard' })
      .getByRole('link', { name: 'Drivers' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('deactivating asks first, then marks the driver deactivated; reactivating restores', async ({
  page,
}) => {
  await openDrivers(page);
  await page.goto(`/drivers/${OMAR}`);

  await page.getByRole('button', { name: 'Deactivate driver' }).click();
  const dialog = page.getByRole('dialog', { name: 'Deactivate Omar Driver?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Deactivated')).toHaveCount(0);

  await page.getByRole('button', { name: 'Deactivate driver' }).click();
  await page
    .getByRole('dialog', { name: 'Deactivate Omar Driver?' })
    .getByRole('button', { name: 'Deactivate' })
    .click();
  await expect(page).toHaveURL(`${COMPANY_URL}/drivers?deactivated=${OMAR}`);
  await expect(page.getByRole('status')).toHaveText(
    'Omar Driver was deactivated. They have been signed out and can no longer take deliveries.',
  );
  await expect(row(page, 'Omar Driver')).toContainText('Deactivated');
  await expect(row(page, 'Omar Driver')).toContainText('Offline');
  await expect(page.getByTestId('driver-summary')).toHaveText('1 active driver · 0 online now');
  // Deactivated drivers are listed last.
  await expect(table(page).getByRole('row').last()).toContainText('Omar Driver');

  await row(page, 'Omar Driver').getByRole('link', { name: 'Edit Omar Driver' }).click();
  await page.getByRole('button', { name: 'Reactivate driver' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Omar Driver was reactivated. They can sign in and go online again.',
  );
  await expect(row(page, 'Omar Driver')).toContainText('Active');
});

test('staff can see drivers but not add, edit or deactivate them', async ({ page }) => {
  await openDrivers(page, PHONES.staff);
  await expect(row(page, 'Omar Driver')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add driver' })).toHaveCount(0);
  await expect(table(page).getByRole('link')).toHaveCount(0);
  await expect(table(page).getByRole('columnheader', { name: 'Actions' })).toHaveCount(0);

  await page.goto('/drivers/new');
  await expect(page.getByText('Only Company Admins can add drivers')).toBeVisible();
  await expect(page.getByRole('form', { name: 'Add driver' })).toHaveCount(0);

  await page.goto(`/drivers/${OMAR}`);
  await expect(page.getByText('Only Company Admins can change drivers.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Deactivate driver' })).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Driver details' })).toHaveCount(0);
});

test('an unknown driver is not found', async ({ page }) => {
  await openDrivers(page);
  await page.goto('/drivers/7f1c2a9e-0000-4000-8000-999999999999');
  await expect(page.getByText('This page could not be found.')).toBeVisible();
  await expect(page.getByRole('form', { name: 'Driver details' })).toHaveCount(0);
});

test('the driver pages are protected when signed out', async ({ page }) => {
  for (const path of ['/drivers/new', `/drivers/${OMAR}`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});
