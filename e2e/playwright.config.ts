import { defineConfig, devices } from '@playwright/test';

/** Runs against a site that is already up. E2E_REAL_AI=true also judges the wording of real translations. */
export default defineConfig({
  testDir: '.',
  outputDir: '../.test-artifacts/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list']],
  use: { actionTimeout: 20_000, ignoreHTTPSErrors: !!process.env.E2E_WEB?.startsWith('https://localhost'), baseURL: process.env.E2E_WEB ?? 'http://localhost:3000', trace: 'retain-on-failure', screenshot: 'only-on-failure', ...devices['Desktop Chrome'] },
});
