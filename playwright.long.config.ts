import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/long',
  timeout: 38 * 60_000,
  workers: 1,
  retries: 0,
  outputDir: 'artifacts/endurance-results',
  use: {
    actionTimeout: 15000,
    navigationTimeout: 20000,
    baseURL: 'http://127.0.0.1:3472',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: {
    command: 'npm run start:demo -- --hostname 127.0.0.1 --port 3472',
    url: 'http://127.0.0.1:3472',
    timeout: 60_000,
    reuseExistingServer: false,
  },
})
