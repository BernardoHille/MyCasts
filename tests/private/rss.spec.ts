import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { LocalLibrary, show, episode } from './simulator'
import { defaultQueue, type Episode } from '../../src/core/model'
import { readRange } from '../../src/media/range'

test('RSS de teste · confere links sem perder edições ou duplicar GUIDs e preserva a biblioteca ao remover o feed', async ({
  context,
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  const library = new LocalLibrary()
  await library.start(false)
  await library.wire(context)
  const url = 'https://rss.example.org/cartas.xml'
  const origin = 'https://media.example.org/'
  const makeEntry = (id: number) => ({
    guid: 'cartas-' + id,
    title: 'Carta de ' + (id === 1 ? 'Salvador' : 'Florianópolis'),
    enclosure: origin + id + '.mp3',
    number: String(id),
    duration: 1800000,
    description: 'Uma mensagem de casa.',
    published: '2015-05-01',
    mime: 'audio/mpeg',
    length: 10800000,
  })
  const preview = {
    name: 'Cartas do litoral',
    description: 'Histórias de brasileiros junto ao mar.',
    author: 'Rádio de exemplo',
    category: 'Cultura',
    ignored: 1,
    url,
    coverUrl: origin + 'capa.jpg',
    entries: [makeEntry(1), makeEntry(2)],
  }
  const probes: string[] = []
  await page.route('**/api/rss/preview', (route) => route.fulfill({ json: preview }))
  await page.route('**/api/rss/art', (route) =>
    route.fulfill({ contentType: 'image/webp', body: readFileSync('public/demo/cartas-400.webp') }),
  )
  await page.route('**/api/rss/probe', (route) => {
    const address = route.request().postDataJSON().url
    probes.push(address)
    return route.fulfill({
      json: { size: 10800000, mime: 'audio/mpeg', version: address.endsWith('novo.mp3') ? 'v2' : 'v1' },
    })
  })
  const entries = async () =>
    (await library.exchange([], 0)).rows
      .filter((row) => row.kind === 'episodes' && row.data)
      .map((row) => row.data as Episode)
  const main = page.locator('main')
  const btn = (name: string) => main.getByRole('button', { name, exact: true })
  try {
    await page.goto('/#rss')
    await page.getByLabel('Endereço público do feed').fill(url)
    await btn('Ver prévia').click()
    await expect(main.getByText('Cartas do litoral', { exact: true })).toBeVisible()
    await expect(main.locator('.feedPick')).toHaveCount(2)
    await main.getByRole('checkbox', { name: /Carta de Salvador/ }).check()
    await main.getByRole('switch', { name: 'Importar novos episódios' }).click()
    await btn('Importar 1 episódio').click()
    await expect(main.locator('.savedFeed')).toContainText('Automático')
    await expect.poll(async () => (await entries()).length).toBe(1)
    const first = (await entries())[0]
    expect(first.file.key).toBe(origin + '1.mp3')
    preview.entries[0].title = 'Novo nome do editor'
    preview.entries[0].enclosure = origin + 'novo.mp3'
    await btn('Atualizar feed').click()
    await expect(main.locator('.feedPick')).toHaveCount(1)
    await expect(main.getByText('1 endereço de áudio mudou no feed.')).toBeVisible()
    await btn('Selecionar todos').click()
    await main.getByRole('switch', { name: 'Conferir e atualizar os áudios' }).click()
    await btn('Importar 1 episódio').click()
    await expect.poll(async () => (await entries()).length).toBe(2)
    const original = (await entries()).find((ep) => ep.id === first.id)
    expect(original).toMatchObject({
      title: 'Carta de Salvador',
      file: { version: 'v2', key: origin + 'novo.mp3' },
    })
    await btn('Atualizar feed').click()
    await expect(main.getByText('Todos os episódios disponíveis já estão na biblioteca.')).toBeVisible()
    await btn('Salvar alterações').click()
    expect(probes).toEqual([origin + '1.mp3', origin + '2.mp3', origin + 'novo.mp3'])
    await btn('Remover feed').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remover feed', exact: true }).click()
    await expect(main.getByText('Nenhum feed adicionado')).toBeVisible()
    await expect.poll(async () => (await entries()).filter((e) => e.feedId).length).toBe(0)
    expect(await entries()).toHaveLength(2)
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
  } finally {
    await page.close()
    await library.db.close()
  }
})
test('RSS · reprodução por intervalos no modo de distribuição definido no build', async ({
  page,
  context,
  request,
}) => {
  const library = new LocalLibrary()
  const sample = readFileSync('fixtures/audio/serra.mp3')
  const key = 'https://audio.example.org/montanha.mp3'
  const resolved = 'https://cdn.example.org/serra.mp3'
  const audio: Episode = {
    ...episode,
    duration: 24048,
    enclosure: key,
    file: {
      provider: 'rss',
      key,
      version: 'v1',
      size: sample.length,
      mime: 'audio/mpeg',
      name: 'serra.mp3',
    },
  }
  const q = { ...defaultQueue, current: audio.id }
  const csp = (await request.get('/sw.js')).headers()['content-security-policy']
  const direct = csp.includes("connect-src 'self' https:") && !csp.includes('https://www.googleapis.com')
  await library.start(false)
  await library.exchange(
    [
      { kind: 'podcasts', id: show.id, data: show, revision: 0, changed: 1 },
      { kind: 'episodes', id: audio.id, data: audio, revision: 0, changed: 2 },
      { kind: 'queue', id: q.id, data: q, revision: 0, changed: 3 },
    ],
    0,
  )
  await library.wire(context)
  const probes: string[] = []
  const calls: string[] = []
  const leaks: string[] = []
  await context.route('**/api/rss/probe', (route) => {
    probes.push(route.request().postDataJSON().url)
    return route.fulfill({ json: { size: sample.length, mime: 'audio/mpeg', version: 'v1', resolved } })
  })
  await context.route(
    (url) => url.href === resolved || url.pathname === '/api/rss/audio',
    async (route) => {
      const r = route.request()
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Expose-Headers': 'Content-Range,Content-Length',
      }
      if (r.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
      const h = await r.allHeaders()
      if (r.url() === resolved) {
        for (const name of ['referer', 'authorization', 'cookie']) if (h[name]) leaks.push(name)
        calls.push(r.method() + ' direto')
      } else {
        const payload = r.postDataJSON()
        calls.push(r.method() + ' local')
        if (payload.url !== key || payload.version !== 'v1' || h['x-mycasts'] !== '1')
          return route.fulfill({ status: 403 })
      }
      const range = readRange(h.range || null, sample.length)
      if (!range) return route.fulfill({ status: 416 })
      return route.fulfill({
        status: 206,
        headers: {
          ...headers,
          'Content-Range': 'bytes ' + range.start + '-' + range.end + '/' + sample.length,
          'Content-Type': 'audio/mpeg',
        },
        body: sample.subarray(range.start, range.end + 1),
      })
    },
  )
  try {
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await page.getByRole('button', { name: 'Reproduzir', exact: true }).click({ timeout: 10000 })
    const pos = () =>
      page.locator('footer input[aria-label="Posição de reprodução"]').inputValue().then(Number)
    await expect.poll(pos, { timeout: 10000 }).toBeGreaterThan(500)
    await page.getByRole('button', { name: 'Pausar', exact: true }).click()
    expect(leaks).toEqual([])
    expect(calls).toEqual([direct ? 'GET direto' : 'POST local'])
    expect(probes).toEqual(direct ? [key] : [])
    expect(library.refresh).toBe(0)
    expect(library.errors).toEqual([])
    console.log('RSS com fonte controlada', { calls, probes: probes.length, leaks })
  } finally {
    await page.close()
    await library.db.close()
  }
})
