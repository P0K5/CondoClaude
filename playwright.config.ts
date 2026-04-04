import { defineConfig, devices } from '@playwright/test'
import path from 'path'

/**
 * Read environment variables from .env.test.local first, then fall back to .env.local.
 * These are NOT loaded automatically by Playwright — use dotenv or set them in CI.
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000'

export const STORAGE_STATE = path.join(__dirname, 'e2e/fixtures/.auth/admin.json')

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: false, // sequential by default — our tests mutate shared DB state
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
  },

  projects: [
    // 1. Auth setup — runs once before everything else, saves session to disk
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },

    // 2. Main test suite — reuses saved admin session
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: STORAGE_STATE,
      },
      dependencies: ['setup'],
    },
  ],

  globalSetup: './e2e/global-setup.ts',

  // Start the Next.js dev server before running tests.
  // Remove this block if you prefer to start the server manually.
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      E2E_TESTING: 'true',
    },
  },

  timeout: 45_000,
  expect: { timeout: 10_000 },
})
