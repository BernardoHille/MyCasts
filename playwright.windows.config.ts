import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:3477'
export default defineConfig({
  testDir: 'tests',
  outputDir: 'artifacts/windows-results',
  workers: 2,
  retries: 0,
  timeout: 120000,
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [
    ...['chrome', 'msedge'].map((channel) => ({
      name: channel,
      testMatch: /e2e[\\/](listener|device|system|collection)\.spec\.ts$/,
      use: { channel },
    })),
    ...['chrome', 'msedge'].map((channel) => ({
      name: 'formats-' + channel,
      testMatch: /system[\\/]formats\.spec\.ts$/,
      use: { channel },
    })),
    { name: 'install', testMatch: /system[\\/]desktop-install\.spec\.ts$/ },
  ],
  webServer: {
    command: 'npm run start:demo -- --hostname 127.0.0.1 --port 3477',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60000,
  },
})
