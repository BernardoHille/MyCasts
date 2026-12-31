import { it, expect, describe, vi } from 'vitest'
import {
  publicAddress,
  remoteAddress,
  resolvePublic,
  fetchPublic,
  validateAudio,
} from '@/server/public-source'
import { parseFeed, rssDuration } from '@/server/rss'
import { feedEpisode, feedKey, fingerprint, recentEntries, revisitable, unseen } from '@/core/feed'
const url = 'https://feeds.example.org/programa.xml'
const item =
  '<item><title>Uma &amp; outra</title><description><![CDATA[<p>Exemplo</p>]]></description><guid isPermaLink="false">001</guid><itunes:duration>1:02:03</itunes:duration><itunes:episode>042</itunes:episode><pubDate>Sun, 18 Feb 2024 23:05:00 -0300</pubDate><enclosure url="https://audio.example.org/ep.mp3?a=1&amp;b=2" type="audio/mpeg" length="8000"/></item>'
const feed = (items: string) =>
  '<?xml version="1.0"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Viagens</title><itunes:author>Maria</itunes:author>' +
  items +
  '</channel></rss>'
describe('RSS público, metadados e deduplicação', () => {
  it('normaliza GUID, duração, HTML, data original e evita reimportação', () => {
    const result = parseFeed(feed(item + item + '<item><title>Sem áudio</title></item>'), url)
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({
      title: 'Uma & outra',
      guid: '001',
      duration: 3723000,
      description: 'Exemplo',
      number: '042',
      enclosure: 'https://audio.example.org/ep.mp3?a=1&b=2',
      published: '2024-02-18',
    })
    expect(result.ignored).toBe(2)
    expect(
      unseen(
        result.entries,
        [{ feedId: 's', guid: '001', file: { key: 'remoto', provider: 'drive' } }],
        's',
      ),
    ).toHaveLength(0)
    expect(rssDuration('03:78')).toBe(0)
  })
  it('bloqueia XML inválido, DTD e respostas grandes', () => {
    for (const xml of ['<rss><channel>', '<!DOCTYPE rss>' + feed(item), 'x'.repeat(2 * 1024 * 1024 + 1)])
      expect(() => parseFeed(xml, url)).toThrow()
    expect(
      parseFeed(feed(item.replace('https://audio.example.org', 'http://invalido')), url).entries,
    ).toHaveLength(0)
  })
})
describe('restrições preventivas nas fontes de rede', () => {
  it('rejeita destino local, porta alternativa, credenciais ou DNS misto', async () => {
    for (const s of [
      'http://feeds.example.org/',
      'https://usuario@feeds.example.org/',
      'https://feeds.example.org:8000/',
      'https://localhost',
      'https://127.0.0.1/',
      'https://[::1]/',
    ])
      expect(() => remoteAddress(s)).toThrow()
    for (const s of [
      '0.0.0.0',
      '192.168.20.5',
      '::1',
      '::ffff:127.0.0.1',
      '169.254.169.254',
      '100.64.0.1',
      'fe80::1',
      'fc00::3',
      '10.0.0.5',
      '192.0.2.23',
    ])
      expect(publicAddress(s)).toBe(false)
    await expect(
      resolvePublic('feeds.example.org', async () => [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]),
    ).rejects.toMatchObject({ status: 422 })
  })
  it('valida cada salto, limita redirecionamentos e tamanho por bloco', async () => {
    const part = { status: 302, location: 'https://localhost/', bytes: Buffer.alloc(0), type: '' }
    const call = vi.fn().mockResolvedValue(part)
    await expect(fetchPublic(url, undefined, undefined, call)).rejects.toMatchObject({ status: 422 })
    expect(call).toHaveBeenCalledTimes(1)
    const loop = vi.fn().mockResolvedValue({ ...part, location: '/feed' })
    await expect(fetchPublic(url, undefined, undefined, loop)).rejects.toMatchObject({ status: 422 })
    expect(loop).toHaveBeenCalledTimes(4)
    await expect(fetchPublic(url, { start: 0, end: 600000 }, undefined, call)).rejects.toMatchObject({
      status: 416,
    })
  })
  it('exige o intervalo solicitado e não atende outros tipos de documento', () => {
    const p = { status: 206, bytes: Buffer.from([1]), type: 'audio/mpeg', range: 'bytes 0-0/1000' }
    expect(validateAudio(p, 0, 0)).toBe(1000)
    expect(() => validateAudio({ ...p, type: 'text/html' }, 0, 0)).toThrow()
    expect(() => validateAudio({ ...p, status: 200 }, 0, 0)).toThrow()
    expect(() => validateAudio(p, 5, 5)).toThrow()
  })
})
it('mantém a identidade entre aparelhos, mesmo após preservar o áudio no Drive', () => {
  const entry = parseFeed(feed(item), url).entries[0]
  const source = {
    id: feedKey('feed', url),
    podcastId: feedKey('show', url),
    url,
    refreshed: 1000,
    automatic: true,
  }
  const a = feedEpisode(entry, source, { size: 101, mime: 'audio/mpeg', version: '1' }, 1)
  const b = feedEpisode(
    { ...entry, title: 'Mudou' },
    source,
    { size: 201, mime: 'audio/mpeg', version: '2' },
    2,
  )
  const updated = { ...entry, enclosure: 'https://audio.example.org/novo.mp3' }
  expect(revisitable([updated], [a], source.id)).toEqual([{ entry: updated, current: a }])
  expect(revisitable([updated], [a], 'outro')).toEqual([])
  expect(revisitable([updated], [{ ...a, file: { ...a.file, provider: 'drive' } }], source.id)).toEqual(
    [],
  )
  expect(
    revisitable(
      [updated],
      [a, { ...b, id: 'outro', file: { ...b.file, key: updated.enclosure }, guid: 'outro' }],
      source.id,
    ),
  ).toEqual([])
  expect(a.id).toBe(b.id)
  expect(a.file.name).toMatch(/\.mp3$/)
  expect(unseen([entry], [{ ...a, file: { provider: 'drive', key: 'preservado' } }], 'outro')).toEqual(
    [],
  )
  expect(recentEntries([entry], source)).toEqual([])
  expect(recentEntries([entry], { ...source, seen: [fingerprint(entry)] })).toEqual([])
  const next = [...Array(32)].map((_, i) => ({ ...entry, guid: String(i) }))
  expect(recentEntries(next, { ...source, seen: [] })).toHaveLength(20)
  expect(recentEntries(next, { ...source, seen: [], automatic: false })).toEqual([])
})
