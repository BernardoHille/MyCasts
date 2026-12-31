import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:3474'
const common = [/e2e[\\/](device|matrix)\.spec\.ts$/, /compat[\\/]capabilities\.spec\.ts$/]
const listening = /e2e[\\/](listener|collection)\.spec\.ts$/
export default defineConfig({
  testDir: 'tests',
  outputDir: 'artifacts/compatibility-results',
  timeout: 65000,
  workers: 2,
  retries: 0,
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 15000,
    navigationTimeout: 25000,
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
      testMatch: /compat[\\/]capabilities\.spec\.ts$/,
    },
    { name: 'firefox', use: { browserName: 'firefox' }, testMatch: [...common, listening] },
    { name: 'webkit', use: { browserName: 'webkit' }, testMatch: common },
    // Keep the direct listening check independently runnable on hosts with a native WebKit decoder.
    { name: 'webkit-audio', use: { browserName: 'webkit' }, testMatch: listening },
  ],
  webServer: {
    command: 'npm run start:demo -- --hostname 127.0.0.1 --port 3474',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60000,
  },
})
