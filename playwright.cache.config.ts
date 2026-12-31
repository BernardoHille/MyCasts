import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:3476'
export default defineConfig({
  testDir: 'tests/stream',
  timeout: 15 * 60_000,
  outputDir: 'artifacts/stream-results',
  workers: 2,
  retries: 0,
  projects: ['chrome', 'msedge'].map((channel) => ({ name: channel, use: { channel } })),
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    viewport: { width: 1366, height: 768 },
    actionTimeout: 15000,
  },
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 3476',
    url: baseURL,
    env: { APP_ORIGIN: baseURL },
    reuseExistingServer: false,
    timeout: 60000,
  },
})
