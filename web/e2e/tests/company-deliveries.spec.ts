import { expect, test, type Page } from '@playwright/test';
import { COMPANY_URL } from '../playwright.config';
import { logIn, mock, mockStats, PHONES } from './helpers';

// Task 55 (FR-CMP-03 UI): deliveries list with filters, detail with timeline, cancel, and
// create on behalf of a customer. Runs against the mock API's delivery contract (doc 12)
// until the real endpoints land (Notion tasks 60-63, connected in task 68).

test.use({ baseURL: COMPANY_URL });
test.beforeEach(async ({ page, request }) => {
  await mock(request, '/__test/reset');
  // Never load OpenStreetMap tiles from tests (OSM tile usage policy, doc 08).
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort());
});

const id = (n: number) => `d1e1a7e0-0000-4000-8000-${String(n).padStart(12, '0')}`;
const table = (page: Page) => page.getByRole('table', { name: 'Deliveries' });
const bodyRows = (page: Page) => table(page).locator('tbody tr');

async function openDeliveries(page: Page, phone: string = PHONES.companyAdmin) {
  await logIn(page, phone);
  await expect(page.getByTestId('company-name')).toBeVisible();
  await page.goto('/deliveries');
  await expect(page.getByRole('heading', { level: 1, name: 'Deliveries' })).toBeVisible();
}

test('the list shows the newest deliveries, 20 per page', async ({ page }) => {
  await openDeliveries(page);
  await expect(table(page).getByRole('columnheader')).toHaveText([
    'Tracking code',
    'Status',
    'Route',
    'Recipient',
    'Driver',
    'Fee',
    'Created',
  ]);
  await expect(bodyRows(page)).toHaveCount(20);
  await expect(page.getByText('Showing 20 deliveries.')).toBeVisible();
  const first = bodyRows(page).first();
  await expect(first).toContainText('Khadar Jama');
  await expect(first).toContainText('Pending');
  await expect(first).toContainText('Not assigned');
  await expect(first).toContainText('Hargeisa Market');

  await page.getByRole('link', { name: 'Older deliveries' }).click();
  await expect(bodyRows(page)).toHaveCount(3);
  await expect(page.getByText('Showing 3 deliveries (older).')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Older deliveries' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to newest' }).click();
  await expect(bodyRows(page)).toHaveCount(20);
});

