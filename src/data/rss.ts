import { create } from 'zustand'
import {
  feedEpisode,
  feedKey,
  fingerprint,
  recentEntries,
  revisitable,
  unseen,
  type FeedEpisode,
  type FeedPreview,
  type Probe,
} from '@/core/feed'
import { count, errorMessage, UserError } from '@/core/format'
import { DEMO, fileKey, type Episode, type Feed, type Podcast } from '@/core/model'
import { resizeArtwork } from '@/core/artwork'
import { apiForAccount } from '@/import/jobs'
import { toAudio } from '@/drive/files'
import { uploadFile, type Resume } from '@/drive/upload'
import { mediaURL } from '@/media/bridge'
import { TransportError } from '@/media/cloud'
import { data, devicePrefs, localDB, mutate, notify, put } from './store'
import { post } from './api'
import type { Update } from './sync'

type FeedState = { busy: string; error: string; result: string; done: number; total: number }
const initial: FeedState = { busy: '', error: '', result: '', done: 0, total: 0 }
export const useFeedJob = create<FeedState>(() => initial)
const status = useFeedJob.setState
let running: AbortController | undefined
export function stopFeeds() {
  running?.abort()
}
async function run(task: (signal: AbortSignal) => Promise<string>) {
  if (running || DEMO || !data().account) return
  running = new AbortController()
  const { signal } = running
  status({ ...initial, busy: 'Lendo o feed…' })
  try {
    const result = await task(signal)
    if (!signal.aborted) {
      status({ result })
      if (result) notify(result)
    }
    return true
  } catch (e) {
    const message = errorMessage(
      e,
      'Não foi possível consultar o feed. Verifique sua conexão e tente novamente.',
    )
    status({ error: message })
    if (data().account) notify(message)
    return false
  } finally {
    running = undefined
    status({ busy: '' })
  }
}
export async function inspectFeed(url: string, signal?: AbortSignal) {
  if (DEMO || !data().account) throw new UserError('Entre no modo privado para consultar um feed.')
  const preview = await post<FeedPreview>('rss/preview', { url: url.trim() }, signal)
  let cover: string | undefined
  if (preview.coverUrl)
    try {
      const r = await fetch('/api/rss/art', {
        method: 'POST',
        cache: 'no-store',
        signal,
        headers: { 'Content-Type': 'application/json', 'X-MyCasts': '1' },
        body: JSON.stringify({ url: preview.coverUrl }),
      })
      if (r.ok) cover = await resizeArtwork(await r.blob(), 520)
    } catch {}
  signal?.throwIfAborted()
  return { ...preview, cover }
}
const resumes = new Map<string, Resume>()
async function copyToDrive(ep: Episode, signal: AbortSignal, index: number, total: number) {
  const stateKey = fileKey(ep.file)
  const api = apiForAccount()
  const show = data().lib.podcasts[ep.podcastId]
  if (!show || ep.file.provider !== 'rss') throw new UserError('Episódio indisponível para cópia.')
  status({
    busy: 'Preservando ' + index + ' de ' + total + ' · ' + ep.title,
    done: 0,
    total: ep.file.size,
  })
  const { root, target } = await api.uploadFolder(data().device.folder, show.name, signal)
  if (!data().device.folder) await devicePrefs({ folder: { id: root.id, name: root.name } })
  const url = await mediaURL(localDB(), ep)
  const state = resumes.get(stateKey) ?? {}
  resumes.set(stateKey, state)
  const uploaded = await uploadFile({
    api,
    parent: target.id,
    state,
    signal,
    progress: (done) => status({ done }),
    source: {
      name: ep.file.name,
      size: ep.file.size,
      type: ep.file.mime,
      async read(start, end, signal) {
        const res = await fetch(url, {
          signal,
          cache: 'no-store',
          headers: { Range: 'bytes=' + start + '-' + (end - 1), 'X-Download': '1' },
        })
        if (res.status !== 206) throw new TransportError(res.status)
        return res.blob()
      },
    },
  })
  const current = data().lib.episodes[ep.id]
  if (!current || fileKey(current.file) !== stateKey)
    throw new UserError('Cópia salva no Drive. O episódio mudou durante o envio. Sincronize a pasta.')
  await put('episodes', { ...current, file: toAudio(uploaded, ep.file, root.id) }, true)
  resumes.delete(stateKey)
}
export function preserveRSS(episodes: Episode[]) {
  return run(async (signal) => {
    for (let i = 0; i < episodes.length; i++)
      await copyToDrive(episodes[i], signal, i + 1, episodes.length)
    return count(episodes.length, 'cópia') + ' no Google Drive.'
  })
}
interface Selection {
  preview: FeedPreview & { cover?: string }
  feed?: Feed
  selected: FeedEpisode[]
  automatic: boolean
  preserve: boolean
  scheduled?: boolean
  recheck?: boolean
}
async function importFeed(
  { preview, feed, selected, automatic, preserve, scheduled, recheck }: Selection,
  signal: AbortSignal,
) {
  const lib = data().lib
  const existing = Object.values(lib.feeds).find((f) => f.url === preview.url)
  if (feed && existing && feed.id !== existing.id)
    throw new UserError('Esse endereço já tem um feed na biblioteca.')
  feed ??= existing
  const show = feed && lib.podcasts[feed.podcastId]
  const id = feed?.id ?? feedKey('feed', preview.url)
  const podcast: Podcast = show ?? {
    id: feed?.podcastId ?? feedKey('show', id),
    name: preview.name,
    author: preview.author,
    category: preview.category,
    description: preview.description,
    added: Date.now(),
    artwork: preview.cover,
  }
  const next: Feed = { id, podcastId: podcast.id, url: preview.url, automatic, refreshed: Date.now() }
  const known = Object.values(lib.episodes)
  const wanted = unseen(selected, known, id)
  const existingFiles = recheck ? revisitable(preview.entries, known, id) : []
  const replaced: { fresh: Episode; previous: Episode }[] = []
  const probes = [...wanted.map((entry) => ({ entry, current: undefined })), ...existingFiles]
  const added: Episode[] = [],
    failures = new Set<string>()
  let error = ''
  for (const [index, { entry: item, current }] of probes.entries()) {
    signal.throwIfAborted()
    status({
      busy: 'Conferindo os arquivos de ' + podcast.name,
      done: index,
      total: probes.length,
    })
    try {
      const result = await post<Probe>('rss/probe', { url: item.enclosure }, signal)
      const fresh = feedEpisode(item, next, result)
      if (!current) added.push(fresh)
      else if (fileKey(fresh.file) !== fileKey(current.file)) replaced.push({ fresh, previous: current })
    } catch (e) {
      signal.throwIfAborted()
      error = errorMessage(e, 'O servidor do áudio não respondeu.')
      failures.add(fingerprint(item))
    }
  }
  signal.throwIfAborted()
  if (!data().account) throw new UserError('Entre novamente.')
  const seen = new Set(feed?.seen)
  // An initial manual selection also acknowledges old unselected episodes. A partial automatic check leaves the rest for later.
  const finished = new Set([
    ...added.map((e) => e.guid),
    ...Object.values(data().lib.episodes)
      .filter((e) => e.feedId === id)
      .map((e) => e.guid),
  ])
  next.seen = preview.entries
    .filter((e) => !scheduled || seen.has(fingerprint(e)) || finished.has(e.guid))
    .map(fingerprint)
    .filter((k) => !failures.has(k))
  const updates: Update[] = []
  if (!data().lib.podcasts[podcast.id]) updates.push({ kind: 'podcasts', data: podcast })
  updates.push({ kind: 'feeds', data: next })
  const inserted = added.filter((ep) => !data().lib.episodes[ep.id])
  for (const data of inserted) updates.push({ kind: 'episodes', data })
  for (const { fresh, previous } of replaced) {
    const current = data().lib.episodes[previous.id]
    if (!current || current.feedId !== id || fileKey(current.file) !== fileKey(previous.file)) continue
    updates.push({
      kind: 'episodes',
      data: {
        ...current,
        enclosure: fresh.enclosure,
        file: { ...fresh.file, originalName: current.file.originalName || current.file.name },
      },
    })
  }
  await mutate(updates, true)
  if (failures.size)
    status({
      error:
        count(failures.size, 'arquivo') +
        ' sem confirmar. ' +
        error +
        ' Atualize o feed para tentar de novo.',
    })
  if (preserve)
    for (let i = 0; i < inserted.length; i++)
      await copyToDrive(inserted[i], signal, i + 1, inserted.length)
  return inserted.length
}
export function subscribeFeed(args: Selection) {
  return run(async (signal) => {
    const amount = await importFeed(args, signal)
    return amount ? count(amount, 'episódio') + ' na biblioteca.' : 'Feed atualizado.'
  })
}
export function refreshFeeds() {
  if (DEMO || !data().online || !data().lastSync || document.hidden || running) return
  const net = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } })
    .connection
  if (net?.saveData || (data().device.saveData && net?.type === 'cellular')) return
  const feeds = Object.values(data().lib.feeds).filter(
    (f) => f.automatic && Date.now() - f.refreshed > 6 * 3600000,
  )
  if (!feeds.length) return
  const runRefresh = () =>
    run(async (signal) => {
      let imported = 0,
        failed = 0
      for (const feed of feeds) {
        signal.throwIfAborted()
        if (!data().lib.feeds[feed.id]?.automatic) continue
        try {
          const preview = await post<FeedPreview>('rss/preview', { url: feed.url }, signal)
          const entries = unseen(preview.entries, Object.values(data().lib.episodes), feed.id)
          imported += await importFeed(
            {
              preview,
              feed,
              selected: recentEntries(entries, feed),
              preserve: false,
              automatic: true,
              scheduled: true,
            },
            signal,
          )
        } catch {
          signal.throwIfAborted()
          failed++
        }
      }
      if (failed) status({ error: 'Alguns feeds não responderam. Atualize-os manualmente.' })
      return imported ? count(imported, 'episódio novo', 'episódios novos') + ' na biblioteca.' : ''
    })
  if (navigator.locks)
    void navigator.locks.request('mc-rss', { ifAvailable: true }, (lock) =>
      lock ? runRefresh() : undefined,
    )
  else void runRefresh()
}
