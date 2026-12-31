import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { LocalLibrary } from './simulator'
import { partSize } from '../../src/drive/upload'

test('envio retomável em navegador, falha após 4 MiB, consulta de posição e verificação do original', async ({
  context,
  page,
}) => {
  const library = new LocalLibrary()
  await library.start(false)
  await library.wire(context)
  const bytes = Buffer.concat(Array(33).fill(readFileSync('fixtures/audio/serra.mp3')))
  const sha = createHash('sha256').update(bytes).digest('hex')
  const original = 'Caminhos 021 - Canaviais.mp3'
  const folder = 'application/vnd.google-apps.folder'
  const ids: string[] = [],
    ranges: string[] = [],
    uploaded: Buffer[] = [],
    errors: string[] = []
  const directories = new Map<
    string,
    { id: string; name: string; mimeType: string; parents: string[] }
  >()
  page.on('pageerror', (e) => errors.push(e.name))
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      method = req.method()
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
      'Access-Control-Allow-Headers':
        'Authorization,Content-Type,Content-Range,X-Upload-Content-Type,X-Upload-Content-Length',
      'Access-Control-Expose-Headers': 'Location,Range',
    }
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (!req.headers().authorization || ['DELETE', 'PATCH'].includes(method)) {
      errors.push(method)
      return route.fulfill({ status: 403, headers })
    }
    if (u.pathname === '/drive/v3/files/generateIds') {
      ids.push('novo_mp3')
      return route.fulfill({ json: { ids }, headers })
    }
    if (u.pathname === '/drive/v3/files') {
      if (method === 'GET') {
        const query = u.searchParams.get('q') || ''
        return route.fulfill({
          json: { files: [...directories.values()].filter((d) => query.includes("'" + d.name + "'")) },
          headers,
        })
      }
      const file = req.postDataJSON()
      expect(file.mimeType).toBe(folder)
      const dir = { ...file, id: 'dir' + directories.size }
      directories.set(file.name, dir)
      return route.fulfill({ headers, json: dir })
    }
    if (u.pathname === '/upload/drive/v3/files' && method === 'POST') {
      expect(req.postDataJSON()).toMatchObject({ id: 'novo_mp3', parents: ['dir3'], name: original })
      return route.fulfill({
        status: 200,
        headers: {
          ...headers,
          Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=local-test',
        },
      })
    }
    if (u.pathname === '/upload/drive/v3/files' && method === 'PUT') {
      const range = req.headers()['content-range']
      ranges.push(range)
      const ack = () =>
        route.fulfill({ status: 308, headers: { ...headers, Range: 'bytes=0-' + (partSize - 1) } })
      if (range.startsWith('bytes */')) return ack()
      if (ranges.length === 2) return route.fulfill({ status: 403, headers })
      uploaded.push(req.postDataBuffer()!)
      if (ranges.length === 1) return ack()
      return route.fulfill({
        headers,
        status: 201,
        json: {
          id: 'novo_mp3',
          mimeType: 'audio/mpeg',
          name: original,
          size: String(bytes.length),
          sha256Checksum: sha,
          headRevisionId: 'audio_v1',
          parents: ['dir3'],
        },
      })
    }
    errors.push(u.pathname)
    return route.abort()
  })
  try {
    const btn = (name: string) => page.getByRole('button', { name, exact: true })
    const start = async () => {
      await btn('Importar seleção').first().click()
      await btn('Confirmar importação').click()
    }
    await page.goto('/#import')
    await page
      .getByLabel('Escolher arquivos', { exact: true })
      .setInputFiles({ name: original, mimeType: 'audio/mpeg', buffer: bytes })
    await expect(page.locator('main').getByText('Canaviais', { exact: true })).toBeVisible({
      timeout: 15000,
    })
    await start()
    await expect(page.locator('main').getByRole('alert')).toContainText('recusou o acesso', {
      timeout: 15000,
    })
    expect(ranges).toHaveLength(2)
    expect((await library.exchange([], 0)).rows).toHaveLength(0)
    await start()
    await expect(page.locator('main').getByText('Importação concluída')).toBeVisible({ timeout: 15000 })
    expect(ids).toHaveLength(1)
    expect(ranges).toEqual([
      'bytes 0-' + (partSize - 1) + '/' + bytes.length,
      'bytes ' + partSize + '-' + (bytes.length - 1) + '/' + bytes.length,
      'bytes */' + bytes.length,
      'bytes ' + partSize + '-' + (bytes.length - 1) + '/' + bytes.length,
    ])
    expect(Buffer.concat(uploaded).equals(bytes)).toBe(true)
    expect([...directories.keys()]).toEqual(['MyCasts', 'Podcasts', 'Caminhos', 'Episodes'])
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const episode = async () =>
      (await library.exchange([], 0)).rows.find((v) => v.kind === 'episodes')?.data
    await expect
      .poll(episode)
      .toMatchObject({
        title: 'Canaviais',
        file: { key: 'novo_mp3', provider: 'drive', originalName: original, checksum: 'sha256:' + sha },
      })
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
    console.log('Recebidos após a retomada', bytes.length - partSize, 'de', bytes.length)
  } finally {
    await page.close()
    await library.db.close()
  }
})
