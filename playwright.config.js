import { defineConfig, devices } from '@playwright/test';

const PORT = 3100; // separate from the normal 3000, so tests never touch your running app

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Starts the real server. It needs data/index.json, so run `npm run ingest` first.
  webServer: {
    command: 'node src/server.js',
    url: `http://127.0.0.1:${PORT}`,
    env: { PORT: String(PORT), HOST: '127.0.0.1' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
