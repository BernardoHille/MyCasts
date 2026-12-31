import { chromium, test, expect } from '@playwright/test'

test('instala, abre e remove a PWA de teste em um perfil temporário do Chromium', async ({
  baseURL,
}) => {
  const manifestId = new URL('/', baseURL).href
  expect(manifestId).toBe('http://127.0.0.1:3477/')
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  })
  const page = ctx.pages()[0] || (await ctx.newPage())
  const cdp = await ctx.newCDPSession(page)
  let installed = false
  try {
    await page.goto(manifestId)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await page.getByRole('button', { name: 'Downloads', exact: true }).first().click()
    await expect(page.locator('main .episodeRow')).toHaveCount(3)
    await cdp.send('Page.enable')
    expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])
    await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: manifestId })
    installed = true
    await cdp.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' })
    const newPage = ctx.waitForEvent('page', { timeout: 20000 })
    await cdp.send('PWA.launch', { manifestId })
    const app = await newPage
    await app.locator('main .homePage').waitFor({ timeout: 15000 })
    const mode = await app.evaluate(() => matchMedia('(display-mode: standalone)').matches)
    console.log('Instalação concluída', { standalone: mode })
    expect(mode).toBeTruthy()
    await ctx.setOffline(true)
    await app.reload()
    await app.getByRole('button', { name: 'Downloads', exact: true }).first().click()
    await expect(app.locator('main .episodeRow')).toHaveCount(3)
    await app.locator('main .rowImage').first().click()
    await expect.poll(() => app.evaluate(() => navigator.mediaSession.playbackState)).toBe('playing')
    await app.close()
  } finally {
    try {
      if (installed) {
        await ctx.setOffline(false)
        await cdp.send('PWA.uninstall', { manifestId })
        console.log('Aplicativo de teste removido')
      }
    } finally {
      await ctx.close()
    }
  }
})