test('filters by status and search, kept in the address', async ({ page }) => {
  await openDeliveries(page);
  const filters = page.getByRole('search', { name: 'Filter deliveries' });

  await filters.getByLabel('Status').selectOption('DELIVERED');
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/status=DELIVERED/);
  await expect(bodyRows(page)).toHaveCount(3);
  for (const row of await bodyRows(page).all()) await expect(row).toContainText('Delivered');

  await page.goto('/deliveries');
  await filters.getByLabel('Search').fill('khadar');
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(page.getByText('Showing 1 delivery matching the filters.')).toBeVisible();
  await expect(filters.getByLabel('Search')).toHaveValue('khadar');

  await filters.getByLabel('Search').fill('nobody at all');
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('status')).toHaveText('No deliveries match these filters.');
  await expect(page.getByText('Nothing matches')).toBeVisible();

  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/deliveries`);
  await expect(bodyRows(page)).toHaveCount(20);
});

test('the detail shows the route, people, fee and the timeline in order', async ({ page }) => {
  await openDeliveries(page);
  await page.goto(`/deliveries/${id(6)}`); // seeded as DELIVERED
  await expect(page).toHaveTitle('Delivery · GAARSI Company Dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Delivery');
  await expect(page.getByRole('main')).toContainText('Delivered');
  await expect(page.getByRole('main')).toContainText('Landmark: Near the big mosque');
  await expect(page.getByRole('main')).toContainText('cash on delivery');
  const timeline = page.getByRole('list', { name: 'Status changes' });
  await expect(timeline.getByRole('listitem')).toHaveCount(6);
  await expect(timeline.getByRole('listitem').first()).toContainText(
    'Created by Amina Customer (Customer)',
  );
  await expect(timeline.getByRole('listitem').nth(1)).toContainText(
    'Pending → Assigned by Ali Staff (Staff)',
  );
  await expect(timeline.getByRole('listitem').last()).toContainText('In transit → Delivered');
  // Delivered: no longer cancellable.
  await expect(page.getByRole('button', { name: 'Cancel delivery' })).toHaveCount(0);
  // The sidebar keeps Deliveries as the current section.
  await expect(
    page
      .getByRole('navigation', { name: 'Company Dashboard' })
      .getByRole('link', { name: 'Deliveries' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('a failed delivery shows its reason', async ({ page }) => {
  await openDeliveries(page);
  await page.goto(`/deliveries/${id(7)}`); // seeded as FAILED
  await expect(page.getByText('Failed: Recipient not reachable')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Status changes' })).toContainText(
    '“Recipient not reachable”',
  );
});

test('cancelling asks first, records the reason and updates the timeline', async ({ page }) => {
  await openDeliveries(page);
  await bodyRows(page).first().getByRole('link').click(); // Khadar Jama, PENDING
  await expect(page).toHaveURL(`${COMPANY_URL}/deliveries/${id(1)}`);

  await page.getByRole('button', { name: 'Cancel delivery' }).click();
  const dialog = page.getByRole('dialog', { name: /^Cancel delivery GRS/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep delivery' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Cancel delivery' }).click();
  await dialog.getByLabel('Reason (optional)').fill('Customer will collect it');
  await dialog.getByRole('button', { name: 'Cancel delivery' }).click();
  await expect(page).toHaveURL(`${COMPANY_URL}/deliveries/${id(1)}?cancelled=1`);
  await expect(page.getByRole('status')).toHaveText(/^Delivery GRS\w+ was cancelled\.$/);
  const timeline = page.getByRole('list', { name: 'Status changes' });
  await expect(timeline.getByRole('listitem').last()).toContainText(
    'Pending → Cancelled by Hodan Admin (Company Admin)',
  );
  await expect(timeline).toContainText('“Customer will collect it”');
  await expect(page.getByRole('button', { name: 'Cancel delivery' })).toHaveCount(0);
});

test('a delivery picked up meanwhile cannot be cancelled, and the page says why', async ({
  page,
  request,
}) => {
  await openDeliveries(page);
  await page.goto(`/deliveries/${id(2)}`); // ASSIGNED
  await mock(request, `/__test/pick-up?id=${id(2)}`);
  await page.getByRole('button', { name: 'Cancel delivery' }).click();
  await page
    .getByRole('dialog', { name: /^Cancel delivery/ })
    .getByRole('button', { name: 'Cancel delivery' })
    .click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'This delivery can no longer be cancelled: it has already been picked up or finished.',
  );
});

test('a delivery is created for a customer, with the fee from the backend', async ({
  page,
  request,
}) => {
  await openDeliveries(page);
  await page.getByRole('link', { name: 'New delivery' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New delivery' })).toBeVisible();
  const form = page.getByRole('form', { name: 'New delivery' });

  // Nothing filled in: each mistake is marked next to its field.
  await form.getByRole('button', { name: 'Create delivery' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'Some details are missing or wrong. They are marked below.',
  );
  for (const message of [
    'Enter the customer’s name.',
    'Describe where to pick up.',
    'Choose the pickup point on the map.',
    'Choose the drop-off point on the map.',
    'Enter the recipient’s name.',
    'Say what is being delivered.',
    'Choose a parcel size.',
  ])
    await expect(form.getByText(message)).toBeVisible();

  await form.getByLabel('Customer name').fill('Hamda Yusuf');
  await form.getByLabel('Customer phone').fill('+252 63 444 5566');
  await form.getByLabel('Pickup address').fill('Hargeisa Market, gate 2');
  await form.getByLabel('Pickup landmark (optional)').fill('Opposite the bank');
  // The pickup point by clicking the map; the drop-off by typing its coordinates.
  const pickupMap = page.getByTestId('pickup-map');
  await expect(pickupMap.locator('.leaflet-container, .leaflet-pane').first()).toBeAttached();
  await pickupMap.click({ position: { x: 120, y: 90 } });
  await expect(page.getByRole('group', { name: 'Pickup point' })).toContainText('Pin placed at 9.');
  await form.getByLabel('Drop-off address').fill('Jigjiga Yar, blue house');
  const dropoff = page.getByRole('group', { name: 'Drop-off point' });
  await dropoff.getByLabel('Latitude').fill('9.5802');
  await dropoff.getByLabel('Longitude').fill('44.0553');
  await expect(dropoff).toContainText('Pin placed at 9.5802, 44.0553.');
  await expect(page.getByTestId('fee-estimate')).toHaveText(
    /^Fee: \$\d+\.\d{2} for \d+(\.\d)? (km|m) \(cash on delivery\)\.$/,
  );
  await form.getByLabel('Recipient name').fill('Mohamed Ali');
  await form.getByLabel('Recipient phone').fill('+252634445577');
  await form.getByLabel('What is being delivered').fill('Phone charger');
  await form.getByLabel('Parcel size').selectOption('SMALL');
  await form.getByLabel('Notes for the driver (optional)').fill('Call on arrival');

  await form.getByRole('button', { name: 'Create delivery' }).click();
  await expect(page).toHaveURL(/\/deliveries\/d1e1a7e0-[\w-]+\?created=1$/);
  await expect(page.getByRole('status')).toHaveText(
    'Delivery GRSNEW0001 was created. Give the customer this tracking code.',
  );
  const main = page.getByRole('main');
  await expect(main).toContainText('Pending');
  await expect(main).toContainText('Landmark: Opposite the bank');
  await expect(main).toContainText('Hamda Yusuf +252634445566');
  await expect(main).toContainText('Call on arrival');
  await expect(page.getByRole('list', { name: 'Status changes' })).toContainText(
    'Created by Hodan Admin (Company Admin)',
  );
  expect((await mockStats(request)).deliveriesCreated).toBe(1);

  await page.getByRole('link', { name: '← All deliveries' }).click();
  await expect(bodyRows(page).first()).toContainText('GRSNEW0001');
});

test('staff can create deliveries too', async ({ page }) => {
  await openDeliveries(page, PHONES.staff);
  await expect(page.getByRole('link', { name: 'New delivery' })).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(20);
});

test('before the delivery backend exists, the pages say so and save nothing', async ({
  page,
  request,
}) => {
  await mock(request, '/__test/deliveries-off');
  await openDeliveries(page);
  await expect(page.getByText('Deliveries are not available yet')).toBeVisible();

  await page.goto('/deliveries/new');
  const form = page.getByRole('form', { name: 'New delivery' });
  await form.getByLabel('Customer name').fill('Hamda Yusuf');
  await form.getByLabel('Customer phone').fill('+252634445566');
  await form.getByLabel('Pickup address').fill('Hargeisa Market');
  const pickup = page.getByRole('group', { name: 'Pickup point' });
  await pickup.getByLabel('Latitude').fill('9.5616');
  await pickup.getByLabel('Longitude').fill('44.0651');
  await form.getByLabel('Drop-off address').fill('Jigjiga Yar');
  const dropoff = page.getByRole('group', { name: 'Drop-off point' });
  await dropoff.getByLabel('Latitude').fill('9.5802');
  await dropoff.getByLabel('Longitude').fill('44.0553');
  await expect(page.getByTestId('fee-estimate')).toHaveText(
    'The fee is calculated when the delivery is created.',
  );
  await form.getByLabel('Recipient name').fill('Mohamed Ali');
  await form.getByLabel('Recipient phone').fill('+252634445577');
  await form.getByLabel('What is being delivered').fill('Phone charger');
  await form.getByLabel('Parcel size').selectOption('MEDIUM');
  await form.getByRole('button', { name: 'Create delivery' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'Creating deliveries is not available yet. Nothing was saved.',
  );
  // What was typed stays, including the map points and the size.
  await expect(form.getByLabel('Customer name')).toHaveValue('Hamda Yusuf');
  await expect(dropoff.getByLabel('Latitude')).toHaveValue('9.5802');
  await expect(form.getByLabel('Parcel size')).toHaveValue('MEDIUM');
});

test('an unknown delivery is not found; signed-out visitors go to login', async ({ page }) => {
  for (const path of ['/deliveries', '/deliveries/new', `/deliveries/${id(1)}`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  await openDeliveries(page);
  await page.goto(`/deliveries/${id(999)}`);
  await expect(page.getByText('This page could not be found.')).toBeVisible();
});
