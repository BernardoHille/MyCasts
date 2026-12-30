import { defineConfig } from '@playwright/test'
const url = 'http://127.0.0.1:3475'
export default defineConfig({
  testDir: 'tests/private',
  retries: 0,
  workers: 1,
  timeout: 90000,
  outputDir: 'artifacts/private-results',
  use: {
    baseURL: url,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    actionTimeout: 12000,
    navigationTimeout: 20000,
  },
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 3475',
    env: { APP_ORIGIN: url },
    url,
    timeout: 60000,
    reuseExistingServer: false,
  },
})
