import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { LocalLibrary } from './simulator'
import type { Episode } from '../../src/core/model'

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
