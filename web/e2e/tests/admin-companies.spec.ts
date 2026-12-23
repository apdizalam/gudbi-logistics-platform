import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, COMPANY_URL } from '../playwright.config';
import { logIn, mock, mockStats, PHONES } from './helpers';

// Task 57 (FR-ADM-02 to 04): the Super Admin's companies, applications, approval, rejection,
// suspension and reactivation.

test.use({ baseURL: ADMIN_URL });
test.beforeEach(async ({ request }) => {
  await mock(request, '/__test/reset');
});

const BORAMA = 'c1000000-0000-4000-8000-000000000001';
const SWIFT = 'c1000000-0000-4000-8000-000000000002';
const BURAO = 'c1000000-0000-4000-8000-000000000004';
const ERIGAVO = 'c1000000-0000-4000-8000-000000000005';

const table = (page: Page) => page.getByRole('table', { name: 'Companies' });
const views = (page: Page) => page.getByRole('navigation', { name: 'Company status' });

async function open(page: Page, path = '/companies') {
  await logIn(page, PHONES.superAdmin);
  await expect(page.getByTestId('signed-in-as')).toBeVisible();
  await page.goto(path);
}

test('the list shows every company, applications first and oldest first', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Companies' })).toBeVisible();
  await expect(views(page).getByRole('link')).toHaveText([
    'Applications (2)',
    'Active (1)',
    'Suspended (1)',
    'Rejected (1)',
    'All (5)',
  ]);
  await expect(views(page).getByRole('link', { name: /^All/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(table(page).getByRole('columnheader')).toHaveText([
    'Company',
    'Status',
    'Company Admin',
    'People',
    'Applied',
    'Actions',
  ]);
  const rows = table(page).getByRole('row');
  await expect(rows.nth(1)).toContainText('Hargeisa Swift');
  await expect(rows.nth(1)).toContainText('Waiting for approval');
  await expect(rows.nth(1)).toContainText('New Applicant+252630000006');
  await expect(rows.nth(1).getByRole('link', { name: 'Review Hargeisa Swift' })).toBeVisible();
  await expect(rows.nth(2)).toContainText('Berbera Couriers');
  await expect(rows.nth(3)).toContainText('Borama Express');
  await expect(rows.nth(3)).toContainText('2 drivers · 2 staff');
  await expect(rows.nth(3).getByRole('link', { name: 'View Borama Express' })).toBeVisible();
});

test('views filter by status and search narrows the list', async ({ page }) => {
  await open(page);
  await views(page)
    .getByRole('link', { name: /^Applications/ })
    .click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies?status=PENDING`);
  await expect(table(page).getByRole('row')).toHaveCount(3);

  const search = page.getByRole('search', { name: 'Search companies' });
  await search.getByLabel('Search').fill('berbera');
  await search.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies?status=PENDING&q=berbera`);
  await expect(table(page).getByRole('row')).toHaveCount(2);
  await expect(views(page).getByRole('link', { name: /^All/ })).toHaveText('All (1)');

  // By the admin's phone, across every status.
  await page.goto('/companies?q=%2B252630000041');
  await expect(table(page).getByRole('row').nth(1)).toContainText('Burao Fast');
  await page.goto('/companies?status=SUSPENDED&q=nothing-like-this');
  await expect(page.getByText('No companies match this search')).toBeVisible();
  await page.getByRole('link', { name: 'Clear search' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies?status=SUSPENDED`);
  await expect(table(page)).toContainText('Burao Fast');
});

test('approving an application lets its admin into the Company Dashboard', async ({
  page,
  browser,
  request,
}) => {
  // Before: the applicant is told they are waiting.
  const applicant = await browser.newPage({ baseURL: COMPANY_URL });
  await logIn(applicant, PHONES.pendingCompany);
  await expect(applicant.getByTestId('login-error')).toContainText('waiting for approval');

  await open(page);
  await table(page).getByRole('link', { name: 'Review Hargeisa Swift' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies/${SWIFT}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Hargeisa Swift' })).toBeVisible();
  await expect(page.getByTestId('member-counts')).toHaveText('1 admin · 0 staff · 0 drivers');
  await expect(page.getByRole('list', { name: 'Status history' })).toContainText(
    /Applied 10 Dec 2026, 10:30\s*by New Applicant/,
  );

  // Cancel changes nothing.
  await page.getByRole('button', { name: 'Approve' }).click();
  const dialog = page.getByRole('dialog', { name: 'Approve Hargeisa Swift?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect((await mockStats(request)).companyActions).toBe(0);

  await page.getByRole('button', { name: 'Approve' }).click();
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies/${SWIFT}?done=approve`);
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Hargeisa Swift was approved. Its admin can sign in to the Company Dashboard now.',
  );
  await expect(page.getByRole('main')).toContainText('Active');
  await expect(
    page.getByRole('list', { name: 'Status history' }).getByRole('listitem').first(),
  ).toContainText('Approved');
  await expect(page.getByRole('button', { name: 'Suspend company' })).toBeVisible();

  await logIn(applicant, PHONES.pendingCompany);
  await expect(applicant.getByTestId('company-name')).toHaveText('Hargeisa Swift');
  await applicant.close();
});

test('rejecting needs a reason, which is kept with the company', async ({ page, request }) => {
  await open(page, `/companies/${SWIFT}`);
  await page.getByRole('button', { name: 'Reject' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reject Hargeisa Swift?' });
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(dialog.getByText('Give a reason (at least 3 characters)')).toBeVisible();
  await expect(dialog.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
  expect((await mockStats(request)).companyActions).toBe(0);

  await dialog.getByLabel('Reason').fill('We could not reach you on the contact number.');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies/${SWIFT}?done=reject`);
  await expect(page.getByRole('main')).toContainText(
    'Reason for rejection: We could not reach you on the contact number.',
  );
  await expect(page.getByText('There is nothing more to decide.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Status history' })).toContainText(
    '“We could not reach you on the contact number.”',
  );
});

test('suspending signs the company out at once; reactivating lets it back in', async ({
  page,
  browser,
}) => {
  const company = await browser.newPage({ baseURL: COMPANY_URL });
  await logIn(company, PHONES.companyAdmin);
  await expect(company.getByTestId('company-name')).toHaveText('Borama Express');

  await open(page, `/companies/${BORAMA}`);
  await page.getByRole('button', { name: 'Suspend company' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suspend Borama Express?' });
  await expect(dialog).toContainText('signed out at once');
  await dialog.getByLabel('Reason').fill('Unpaid platform fees');
  await dialog.getByRole('button', { name: 'Suspend company' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    'Borama Express was suspended.',
  );
  await expect(page.getByRole('main')).toContainText('Reason for suspension: Unpaid platform fees');

  // The open company session is over, and signing in again is refused.
  await company.goto('/drivers');
  await expect(company).toHaveURL(/\/login/);
  await logIn(company, PHONES.companyAdmin);
  await expect(company.getByTestId('login-error')).toContainText('suspended');

  await page.getByRole('button', { name: 'Reactivate company' }).click();
  await page
    .getByRole('dialog', { name: 'Reactivate Borama Express?' })
    .getByRole('button', { name: 'Reactivate company' })
    .click();
  await expect(page).toHaveURL(`${ADMIN_URL}/companies/${BORAMA}?done=activate`);
  await logIn(company, PHONES.companyAdmin);
  await expect(company.getByTestId('company-name')).toHaveText('Borama Express');
  await company.close();
});

test('a rejected company has no actions; a suspended one shows its reason', async ({ page }) => {
  await open(page, `/companies/${ERIGAVO}`);
  await expect(page.getByText('There is nothing more to decide.')).toBeVisible();
  await expect(page.getByRole('button')).toHaveText(['Log out']);
  await page.goto(`/companies/${BURAO}`);
  await expect(page.getByRole('main')).toContainText('Reason for suspension: Unpaid platform fees');
  await expect(page.getByRole('button', { name: 'Reactivate company' })).toBeVisible();
});

test('an unknown company is not found', async ({ page }) => {
  await open(page, '/companies/c1000000-0000-4000-8000-000000000099');
  await expect(page.getByText('This page could not be found.')).toBeVisible();
});

test('company pages are for Super Admins only', async ({ page }) => {
  for (const path of ['/companies', `/companies/${SWIFT}`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  // A company admin's sign-in does not open the platform dashboard.
  await logIn(page, PHONES.companyAdmin);
  await expect(page).toHaveURL(/\/login/);
  await page.goto(`/companies/${SWIFT}`);
  await expect(page).toHaveURL(/\/login/);
});
