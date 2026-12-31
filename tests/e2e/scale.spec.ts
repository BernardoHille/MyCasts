import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

test('acervo grande · 20 mil episódios em mil podcasts, busca e paginação', async ({
  page,
  context,
}) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.goto('/')
  await page.locator('main .tile').first().waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('mycasts-demo')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const now = Date.now()
    const id = (n: number) => '76001010-0000-4000-8000-' + String(n).padStart(12, '0')
    for (let offset = 0; offset < 20000; offset += 1000) {
      const tx = db.transaction('rows', 'readwrite')
      const put = (kind: string, data: { id: string } & Record<string, unknown>) =>
        tx.objectStore('rows').put({
          kind,
          id: data.id,
          data,
          key: kind + ':' + data.id,
          changed: now,
          revision: 0,
          pending: 0,
        })
      if (offset === 0)
        put('queue', {
          id: '00000000-0000-4000-8000-000000000001',
          current: '10000000-0000-4000-8000-000000000107',
          items: Array.from({ length: 20000 }, (_, i) => id(i)),
          past: [],
          repeat: false,
        })
      for (let i = offset; i < offset + 1000; i++) {
        const index = Math.floor(i / 20)
        const podcastId = id(30000 + index)
        const added = now - (20001 + i) * 3600000
        if (i % 20 === 0)
          put('podcasts', {
            id: podcastId,
            name: 'Arquivo sonoro ' + index,
            category: 'Cultura',
            author: 'Coletivo ' + index,
            description: 'Memória de um lugar',
            added,
          })
        put('episodes', {
          id: id(i),
          podcastId,
          title: i === 19999 ? 'Agulha entre acácias' : 'As vozes do bairro ' + i,
          description:
            'Entrevistas com os moradores sobre a arquitetura e a história do bairro. '.repeat(3),
          duration: 7200000,
          published: String(2000 + (i % 21)) + '-08-04',
          number: String((i % 20) + 1),
          added,
          file: {
            provider: 'demo',
            key: String(i),
            version: '1',
            size: 43200000,
            mime: 'audio/mpeg',
            name: 'Arquivo ' + i + '.mp3',
          },
        })
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    }
    db.close()
  })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const start = Date.now()
  await page.reload()
  await page.locator('.homePage .tile').first().waitFor({ timeout: 30000 })
  const home = Date.now() - start
  const searchStart = Date.now()
  await page.keyboard.press('Control+k')
  const input = page.getByLabel('Pesquisar na biblioteca')
  await expect(input).toBeFocused({ timeout: 10000 })
  const openSearch = Date.now() - searchStart
  const queryStart = Date.now()
  await input.fill('AGULHA acacias')
  const row = page.locator('main .episodeRow')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Agulha entre acácias')
  const search = Date.now() - queryStart
  await input.fill('vozes do bairro')
  await expect(row).toHaveCount(60)
  await expect(page.locator('main .sr-only[role=status]')).toContainText('19.999')
  await page.locator('main .loadMore').last().click()
  await expect(row).toHaveCount(120)
  const queueStart = Date.now()
  await page.getByRole('button', { name: 'Fila de reprodução', exact: true }).click()
  const queued = page.locator('.queueSheet .qItem')
  await expect(queued).toHaveCount(60)
  const openQueue = Date.now() - queueStart
  await expect(queued.last()).toContainText('As vozes do bairro 59')
  await queued.last().getByRole('button', { name: 'Mover para baixo' }).click()
  await expect(queued.last()).toContainText('As vozes do bairro 60')
  await page.locator('.queueSheet .loadMore').click()
  await expect(queued).toHaveCount(120)
  await expect(queued.nth(60)).toContainText('As vozes do bairro 59')
  await cdp.send('HeapProfiler.collectGarbage')
  const { metrics } = await cdp.send('Performance.getMetrics')
  const metric = (name: string) => Math.round(metrics.find((m) => m.name === name)!.value)
  const result = {
    home,
    openSearch,
    openQueue,
    search,
    heap: metric('JSHeapUsedSize'),
    nodes: metric('Nodes'),
    errors,
  }
  console.log('Acervo ampliado', result)
  await mkdir('artifacts', { recursive: true })
  await writeFile('artifacts/scale.json', JSON.stringify(result, null, 2))
  expect(result.heap).toBeLessThan(192 * 1024 * 1024)
  expect(errors).toEqual([])
})
