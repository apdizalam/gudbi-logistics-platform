import { defineConfig } from '@playwright/test';

export const MOCK_API = 'http://localhost:4900';
export const COMPANY_URL = 'http://localhost:3101';
export const ADMIN_URL = 'http://localhost:3102';

const dashboard = (app: string, port: number) => ({
  // A production build: closest to real use, and it never clashes with a running `next dev`.
  command: `pnpm --filter ${app} build && pnpm --filter ${app} exec next start -p ${port}`,
  url: `http://localhost:${port}/login`,
  env: { GAARSI_API_URL: MOCK_API },
  reuseExistingServer: !process.env.CI,
  timeout: 180_000,
});

export default defineConfig({
  testDir: './tests',
  // Tests share the mock API's state (e.g. suspending the company), so they run one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    // CI installs Playwright's Chromium; locally the installed Microsoft Edge is used.
    ...(process.env.CI ? {} : { channel: 'msedge' }),
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node mock-api.mjs',
      url: `${MOCK_API}/health`,
      reuseExistingServer: !process.env.CI,
    },
    dashboard('company-dashboard', 3101),
    dashboard('super-admin-dashboard', 3102),
  ],
});
