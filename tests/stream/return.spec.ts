import { test, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { LocalLibrary } from '../private/simulator'

const time = (p: Page) => p.locator('footer input[aria-label="Posição de reprodução"]')
const position = async (p: Page) => Number(await time(p).inputValue())
const button = (p: Page, name: string) => p.locator('footer').getByRole('button', { name, exact: true })
test('escuta real por 10 min e retorno ao minuto 3 a partir do cache temporário', async ({
  page,
  context,
}, info) => {
  const library = new LocalLibrary()
  await library.start()
  await library.wire(context)
  const errors: string[] = []
  const watch = (p: Page) => p.on('pageerror', (e) => errors.push(e.name))
  watch(page)
  const path = 'artifacts/stream-' + info.project.name + '.json'
  await mkdir('artifacts', { recursive: true })
  const trace: { position: number; wall: number; blocks: number }[] = []
  try {
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await expect(time(page)).toHaveValue('0')
    const start = Date.now()
    await button(page, 'Reproduzir').click()
    await expect.poll(() => position(page), { timeout: 10000 }).toBeGreaterThan(50)
    const startup = Date.now() - start
    for (let minute = 0; minute <= 10; minute++) {
      await expect
        .poll(() => position(page), { timeout: 80_000, intervals: [500, 1500, 3500] })
        .toBeGreaterThanOrEqual(minute * 60000)
      const entry = {
        position: await position(page),
        wall: Date.now() - start,
        blocks: library.requests,
      }
      trace.push(entry)
      await writeFile(path, JSON.stringify({ trace }, null, 2))
      if (minute % 5 === 0) console.log('Minuto', minute, entry)
    }
    await button(page, 'Pausar').click()
    const stopped = await position(page)
    await expect.poll(async () => Math.abs((await library.position()) - stopped)).toBeLessThan(500)
    const before = library.requests
    expect(before).toBeGreaterThanOrEqual(7)
    expect(before).toBeLessThan(83)
    const back = Date.now()
    await time(page).evaluate((el) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '180000')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await expect(time(page)).toHaveValue('180000')
    await button(page, 'Reproduzir').click()
    await expect.poll(() => position(page)).toBeGreaterThan(180200)
    const seek = Date.now() - back
    await button(page, 'Pausar').click()
    const after = library.requests
    const saved = await position(page)
    await expect.poll(async () => Math.abs((await library.position()) - saved)).toBeLessThan(500)
    await page.close()
    const fresh = await context.newPage()
    watch(fresh)
    await fresh.goto('/')
    await expect.poll(async () => Math.abs((await position(fresh)) - saved)).toBeLessThan(500)
    await button(fresh, 'Reproduzir').click()
    await expect.poll(() => position(fresh)).toBeGreaterThan(saved + 1250)
    await button(fresh, 'Pausar').click()
    const repeated = library.successfulRanges.slice(before).filter((offset) => offset < 3600000)
    const result = {
      startup,
      seek,
      before,
      after,
      afterNewPage: library.requests,
      repeated,
      stopped,
      saved,
      errors,
    }
    console.log(result)
    await writeFile(path, JSON.stringify({ result, trace }, null, 2))
    expect(repeated).toEqual([])
    expect(after).toBe(before)
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
    await fresh.close()
  } finally {
    await context.close()
    await library.db.close()
  }
})
