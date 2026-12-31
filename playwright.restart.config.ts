import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:3480'
export default defineConfig({
  testDir: 'tests/system',
  testMatch: '**/restart.spec.ts',
  outputDir: 'artifacts/restart-results',
  retries: 0,
  workers: 2,
  timeout: 160000,
  use: { baseURL },
  projects: [{ name: 'chrome' }, { name: 'msedge' }],
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 3480',
    url: baseURL,
    env: { APP_ORIGIN: baseURL },
    timeout: 60000,
    reuseExistingServer: false,
  },
})
