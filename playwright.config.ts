import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['junit', { outputFile: 'junit-results/playwright.xml', includeProjectInTestName: true }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    channel: (process.env.PLAYWRIGHT_CHANNEL || undefined) as 'chrome' | undefined,
  },
  projects: [
    {
      name: 'mobile',
      testMatch: /tests\/(e2e|blackbox)\/.*\.spec\.ts/,
      use: {
        ...devices['Pixel 5'],
        permissions: ['camera', 'geolocation'],
        geolocation: { latitude: -1.831239, longitude: -78.183406 },
        launchOptions: {
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
    {
      name: 'desktop',
      testMatch: /tests\/(e2e|blackbox)\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.E2E_EXTERNAL_SERVER
    ? undefined
    : {
        command: process.env.CI
          ? 'node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000'
          : 'node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000',
        url: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
