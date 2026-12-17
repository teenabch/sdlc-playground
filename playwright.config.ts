import path from 'node:path'
import { defineConfig } from '@playwright/test'

// The end-to-end tests reset their database, so a wrong path would destroy real records
// (plan risk 1). npm test picks the path once and passes it down: a path picked here would
// differ between workers, because each one reads this file again.
const repoRoot = import.meta.dirname
const db = process.env.ACCOUNTABLE_E2E_DB
if (!db) {
  throw new Error('ACCOUNTABLE_E2E_DB is not set. Run the end-to-end tests with npm test.')
}
if (path.resolve(db) === path.resolve(repoRoot, 'data', 'accountable.db')) {
  throw new Error('ACCOUNTABLE_E2E_DB points at the real database, data/accountable.db. Refusing to run.')
}

export const API_PORT = 8766
export const WEB_PORT = 5174

export default defineConfig({
  testDir: 'e2e',
  // The tests share one database.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // In CI, also an HTML report, which the workflow uploads when the run fails.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    channel: 'chrome',
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'app', testIgnore: /stress\.spec\.ts$/ },
    { name: 'stress', testMatch: /stress\.spec\.ts$/, dependencies: ['app'] },
  ],
  webServer: [
    {
      command: `uv run --no-sync python -m accountable.cli serve --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/meta`,
      reuseExistingServer: false,
      env: { ACCOUNTABLE_DB_PATH: db, ACCOUNTABLE_TEST: '1' },
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npm run dev -w frontend -- --port ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      reuseExistingServer: false,
      // A Vite cache of its own, so the tests' Vite never disturbs a running copy.
      env: {
        ACCOUNTABLE_API_PORT: String(API_PORT),
        ACCOUNTABLE_VITE_CACHE: path.join(repoRoot, 'node_modules', '.vite-e2e'),
      },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
})
