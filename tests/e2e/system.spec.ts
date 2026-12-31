import { expect, test, type Page } from '@playwright/test'

type MediaTest = Window & {
  dispatchMedia: (input: MediaSessionActionDetails) => void
}
const action = (page: Page, details: MediaSessionActionDetails) =>
  page.evaluate((args) => (window as unknown as MediaTest).dispatchMedia(args), details)
const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page) => page.locator('footer input[aria-label="Posição de reprodução"]')

test('Media Session · expõe dados reais e atende aos comandos do sistema', async ({ page }) => {
  await page.addInitScript(() => {
    const register = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession)
    const handlers = new Map<MediaSessionAction, MediaSessionActionHandler>()
    navigator.mediaSession.setActionHandler = (name, handler) => {
      register(name, handler)
      if (handler) handlers.set(name, handler)
      else handlers.delete(name)
    }
    ;(window as unknown as MediaTest).dispatchMedia = (d) => {
      const handler = handlers.get(d.action)
      if (!handler) throw new Error('Comando indisponível ' + d.action)
      handler(d)
    }
  })
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.locator('footer').getByRole('button', { name: 'Reproduzir', exact: true }).click()
  const title = () => page.evaluate(() => navigator.mediaSession.metadata?.title)
  const state = () => page.evaluate(() => navigator.mediaSession.playbackState)
  await expect.poll(state).toBe('playing')
  const info = await page.evaluate(() => {
    const m = navigator.mediaSession.metadata!
    return { title: m.title, artist: m.artist, album: m.album, art: m.artwork[0].src }
  })
  expect(info.title).toBe('O trem da Serra do Mar')
  expect(info.artist).not.toBe('')
  expect(info.album).toBe('MyCasts')
  expect(info.art).toContain('/demo/')
  await action(page, { action: 'pause' })
  await expect.poll(state).toBe('paused')
  await action(page, { action: 'seekto', seekTime: 120 })
  await expect(slider(page)).toHaveValue('120000')
  await action(page, { action: 'seekbackward', seekOffset: 20 })
  await expect(slider(page)).toHaveValue('100000')
  await action(page, { action: 'seekforward' })
  await expect(slider(page)).toHaveValue('130000')
  await action(page, { action: 'play' })
  await expect.poll(state).toBe('playing')
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThan(130050)
  await action(page, { action: 'nexttrack' })
  await expect.poll(title).not.toBe(info.title)
  await expect.poll(state).toBe('playing')
  await action(page, { action: 'previoustrack' })
  await expect.poll(title).toBe(info.title)
  await expect.poll(state).toBe('playing')
  await action(page, { action: 'stop' })
  await expect.poll(state).toBe('paused')
})

test('PWA · espera uma pausa para atualizar e preserva posição e downloads', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await control(page, 'Downloads').first().click()
  await expect(page.locator('main .episodeRow')).toHaveCount(3)
  await page.locator('footer').getByRole('button', { name: 'Reproduzir', exact: true }).click()
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThan(2557300)
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js?versao=2', { scope: '/', updateViaCache: 'none' })
  })
  const apply = control(page, 'Atualizar agora')
  await apply.click({ timeout: 15000 })
  await expect(page.getByText('Pause a reprodução para atualizar.')).toBeVisible()
  await expect(control(page, 'Pausar')).toBeVisible()
  await control(page, 'Pausar').click()
  await control(page, 'Voltar 15 segundos').click()
  const position = Number(await slider(page).inputValue())
  const reload = page.waitForEvent('load')
  await apply.click()
  await reload
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeCloseTo(position, -3)
  await expect(
    page.locator('footer').getByRole('button', { name: 'Reproduzir', exact: true }),
  ).toBeVisible()
  await page.addInitScript(() => {
    // Chromium can reject re-registration when a just-activated script URL differs.
    navigator.serviceWorker.register = async () => {
      throw new TypeError('sem rede')
    }
  })
  await context.setOffline(true)
  await page.reload()
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeCloseTo(position, -3)
  await control(page, 'Downloads').first().click()
  await expect(page.locator('main .episodeRow')).toHaveCount(3)
  await expect(page.getByText('Abra em HTTPS ou localhost para ativar a reprodução.')).toHaveCount(0)
  await page.locator('main .rowImage').first().click()
  await expect(control(page, 'Pausar').first()).toBeVisible()
})
