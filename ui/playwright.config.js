import { defineConfig, devices } from '@playwright/test'

// E2E runs against the real Go binary serving the embedded UI, not the vite dev
// server: the smart playlist flow spans /api and the SPA, so a mocked backend
// would not prove anything. `npm run e2e` builds both first.
const PORT = process.env.ND_E2E_PORT || '4699'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The server keeps one SQLite database, so specs share state and must not race.
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.mjs',
  use: {
    baseURL: `http://localhost:${PORT}`,
    storageState: 'e2e/.auth/admin.json',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node e2e/start-server.mjs ${PORT}`,
    url: `http://localhost:${PORT}/app/`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
