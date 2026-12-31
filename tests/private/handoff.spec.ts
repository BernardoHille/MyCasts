import { test, expect, type Page } from '@playwright/test'
import { LocalLibrary, episode } from './simulator'
const slider = (p: Page) => p.locator('.expanded input[aria-label="Posição de reprodução"]')
const position = async (p: Page) => Number(await slider(p).inputValue())
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function open(p: Page) {
  await p.goto('/')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await btn(p, 'Abrir reprodutor').click()
  await expect(slider(p)).toBeVisible()
}
async function seek(p: Page, to: number) {
  await slider(p).evaluate((e, n) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    set.call(e, String(n))
    e.dispatchEvent(new Event('input', { bubbles: true }))
  }, to)
  await expect(slider(p)).toHaveValue(String(to))
}
test('dois navegadores, PostgreSQL local e transporte simulado · 42:37 → 58:12 → offline → sincronização', async ({
  browser,
  baseURL,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  const mobile = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    await library.wire(desktop)
    await library.wire(mobile)
    const pc = await desktop.newPage(),
      phone = await mobile.newPage()
    const errors: string[] = []
    for (const p of [pc, phone]) p.on('pageerror', (err) => errors.push(err.name))
    await open(pc)
    await expect(pc.locator('.listeningInfo')).toContainText(episode.title)
    library.deniedOnce = true
    await btn(pc, 'Reproduzir').click()
    await expect.poll(() => position(pc), { timeout: 11000 }).toBeGreaterThan(100)
    await btn(pc, 'Pausar').click()
    await seek(pc, 2557000)
    await expect.poll(() => library.position()).toBe(2557000)
    expect(library.rejected).toBe(1)
    expect(library.refresh).toBeGreaterThanOrEqual(2)
    const firstReads = library.requests
    expect(firstReads).toBeGreaterThan(0)
    expect(firstReads).toBeLessThan(83)
    await open(phone)
    await expect(slider(phone)).toHaveValue('2557000')
    await btn(phone, 'Reproduzir').click()
    await expect.poll(() => position(phone), { timeout: 11000 }).toBeGreaterThan(2557100)
    await btn(phone, 'Pausar').click()
    library.failSync = true
    await seek(phone, 3492000)
    await expect(phone.locator('.status')).toContainText('Sincronização pendente')
    expect(await library.position()).toBeLessThan(3492000)
    library.failSync = false
    await btn(phone, 'Minimizar reprodutor').click()
    await btn(phone, 'Tentar de novo').click()
    await expect.poll(() => library.position()).toBe(3492000)
    await pc.reload()
    await btn(pc, 'Abrir reprodutor').click()
    await expect(slider(pc)).toHaveValue('3492000')
    await btn(phone, 'Abrir reprodutor').click()
    await btn(phone, 'Baixar para ouvir offline').click()
    await phone.getByText('Este dispositivo é pessoal e confiável').click()
    await btn(phone, 'Baixar').click()
    await expect(btn(phone, 'Disponível offline')).toBeVisible({ timeout: 42000 })
    const transferred = library.requests
    await mobile.setOffline(true)
    await phone.reload()
    await btn(phone, 'Abrir reprodutor').click()
    await expect(slider(phone)).toHaveValue('3492000')
    await btn(phone, 'Reproduzir').click()
    await expect.poll(() => position(phone)).toBeGreaterThan(3492300)
    await btn(phone, 'Pausar').click()
    await seek(phone, 182000)
    await phone.reload()
    await btn(phone, 'Abrir reprodutor').click()
    await expect(slider(phone)).toHaveValue('182000')
    expect(library.requests).toBe(transferred)
    expect(await library.position()).toBe(3492000)
    await mobile.setOffline(false)
    await expect.poll(() => library.position()).toBe(182000)
    await pc.reload()
    await btn(pc, 'Abrir reprodutor').click()
    await expect(slider(pc)).toHaveValue('182000')
    const rows = await library.exchange([], 0)
    expect(rows.rows.some((row) => row.kind === 'sessions')).toBe(true)
    expect(library.errors).toEqual([])
    expect(errors).toEqual([])
    console.log(
      'Posição final, blocos lidos na partida e total, renovações, sincronizações',
      await library.position(),
      firstReads,
      transferred,
      library.refresh,
      library.batches,
    )
  } finally {
    await desktop.close()
    await mobile.close()
    await library.db.close()
  }
})
test('a sessão mais nova assume o mesmo episódio e pode ouvir os minutos finais após reabrir', async ({
  browser,
  baseURL,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const desktop = await browser.newContext({ baseURL })
  const mobile = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    await library.wire(desktop)
    await library.wire(mobile)
    const pc = await desktop.newPage(),
      phone = await mobile.newPage()
    await open(pc)
    await btn(pc, 'Reproduzir').click()
    await expect.poll(() => position(pc)).toBeGreaterThan(200)
    await open(phone)
    await seek(phone, 7100000)
    await expect.poll(() => library.position()).toBe(7100000)
    await pc.bringToFront()
    await pc.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(btn(pc, 'Reproduzir')).toBeVisible()
    await expect(slider(pc)).toHaveValue('7100000')
    await phone.reload()
    await btn(phone, 'Abrir reprodutor').click()
    await expect(slider(phone)).toHaveValue('7100000')
    await btn(phone, 'Reproduzir').click()
    await expect.poll(() => position(phone), { timeout: 10000 }).toBeGreaterThan(7100200)
    await btn(phone, 'Pausar').click()
    await expect.poll(() => library.position()).toBeGreaterThan(7100200)
    expect(library.errors).toEqual([])
  } finally {
    await desktop.close()
    await mobile.close()
    await library.db.close()
  }
})

test('retoma a sincronização depois de reabrir offline mesmo sem receber o evento online', async ({
  page,
  context,
}) => {
  const library = new LocalLibrary()
  await library.start()
  try {
    await library.wire(context)
    await page.goto('/#storage')
    const trust = page.getByRole('switch', { name: 'Confiar neste dispositivo' })
    await trust.click()
    await expect(trust).toHaveAttribute('aria-checked', 'true')
    await btn(page, 'Abrir reprodutor').click()
    await expect(page.locator('.listeningInfo')).toContainText(episode.title)
    await seek(page, 2557000)
    await expect.poll(() => library.position()).toBe(2557000)
    await context.setOffline(true)
    await expect(page.locator('.status')).toContainText('Sem internet')
    await page.addInitScript(() => {
      window.addEventListener('online', (event) => event.stopImmediatePropagation(), { capture: true })
    })
    await page.reload()
    await btn(page, 'Abrir reprodutor').click()
    await expect(slider(page)).toHaveValue('2557000')
    await seek(page, 182000)
    expect(await library.position()).toBe(2557000)
    await context.setOffline(false)
    await expect.poll(() => library.position(), { timeout: 9000 }).toBe(182000)
    await expect(page.locator('.status')).toHaveCount(0)
    expect(library.errors).toEqual([])
  } finally {
    await page.close()
    await library.db.close()
  }
})
