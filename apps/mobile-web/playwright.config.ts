import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests for the web app. They run against the exported build
 * (npm run build:web), served with the headers expo-sqlite needs.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:8081',
    trace: 'off',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/serve-web.mjs dist',
    url: 'http://localhost:8081',
    reuseExistingServer: !process.env.CI,
  },
});
