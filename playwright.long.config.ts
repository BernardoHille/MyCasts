import { defineConfig } from '@playwright/test'
const demo = 'http://127.0.0.1:3478'
const owner = 'http://127.0.0.1:3479'
export default defineConfig({
  testDir: 'tests/long',
  timeout: 38 * 60_000,
  workers: 2,
  retries: 0,
  outputDir: 'artifacts/endurance-pair-results',
  projects: [
    { name: 'demo', use: { baseURL: demo } },
    { name: 'private', use: { baseURL: owner } },
  ],
  use: {
    actionTimeout: 15000,
    navigationTimeout: 20000,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: [
    {
      command: 'npm run start:demo -- --hostname 127.0.0.1 --port 3478',
      url: demo,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run start -- --hostname 127.0.0.1 --port 3479',
      url: owner,
      env: { APP_ORIGIN: owner },
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
})
