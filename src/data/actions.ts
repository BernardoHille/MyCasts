import {
  type Episode,
  type Podcast,
  type Playlist,
  type Progress,
  type Library,
  uuid,
  DEMO,
} from '@/core/model'
import { uniqueItems } from '@/core/library'
import { safeName, dayKey } from '@/core/format'
import { data, mutate, put, queue, notify, setQueue, settings, warn } from './store'
import { enqueue } from './conflict'
import type { Update } from './sync'
import { player, playback } from '@/media/engine'
export function favorite(ep: Episode) {
  void put('episodes', { ...ep, favorite: !ep.favorite }, true).catch(warn)
}
export function like(show: Podcast) {
  void put('podcasts', { ...show, favorite: !show.favorite }, true).catch(warn)
}
export function completed(ids: string[], value: boolean) {
  const { lib } = data()
  if (ids.includes(playback().id ?? '')) player.pause()
  const updates = ids
    .filter((id) => lib.episodes[id])
    .map((id) => {
      const e = lib.episodes[id]
      const p: Progress = {
        id,
        completed: value,
        position: value ? e.duration : 0,
        duration: e.duration,
        session: uuid(),
        started: Date.now(),
        at: Date.now(),
        action: 'manual',
        sequence: 1,
        speed: settings().speed,
      }
      return { kind: 'progress' as const, data: p }
    })
  void mutate(updates, true).catch(warn)
}
export function addQueue(ids: string[], front = false) {
  void setQueue(enqueue(queue(), ids, front)).catch(warn)
  notify(front ? 'A seguir na fila.' : 'Adicionado à fila.')
}
export function addToList(list: Playlist, ids: string[]) {
  const next = uniqueItems([...list.items, ...ids])
  if (next.length === list.items.length) {
    notify('Os episódios já estão na playlist.')
    return
  }
  void put('playlists', { ...list, items: next }, true).catch(warn)
  notify('Adicionado a “' + list.name + '”.')
}
export async function removeEpisodes(ids: string[]) {
  const { lib } = data()
  const del = new Set(ids),
    keep = (v: string) => !del.has(v)
  if (del.has(playback().id || '')) player.pause()
  const items: Update[] = ids.map((id) => ({ kind: 'episodes', id, data: null }))
  const q = queue()
  items.push({
    kind: 'queue',
    data: {
      ...q,
      current: q.current && keep(q.current) ? q.current : undefined,
      items: q.items.filter(keep),
      past: q.past.filter(keep),
    },
  })
  for (const list of Object.values(lib.playlists))
    if (list.items.some((i) => del.has(i)))
      items.push({ kind: 'playlists', data: { ...list, items: list.items.filter(keep) } })
  await mutate(items, true)
  notify('Removido da biblioteca. O original permanece intacto.')
}
export function saveJSON(name: string, value: unknown) {
  const obj = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = obj
  a.download = safeName('MyCasts - ' + name + ' - ' + dayKey(Date.now())) + '.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(obj), 30000)
}
export function backup(lib: Library) {
  return {
    format: 'MyCasts',
    version: 1,
    mode: DEMO ? 'demo' : 'private',
    created: new Date().toISOString(),
    lib,
  }
}
export function exportPodcast(show: Podcast, episodes: Episode[]) {
  saveJSON(show.name, { podcast: show, episodes })
}
