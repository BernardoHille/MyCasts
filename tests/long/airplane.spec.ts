import { test, expect, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

test('30 minutos reais sem conexão, nova janela offline e reconexão', async ({ page, context }) => {
  const errors: string[] = []
  let transfers = 0
  context.on('request', (r) => {
    if (r.url().includes('/api/sample')) transfers++
  })
  const track = (p: Page) => p.on('pageerror', (err) => errors.push(err.name))
  track(page)
  await page.goto('/')
  const trackName = 'O trem da Serra do Mar'
  await page.getByRole('heading', { name: 'Início', exact: true }).waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  const position = async (p: Page) =>
    Number(await p.locator('footer input[aria-label="Posição de reprodução"]').inputValue())
  await page
    .locator('main .tile')
    .first()
    .getByLabel('Mais opções de ' + trackName)
    .click()
  await btn(page, 'Baixar para ouvir offline').click()
  await btn(page, 'Baixar').click()
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((ok) => {
            const open = indexedDB.open('mycasts-demo')
            open.onsuccess = () => ok(open.result)
          })
          const ready = await new Promise<boolean>((ok) => {
            const q = db.transaction('downloads').objectStore('downloads').getAll()
            q.onsuccess = () => ok(q.result.some((r) => r.total === 27432000 && r.state === 'ready'))
          })
          db.close()
          return ready
        }),
      { timeout: 90000 },
    )
    .toBe(true)
  expect(transfers).toBeGreaterThanOrEqual(53)
  const initial = await position(page)
  expect(initial).toBe(2557000)
  const reads = transfers
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.status')).toContainText('Sem internet')
  console.log('Original verificado, janela offline', transfers)
  const samples: { wall: number; position: number; heap: number; nodes: number }[] = []
  await mkdir('artifacts', { recursive: true })
  const start = Date.now()
  await btn(page, 'Reproduzir').click()
  await expect.poll(() => position(page), { timeout: 8000 }).toBeGreaterThan(initial)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  for (let minute = 0; minute <= 30; minute++) {
    await expect
      .poll(() => position(page), { timeout: 85_000, intervals: [500, 2000, 5000] })
      .toBeGreaterThanOrEqual(initial + minute * 60_000 + 100)
    const route = ['home', 'library', 'downloads', 'stats', 'podcasts', 'history'][minute % 6]
    await page.evaluate((p) => {
      location.hash = p
    }, route)
    await page.locator('.' + route + 'Page').waitFor()
    await expect(btn(page, 'Pausar')).toBeVisible()
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const get = (n: string) => Math.round(metrics.find((x) => x.name === n)!.value)
    const sample = {
      wall: Date.now() - start,
      position: await position(page),
      heap: get('JSHeapUsedSize'),
      nodes: get('Nodes'),
    }
    samples.push(sample)
    await writeFile('artifacts/endurance.json', JSON.stringify({ samples, reads, transfers }, null, 2))
    if (minute % 5 === 0) console.log('Minuto', minute, sample)
    expect(transfers).toBe(reads)
  }
  await btn(page, 'Pausar').click()
  const stopped = await position(page)
  expect(stopped - initial).toBeGreaterThanOrEqual(1800000)
  await page.waitForTimeout(500)
  await page.close()
  const again = await context.newPage()
  track(again)
  await again.goto('/')
  await expect(again.locator('.status')).toContainText('Sem internet')
  const restored = await position(again)
  expect(Math.abs(restored - stopped)).toBeLessThan(1000)
  await btn(again, 'Reproduzir').click()
  await expect.poll(() => position(again)).toBeGreaterThan(stopped + 250)
  await btn(again, 'Pausar').click()
  expect(transfers).toBe(reads)
  await context.setOffline(false)
  await expect(again.getByText('Sem internet')).toHaveCount(0)
  const peak = Math.max(...samples.map((r) => r.heap))
  expect(peak - samples[0].heap).toBeLessThan(32 * 1024 * 1024)
  expect(errors).toEqual([])
  const result = {
    initial,
    stopped,
    restored,
    peak,
    reads,
    transfers,
    errors,
    elapsed: Date.now() - start,
  }
  console.log(result)
  await writeFile('artifacts/endurance.json', JSON.stringify({ result, samples }, null, 2))
})
