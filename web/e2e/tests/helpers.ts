import { expect, type Page, type APIRequestContext } from '@playwright/test';
import { MOCK_API } from '../playwright.config';

export const PASSWORD = 'passphrase 1';
export const PHONES = {
  superAdmin: '+252630000001',
  companyAdmin: '+252630000002',
  staff: '+252630000003',
  driver: '+252630000004',
  customer: '+252630000005',
  pendingCompany: '+252630000006',
} as const;

export async function logIn(page: Page, phone: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Phone number').fill(phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

export const mock = (request: APIRequestContext, path: string) => request.get(`${MOCK_API}${path}`);

export async function mockStats(request: APIRequestContext) {
  return (await (await mock(request, '/__test/stats')).json()) as {
    refreshCalls: number;
    reuseDetected: number;
    logouts: number;
    deliveriesCreated?: number;
    settingsSaves?: number;
    companyActions?: number;
    userActions?: number;
    configSaves?: number;
  };
}

/** The session lives only in httpOnly cookies that page scripts cannot read. */
export async function expectHttpOnlySession(page: Page) {
  const cookies = await page.context().cookies();
  const session = cookies.filter((c) => c.name.includes('gaarsi_'));
  expect(session.map((c) => c.name).sort()).toHaveLength(2);
  for (const c of session) {
    expect(c.httpOnly, c.name).toBe(true);
    expect(c.sameSite, c.name).toBe('Strict');
  }
  expect(await page.evaluate(() => document.cookie)).not.toContain('gaarsi_');
}
