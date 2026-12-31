import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { formats, audioMime } from './metadata'
import { safeName } from './format'
import type { Episode, Feed } from './model'
export type FeedEpisode = {
  title: string
  description: string
  guid: string
  enclosure: string
  mime: string
  length?: number
  number?: string
  season?: string
  published?: string
  duration: number
}
export type FeedPreview = {
  name: string
  coverUrl?: string
  author: string
  description: string
  category: string
  entries: FeedEpisode[]
  ignored: number
  url: string
}
export type Probe = { size: number; mime: string; version: string }
export const feedIdentity = (e: FeedEpisode) => e.guid || e.enclosure
const digest = (s: string) => bytesToHex(sha256(new TextEncoder().encode(s)))
// Stable IDs prevent two devices from inserting the same feed or GUID in parallel.
export function feedKey(namespace: string, key: string) {
  const h = digest(JSON.stringify([namespace, key]))
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '8' + h.slice(13, 16),
    '8' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-')
}
export function unseen(
  entries: FeedEpisode[],
  known: {
    feedId?: string
    guid?: string
    enclosure?: string
    file: { provider: string; key: string }
  }[],
  feedId?: string,
) {
  const stored = new Set(known.filter((e) => e.feedId === feedId).map((e) => e.guid))
  const urls = new Set(
    known.map((e) => e.enclosure || (e.file.provider === 'rss' ? e.file.key : undefined)),
  )
  return entries.filter((e) => !stored.has(feedIdentity(e)) && !urls.has(e.enclosure))
}
// A changed URL is offered explicitly. A copy preserved in Drive always wins.
export function revisitable(entries: FeedEpisode[], known: Episode[], feedId?: string) {
  if (!feedId) return []
  const byGuid = new Map(
    known
      .filter((e) => e.feedId === feedId && e.file.provider === 'rss' && e.guid)
      .map((e) => [e.guid, e]),
  )
  const used = new Map(known.filter((e) => e.file.provider === 'rss').map((e) => [e.file.key, e.id]))
  return entries.flatMap((entry) => {
    const current = byGuid.get(feedIdentity(entry))
    if (!current || (used.has(entry.enclosure) && used.get(entry.enclosure) !== current.id)) return []
    return [{ entry, current }]
  })
}
export const fingerprint = (e: FeedEpisode) => digest(feedIdentity(e)).slice(0, 24)
export function recentEntries(entries: FeedEpisode[], feed: Feed) {
  const previous = new Set(feed.seen)
  return feed.automatic && feed.seen
    ? entries.filter((e) => !previous.has(fingerprint(e))).slice(0, 20)
    : []
}
export function feedEpisode(entry: FeedEpisode, feed: Feed, probe: Probe, now = Date.now()): Episode {
  const { title, description, number, season, duration, published, enclosure } = entry
  const path = new URL(enclosure).pathname
  const mime = probe.mime.startsWith('audio/') ? probe.mime : entry.mime
  const ext = audioMime(path)
    ? path.split('.').at(-1)!.toLowerCase()
    : Object.keys(formats).find((x) => formats[x] === mime) || (mime === 'audio/mp3' ? 'mp3' : 'audio')
  const guid = feedIdentity(entry)
  return {
    id: feedKey(feed.id, guid),
    podcastId: feed.podcastId,
    feedId: feed.id,
    guid,
    enclosure,
    title,
    description,
    number,
    season,
    duration,
    published,
    added: now,
    file: {
      provider: 'rss',
      key: enclosure,
      version: probe.version,
      name: safeName((number ? number + ' - ' : '') + title) + '.' + ext,
      mime,
      size: probe.size,
    },
  }
}
