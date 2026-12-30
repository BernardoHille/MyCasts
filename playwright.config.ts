import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3467',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: {
    command: 'npm run start:demo -- --hostname 127.0.0.1 --port 3467',
    url: 'http://127.0.0.1:3467',
    reuseExistingServer: false,
    timeout: 60000,
  },
})
