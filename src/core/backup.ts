import {
  singleton,
  validId,
  type Kind,
  type Library,
  type Entities,
  type Episode,
  emptyLibrary,
} from './model'
import { kinds, validEntity } from './schema'
import { UserError } from './format'
import type { Update } from '@/data/sync'

export type Snapshot = {
  format: 'MyCasts'
  version: 1
  mode: 'demo' | 'private'
  created: string
  lib: Library
}
export function snapshot(lib: Library, demo: boolean): Snapshot {
  return {
    format: 'MyCasts',
    version: 1,
    mode: demo ? 'demo' : 'private',
    created: new Date().toISOString(),
    lib,
  }
}
const invalid = () =>
  new UserError('Backup inválido ou de uma versão incompatível. Escolha o JSON completo do MyCasts.')
function object(o: unknown): o is Record<string, unknown> {
  return (
    !!o && typeof o === 'object' && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype
  )
}
export function parseBackup(input: string, demo: boolean): Snapshot {
  let json: unknown
  try {
    json = JSON.parse(input)
  } catch {
    throw invalid()
  }
  if (
    !object(json) ||
    json.format !== 'MyCasts' ||
    json.version !== 1 ||
    !object(json.lib) ||
    typeof json.created !== 'string' ||
    !Number.isFinite(Date.parse(json.created))
  )
    throw invalid()
  if (json.mode !== (demo ? 'demo' : 'private'))
    throw new UserError(
      'O backup precisa pertencer ao mesmo modo de uso. As bibliotecas de demonstração e privada ficam separadas.',
    )
  const lib = emptyLibrary()
  for (const kind of kinds) {
    const entries = json.lib[kind]
    if (!object(entries)) throw invalid()
    for (const [id, value] of Object.entries(entries)) {
      if (!validId(id) || !validEntity(kind, value, id, demo)) throw invalid()
      lib[kind][id] = value as never
    }
  }
  const unique = (items: string[]) => {
    if (new Set(items).size !== items.length) throw invalid()
  }
  const sources = Object.values(lib.feeds),
    episodes = Object.values(lib.episodes)
  unique(sources.map((f) => f.url))
  unique(episodes.map((e) => e.file.provider + '|' + e.file.key))
  unique(episodes.filter((e) => e.feedId && e.guid).map((e) => e.feedId + '|' + e.guid))
  if (
    sources.some((f) => !lib.podcasts[f.podcastId]) ||
    episodes.some((e) => !lib.podcasts[e.podcastId] || (e.feedId && !lib.feeds[e.feedId]))
  )
    throw invalid()
  return { format: 'MyCasts', version: 1, mode: demo ? 'demo' : 'private', created: json.created, lib }
}
export const restoreOptions = { metadata: false, progress: true, history: true, preferences: false }
export type RestoreOptions = typeof restoreOptions
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
// The plan deliberately contains neither deletions nor updates to file identity, account or device storage.
export function planRestore(
  current: Library,
  snapshot: Snapshot,
  options: RestoreOptions = restoreOptions,
  localKeys = new Set<string>(),
) {
  const backup = snapshot.lib
  const changes: Update[] = []
  let modified = 0,
    added = 0,
    skipped = 0,
    missing = 0
  const conflicts = new Set<string>()
  function merge<K extends Kind>(kind: K, item: Entities[K], replace = false) {
    const old = current[kind][item.id]
    if (old && (!replace || same(old, item))) {
      skipped++
      return
    }
    changes.push({ kind, data: item } as Update)
    if (old) modified++
    else added++
  }
  for (const p of Object.values(backup.podcasts)) merge('podcasts', p, options.metadata)
  const urls = new Map(Object.values(current.feeds).map((f) => [f.url, f.id]))
  const feedIds = new Map<string, string>()
  for (const f of Object.values(backup.feeds)) {
    const known = urls.get(f.url)
    if (known) {
      feedIds.set(f.id, known)
      skipped++
      continue
    }
    if (current.feeds[f.id]) {
      skipped++
      continue
    }
    feedIds.set(f.id, f.id)
    // Restoring data never grants permission to fetch another URL automatically.
    merge('feeds', { ...f, automatic: false })
  }
  const source = (e: Episode) => e.file.provider + '|' + e.file.key
  const bySource = new Map(Object.values(current.episodes).map((e) => [source(e), e.id]))
  const byGuid = new Map(
    Object.values(current.episodes)
      .filter((e) => e.feedId && e.guid)
      .map((e) => [e.feedId + '|' + e.guid, e.id]),
  )
  const knownEpisodes = new Set(Object.keys(current.episodes))
  const mapped = new Map<string, string>()
  for (const episode of Object.values(backup.episodes)) {
    const feedId = episode.feedId ? feedIds.get(episode.feedId) : undefined
    const row = { ...episode, feedId }
    const old = current.episodes[row.id]
    if (old) {
      if (
        source(old) !== source(row) &&
        !(old.feedId && old.feedId === feedId && row.guid && row.guid === old.guid)
      ) {
        conflicts.add(row.id)
        skipped++
        continue
      }
      merge(
        'episodes',
        { ...row, file: old.file, feedId: old.feedId, enclosure: old.enclosure, guid: old.guid },
        options.metadata,
      )
      continue
    }
    const other =
      bySource.get(source(row)) ?? (feedId && row.guid ? byGuid.get(feedId + '|' + row.guid) : undefined)
    if (other) {
      mapped.set(row.id, other)
      skipped++
      continue
    }
    if (row.file.provider === 'local' && !localKeys.has(row.file.key)) {
      missing++
      continue
    }
    knownEpisodes.add(row.id)
    bySource.set(source(row), row.id)
    if (row.feedId && row.guid) byGuid.set(row.feedId + '|' + row.guid, row.id)
    merge('episodes', row)
  }
  const episodeId = (id: string) =>
    conflicts.has(id) ? undefined : (mapped.get(id) ?? (knownEpisodes.has(id) ? id : undefined))
  const mapList = (ids: string[]) => [...new Set(ids.map(episodeId).filter((i): i is string => !!i))]
  const seenProgress = new Set<string>()
  if (options.progress)
    for (const progress of Object.values(backup.progress)) {
      const id = episodeId(progress.id)
      if (!id) {
        missing++
        continue
      }
      if (seenProgress.has(id)) {
        skipped++
        continue
      }
      seenProgress.add(id)
      const old = current.progress[id]
      merge('progress', { ...progress, id }, !!old && progress.at > old.at)
    }
  if (options.history)
    for (const session of Object.values(backup.sessions)) {
      const id = episodeId(session.episodeId)
      if (!id) {
        missing++
        continue
      }
      merge('sessions', { ...session, episodeId: id })
    }
  for (const b of Object.values(backup.bookmarks)) {
    const id = episodeId(b.episodeId)
    if (!id) {
      missing++
      continue
    }
    merge('bookmarks', { ...b, episodeId: id }, options.metadata)
  }
  for (const p of Object.values(backup.playlists))
    merge('playlists', { ...p, items: mapList(p.items) }, options.metadata)
  const q = backup.queue[singleton]
  if (q && !current.queue[singleton]) {
    const now = q.current ? episodeId(q.current) : undefined
    merge('queue', {
      ...q,
      items: mapList(q.items).filter((id) => id !== now),
      current: now,
      past: q.past.map(episodeId).filter((v): v is string => !!v),
    })
  }
  const pref = backup.settings[singleton]
  if (options.preferences && pref) merge('settings', pref, true)
  return { added, modified, skipped, missing, conflicts: conflicts.size, changes }
}
