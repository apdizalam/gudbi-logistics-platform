import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ADMIN_URL, MOCK_API } from '../playwright.config';
import { logIn, mock, mockStats, PASSWORD, PHONES } from './helpers';

// Task 58 (FR-ADM-05 to 08): the Super Admin's platform statistics, users, configuration and
// audit log.

test.use({ baseURL: ADMIN_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

const BORAMA = 'c1000000-0000-4000-8000-000000000001';

async function open(page: Page, path: string) {
  await logIn(page, PHONES.superAdmin);
  await expect(page.getByTestId('signed-in-as')).toBeVisible();
  await page.goto(path);
}

/** Signs a person in straight against the API (as the mobile app would) and returns a check. */
async function apiSession(request: APIRequestContext, phone: string) {
  const login = await request.post(`${MOCK_API}/api/v1/auth/login`, {
    data: { phone, password: PASSWORD },
  });
  expect(login.status()).toBe(200);
  const { accessToken } = await login.json();
  return async () =>
    (
      await request.get(`${MOCK_API}/api/v1/me`, {
        headers: { authorization: `Bearer ${accessToken}` },
      })
    ).status();
}

const usersTable = (page: Page) => page.getByRole('table', { name: 'Users' });
const auditTable = (page: Page) => page.getByRole('table', { name: 'Audit log entries' });

test.describe('overview (FR-ADM-06)', () => {
  test('shows platform figures and says plainly what is not recorded yet', async ({ page }) => {
    await open(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Platform overview' })).toBeVisible();
    await expect(page.getByTestId('stat-companies')).toHaveText('1');
    await expect(page.getByTestId('stat-drivers')).toHaveText('1');
    await expect(page.getByText('of 2 drivers')).toBeVisible();
    await expect(page.getByTestId('stat-customers')).toHaveText('1');
    await expect(page.getByTestId('stat-deliveries')).toHaveText('—');
    await expect(page.getByText('Recorded once deliveries go live.')).toBeVisible();
    await expect(page.getByTestId('stat-ai')).toHaveText('—');
    await expect(page.getByText('Recorded once AI features go live.')).toBeVisible();

    await page.getByRole('link', { name: '2 applications waiting' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/companies?status=PENDING`);
  });

  test('an unavailable backend shows a message, not zeros', async ({ page, request }) => {
    await mock(request, '/__test/stats-off');
    await open(page, '/');
    await expect(page.getByText('Statistics could not be loaded')).toBeVisible();
    await expect(page.getByTestId('stat-companies')).toHaveCount(0);
  });
});

test.describe('users (FR-ADM-05)', () => {
  test('lists everyone with their roles and filters by search, role and account', async ({
    page,
  }) => {
    await open(page, '/users');
    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
    await expect(usersTable(page).getByRole('columnheader')).toHaveText([
      'Person',
      'Roles',
      'Account',
      'Last sign-in',
      'Actions',
    ]);
    await expect(usersTable(page).getByRole('row')).toHaveCount(7);
    await expect(page.getByRole('main').getByRole('status')).toHaveText('6 people.');
    const hodan = usersTable(page).getByRole('row', { name: /Hodan Admin/ });
    await expect(hodan).toContainText('Company Admin, Borama Express');

    const search = page.getByRole('search', { name: 'Search users' });
    await search.getByLabel('Search').fill('Amina');
    await search.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/q=Amina/);
    await expect(usersTable(page).getByRole('row')).toHaveCount(2);
    await expect(usersTable(page)).toContainText('Customer');

    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/users`);
    await search.getByLabel('Role').selectOption('DRIVER');
    await search.getByRole('button', { name: 'Search' }).click();
    await expect(usersTable(page).getByRole('row')).toHaveCount(2);
    await expect(usersTable(page)).toContainText('Omar Driver');

    await page.goto('/users?q=nobody-here');
    await expect(page.getByText('Nobody matches these filters')).toBeVisible();
  });

  test('deactivating ends every session and blocks sign-in; reactivating restores it', async ({
    page,
    request,
  }) => {
    const aminaSession = await apiSession(request, PHONES.customer);
    expect(await aminaSession()).toBe(200);

    await open(page, '/users');
    await usersTable(page).getByRole('link', { name: 'Amina Customer', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Amina Customer' })).toBeVisible();
    await expect(page.getByTestId('active-sessions')).toHaveText('Signed in on 1 device.');

    await page.getByRole('button', { name: 'Deactivate account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Deactivate Amina Customer?' });
    await expect(dialog).toContainText('cannot sign in until you reactivate them');
    await dialog.getByRole('button', { name: 'Deactivate account' }).click();

    await expect(page.getByRole('main').getByRole('status')).toHaveText(
      'Amina Customer was deactivated and signed out everywhere.',
    );
    await expect(
      page.getByText('Deactivated', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByTestId('active-sessions')).toHaveText('Not signed in anywhere.');
    expect(await aminaSession()).toBe(401);
    const refused = await request.post(`${MOCK_API}/api/v1/auth/login`, {
      data: { phone: PHONES.customer, password: PASSWORD },
    });
    expect(refused.status()).toBe(401);

    await page.getByRole('button', { name: 'Reactivate account' }).click();
    await page
      .getByRole('dialog', { name: 'Reactivate Amina Customer?' })
      .getByRole('button', { name: 'Reactivate account' })
      .click();
    await expect(page.getByRole('main').getByRole('status')).toHaveText(
      'Amina Customer was reactivated. They can sign in again.',
    );
    expect(await (await apiSession(request, PHONES.customer))()).toBe(200);
    expect((await mockStats(request)).userActions).toBe(2);
  });

  test('ending sessions signs a person out but keeps the account; Cancel changes nothing', async ({
    page,
    request,
  }) => {
    const hodanSession = await apiSession(request, PHONES.companyAdmin);
    await open(page, '/users');
    await usersTable(page).getByRole('link', { name: 'Hodan Admin', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Borama Express' })).toHaveAttribute(
      'href',
      `/companies/${BORAMA}`,
    );

    await page.getByRole('button', { name: 'End all sessions' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect((await mockStats(request)).userActions ?? 0).toBe(0);

    await page.getByRole('button', { name: 'End all sessions' }).click();
    await page
      .getByRole('dialog', { name: 'End all of Hodan Admin’s sessions?' })
      .getByRole('button', { name: 'End all sessions' })
      .click();
    await expect(page.getByRole('main').getByRole('status')).toHaveText(
      'Hodan Admin was signed out everywhere. Their account is still active.',
    );
    await expect(page.getByTestId('active-sessions')).toHaveText('Not signed in anywhere.');
    await expect(page.getByRole('button', { name: 'End all sessions' })).toBeDisabled();
    expect(await hodanSession()).toBe(401);
    expect(await (await apiSession(request, PHONES.companyAdmin))()).toBe(200);
  });

  test('a Super Admin’s own page has no actions on their account', async ({ page }) => {
    await open(page, '/users/u-super');
    await expect(page.getByRole('heading', { level: 1, name: 'Platform Admin' })).toBeVisible();
    await expect(page.getByText('This is your own account.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Deactivate account' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'End all sessions' })).toHaveCount(0);
  });

  test('an unknown person shows Not found', async ({ page }) => {
    await open(page, '/users/u-nobody');
    await expect(page.getByText('This page could not be found.')).toBeVisible();
  });
});

test.describe('configuration (FR-ADM-07)', () => {
  test('shows the defaults and saves each card; the change is in the audit log', async ({
    page,
    request,
  }) => {
    await open(page, '/configuration');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Platform configuration' }),
    ).toBeVisible();
    const ai = page.getByRole('form', { name: 'AI' });
    await expect(ai.getByLabel('AI features on')).not.toBeChecked();
    await expect(ai.getByLabel('Requests per person per day')).toHaveValue('20');
    await expect(ai.getByText('Default values, never changed.')).toBeVisible();

    await ai.getByLabel('AI features on').check();
    await ai.getByLabel('Requests per person per day').fill('35');
    await ai.getByRole('button', { name: 'Save AI settings' }).click();
    await expect(ai.getByRole('status')).toHaveText('AI saved.');
    await expect(ai.getByText(/Last changed .* by Platform Admin\./)).toBeVisible();

    await page.reload();
    await expect(ai.getByLabel('AI features on')).toBeChecked();
    await expect(ai.getByLabel('Requests per person per day')).toHaveValue('35');
    expect((await mockStats(request)).configSaves).toBe(1);

    const features = page.getByRole('form', { name: 'Features' });
    await expect(features.getByLabel('Partner API')).not.toBeChecked();
    await features.getByLabel('Partner API').check();
    await features.getByRole('button', { name: 'Save features' }).click();
    await expect(features.getByRole('status')).toHaveText('Features saved.');

    await page.goto('/audit-logs?action=config');
    await expect(auditTable(page).getByRole('row')).toHaveCount(3);
    await expect(auditTable(page)).toContainText('Platform configuration changed by a Super Admin');
    await expect(auditTable(page)).toContainText('"from":20,"to":35');
  });

  test('mistakes show next to the field and nothing is saved', async ({ page, request }) => {
    await open(page, '/configuration');
    const ai = page.getByRole('form', { name: 'AI' });
    await ai.getByLabel('Requests per person per day').fill('-3');
    await ai.getByRole('button', { name: 'Save AI settings' }).click();
    await expect(ai.getByLabel('Requests per person per day')).toHaveAccessibleDescription(
      'Enter a whole number from 0 to 1,000.',
    );
    await expect(ai.getByLabel('Requests per person per day')).toHaveValue('-3');

    const area = page.getByRole('form', { name: 'Service area' });
    await expect(area.getByLabel('South (latitude)')).toHaveValue('8');
    await area.getByLabel('North (latitude)').fill('7');
    await area.getByLabel('East (longitude)').fill('east');
    await area.getByRole('button', { name: 'Save service area' }).click();
    await expect(area.getByLabel('North (latitude)')).toHaveAccessibleDescription(
      'North must be greater than south.',
    );
    await expect(area.getByLabel('East (longitude)')).toHaveAccessibleDescription(
      'Enter degrees from -180 to 180, e.g. 9.56.',
    );
    expect((await mockStats(request)).configSaves ?? 0).toBe(0);

    await area.getByLabel('North (latitude)').fill('10.5');
    await area.getByLabel('East (longitude)').fill('46');
    await area.getByRole('button', { name: 'Save service area' }).click();
    await expect(area.getByRole('status')).toHaveText('Service area saved.');
  });
});

test.describe('audit logs (FR-ADM-08)', () => {
  test('shows entries newest first and pages through them 50 at a time', async ({ page }) => {
    await open(page, '/audit-logs?actor=Amina&action=auth.login');
    await expect(page.getByRole('heading', { level: 1, name: 'Audit logs' })).toBeVisible();
    await expect(auditTable(page).getByRole('columnheader')).toHaveText([
      'When',
      'Action',
      'By',
      'Company',
      'Details',
    ]);
    await expect(auditTable(page).getByRole('row')).toHaveCount(51);
    await expect(page.getByRole('link', { name: 'Newest entries' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Older entries' }).click();
    await expect(auditTable(page).getByRole('row')).toHaveCount(6);
    await expect(page.getByRole('link', { name: 'Older entries' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Newest entries' }).click();
    await expect(auditTable(page).getByRole('row')).toHaveCount(51);
  });

  test('filters by company, action group and date', async ({ page }) => {
    await open(page, '/audit-logs');
    const filters = page.getByRole('search', { name: 'Filter audit logs' });
    await filters.getByLabel('Company').selectOption({ label: 'Borama Express' });
    await filters.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(new RegExp(`companyId=${BORAMA}`));
    await expect(auditTable(page).getByRole('row')).toHaveCount(4);
    await expect(auditTable(page).getByRole('cell', { name: 'Platform', exact: true })).toHaveCount(
      0,
    );

    await filters.getByLabel('Action').selectOption({ label: 'All company actions' });
    await filters.getByRole('button', { name: 'Filter' }).click();
    await expect(auditTable(page).getByRole('row')).toHaveCount(3);
    await expect(auditTable(page)).toContainText('Company approved');
    await expect(auditTable(page).getByRole('link', { name: 'Platform Admin' })).toHaveAttribute(
      'href',
      '/users/u-super',
    );

    await filters.getByLabel('To').fill('2026-12-01');
    await filters.getByRole('button', { name: 'Filter' }).click();
    await expect(auditTable(page).getByRole('row')).toHaveCount(2);
    await expect(auditTable(page)).toContainText('Company application submitted');

    await filters.getByLabel('From').fill('2027-01-01');
    await filters.getByLabel('To').fill('');
    await filters.getByRole('button', { name: 'Filter' }).click();
    await expect(page.getByText('No entries match these filters')).toBeVisible();
    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/audit-logs`);
  });

  test('a company action shows up with its reason', async ({ page }) => {
    await open(page, `/companies/${BORAMA}`);
    await page.getByRole('button', { name: 'Suspend company' }).click();
    await page.getByRole('dialog').getByLabel('Reason').fill('Unpaid platform fees');
    await page.getByRole('dialog').getByRole('button', { name: 'Suspend company' }).click();
    await expect(page.getByRole('main').getByRole('status')).toBeVisible();

    await page.goto('/audit-logs?action=company.suspended');
    await expect(auditTable(page).getByRole('row')).toHaveCount(2);
    await expect(auditTable(page)).toContainText('reason: Unpaid platform fees');
    await expect(auditTable(page)).toContainText('from: ACTIVE');
  });
});
