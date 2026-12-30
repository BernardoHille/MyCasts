import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { audioMime, isoDate } from '@/core/metadata'
import type { FeedPreview, FeedEpisode } from '@/core/feed'
import { HTTPError } from './auth'
import { remoteAddress } from './public-source'
const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  processEntities: false,
  maxNestedTags: 48,
})
type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])
const plain = (v: unknown) => {
  const first = Array.isArray(v) ? v[0] : v
  const raw = typeof first === 'string' ? first : obj(first)['#text']
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/&(#(?:[0-9]{1,7}|x[\da-f]{1,6})|amp|lt|gt|quot|apos|nbsp);/gi, (_, name: string) => {
      if (name.startsWith('#')) {
        const code =
          name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
        return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
      }
      return (
        ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[
          name.toLowerCase()
        ] || ''
      )
    })
    .trim()
}
const text = (v: unknown, max = 500) =>
  plain(v)
    .slice(0, max * 4)
    .replace(/<[^<>]{0,2000}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
export function rssDuration(raw: string) {
  if (!/^\d{1,7}(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(raw)) return 0
  return Math.round(raw.split(':').reduce((s, x) => s * 60 + Number(x), 0) * 1000)
}
function publication(raw: string) {
  if (!raw || !/(\d{4})/.test(raw)) return
  const d = Date.parse(raw)
  if (!Number.isFinite(d)) return
  // Keep the editorial date when the publisher supplies a local calendar day.
  const iso = raw.match(/^(\d{4}-\d\d-\d\d)/)
  if (iso) return isoDate(iso[1])
  const local = raw.replace(/\s(?:[+\-]\d{4}|[A-Z]{2,5})$/i, ' GMT')
  const timestamp = Date.parse(local)
  return new Date(Number.isFinite(timestamp) ? timestamp : d).toISOString().slice(0, 10)
}
function external(raw: string) {
  try {
    return remoteAddress(raw).href
  } catch {
    return ''
  }
}
export function parseFeed(input: string, url: string): FeedPreview {
  if (input.length > 2 * 1024 ** 2) throw new HTTPError(413)
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(input) || XMLValidator.validate(input) !== true)
    throw new HTTPError(422)
  let channel: Obj
  try {
    channel = obj(obj(obj(xml.parse(input)).rss).channel)
  } catch {
    throw new HTTPError(422)
  }
  const name = text(channel.title, 300)
  if (!name) throw new HTTPError(422)
  const ids = new Set<string>(),
    audio = new Set<string>()
  const entries: FeedEpisode[] = []
  let ignored = 0
  for (const raw of list(channel.item)) {
    const item = obj(raw)
    const enc = list(item.enclosure)
      .map(obj)
      .find(
        (e) =>
          /^audio\/|^application\/(octet-stream|ogg)$/.test(plain(e['@type'])) ||
          !!audioMime(plain(e['@url']).split('?')[0]),
      )
    const enclosure = external(plain(enc?.['@url']))
    const guid = plain(item.guid).slice(0, 4096) || enclosure
    const size = Number(plain(enc?.['@length']))
    if (!enclosure || ids.has(guid) || audio.has(enclosure) || entries.length >= 1500) {
      ignored++
      continue
    }
    const mime = plain(enc?.['@type'])
    ids.add(guid)
    audio.add(enclosure)
    entries.push({
      guid,
      enclosure,
      title: text(item.title || item['itunes:title'], 600) || 'Episódio sem título',
      description: text(item['content:encoded'] || item.description || item['itunes:summary'], 2800),
      duration: rssDuration(plain(item['itunes:duration'])),
      number: text(item['itunes:episode'], 30) || undefined,
      season: text(item['itunes:season'], 50) || undefined,
      published: publication(plain(item.pubDate || item['dc:date'])),
      mime: /^audio\/[\w.+-]+$/.test(mime)
        ? mime
        : audioMime(new URL(enclosure).pathname) || 'application/octet-stream',
      length: Number.isSafeInteger(size) && size > 0 ? size : undefined,
    })
  }
  const cat = obj(list(channel['itunes:category'])[0])
  const preview: FeedPreview = {
    name,
    url,
    author: text(
      channel['itunes:author'] || obj(channel['itunes:owner'])['itunes:name'] || channel['dc:creator'],
      400,
    ),
    description: text(channel.description || channel['itunes:summary'], 15000),
    category: text(cat['@text'] || channel.category, 100),
    coverUrl:
      external(plain(obj(channel['itunes:image'])['@href'] || obj(channel.image).url)) || undefined,
    entries,
    ignored,
  }
  if (Buffer.byteLength(JSON.stringify(preview)) > 3500000) throw new HTTPError(413)
  return preview
}
