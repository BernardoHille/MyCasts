import { test, expect } from '@playwright/test'
import { setTimeout as delay } from 'node:timers/promises'
import { LocalLibrary } from '../private/simulator'

test('conexão lenta, salto sem cache, interrupção e retomada automática no ponto pedido', async ({
  page,
  context,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  const slider = page.locator('footer input[aria-label="Posição de reprodução"]')
  const pos = async () => Number(await slider.inputValue())
  const button = (name: string) => page.locator('footer').getByRole('button', { name, exact: true })
  try {
    await library.wire(context)
    let slow = true
    let pending = 0
    await context.route(
      (url) => url.hostname === 'www.googleapis.com' && url.searchParams.get('alt') === 'media',
      async (route) => {
        if (route.request().method() === 'GET' && slow) {
          pending++
          try {
            await delay(4100)
          } finally {
            pending--
          }
        }
        await route.fallback()
      },
    )
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await expect(slider).toHaveValue('0')
    const start = Date.now()
    await button('Reproduzir').click()
    await expect.poll(pos, { timeout: 22000 }).toBeGreaterThan(300)
    const started = Date.now() - start
    expect(started).toBeGreaterThan(4000)
    expect(library.requests).toBeLessThan(10)
    console.log('Partida com atraso de 4,1 s por bloco', started, library.requests)
    await page.keyboard.press('Control+k')
    await page.getByLabel('Pesquisar na biblioteca').fill('trilha')
    await expect.poll(pos).toBeGreaterThan(1500)
    await button('Abrir reprodutor').click()
    const seek = page.locator('.expanded .seek input')
    const at = 3492000
    await seek.evaluate((el, at) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(at))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, at)
    await expect(seek).toHaveValue(String(at))
    await expect.poll(() => pending).toBeGreaterThan(0)
    library.blocked = true
    await context.setOffline(true)
    const message = page.locator('.expanded .playError')
    await expect(message).toContainText('offline', { timeout: 18000 })
    expect(await seek.inputValue()).toBe(String(at))
    await expect.poll(() => pending, { timeout: 8000 }).toBe(0)
    slow = false
    library.blocked = false
    const resume = Date.now()
    await context.setOffline(false)
    await expect
      .poll(async () => Number(await seek.inputValue()), { timeout: 18000 })
      .toBeGreaterThan(at + 350)
    await expect(message).toHaveCount(0)
    await page.locator('.expanded').getByRole('button', { name: 'Pausar', exact: true }).click()
    const saved = Number(await seek.inputValue())
    expect(saved).toBeLessThan(at + 10000)
    await expect
      .poll(async () => Math.abs((await library.position()) - saved), { timeout: 9000 })
      .toBeLessThan(500)
    expect(library.successfulRanges.filter((offset) => offset === 0)).toHaveLength(1)
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
    console.log('Tempo de retorno e posição confirmada', Date.now() - resume, saved)
  } finally {
    await page.close()
    await library.db.close()
  }
})

test('uma pausa durante a espera do primeiro bloco prevalece após voltar à rede', async ({
  page,
  context,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const button = (name: string) => page.locator('footer').getByRole('button', { name, exact: true })
  const time = page.locator('footer input[aria-label="Posição de reprodução"]')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let waiting = false,
    first = true
  try {
    await library.wire(context)
    await context.route(
      (url) => url.hostname === 'www.googleapis.com' && url.searchParams.get('alt') === 'media',
      async (route) => {
        if (first && route.request().method() === 'GET') {
          first = false
          waiting = true
          await gate
          waiting = false
          return route.abort('internetdisconnected')
        }
        await route.fallback()
      },
    )
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await expect(time).toHaveValue('0')
    await button('Reproduzir').click()
    await expect.poll(() => waiting).toBe(true)
    await button('Pausar').click()
    await context.setOffline(true)
    await expect(page.locator('.status')).toContainText('Sem internet')
    release()
    await expect.poll(() => waiting).toBe(false)
    await context.setOffline(false)
    await expect(page.getByText('Sem internet')).toHaveCount(0)
    // Check the whole interval, including the first automatic retry window.
    for (let step = 0; step < 8; step++) {
      await delay(250)
      await expect(time).toHaveValue('0')
      await expect(button('Reproduzir')).toBeVisible()
      await expect(page.locator('footer .playError')).toHaveCount(0)
    }
    expect(await library.position()).toBe(0)
    await button('Reproduzir').click()
    await expect
      .poll(async () => Number(await time.inputValue()), { timeout: 12000 })
      .toBeGreaterThan(300)
    await button('Pausar').click()
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
  } finally {
    release()
    await page.close()
    await library.db.close()
  }
})
