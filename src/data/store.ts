import { create } from 'zustand'
import {
  defaultDevice,
  defaultQueue,
  defaultSettings,
  DEMO,
  emptyLibrary,
  singleton,
  uuid,
  type Account,
  type Device,
  type Entities,
  type Kind,
  type Library,
  type Settings,
  type Queue,
  type Episode,
} from '@/core/model'
import { access, database, type LibraryDB, type Download, type LocalRow, type Active } from './db'
import { apply, changes, exchange, readLibrary, rowKey, send, SyncError, type Update } from './sync'
import { newer } from './conflict'
import { DownloadManager } from '@/media/downloads'
import { cacheBudget } from '@/media/cache'
import { clearGrant } from '@/media/cloud'
import { installWorker } from '@/media/bridge'
import { errorMessage, UserError } from '@/core/format'
import { validEntity } from '@/core/schema'
interface Data {
  lib: Library
  device: Device
  account?: Account
  ready: boolean
  error: string
  online: boolean
  offlineMode: boolean
  sync: 'idle' | 'syncing' | 'failed' | 'expired'
  lastSync?: number
  notice: string
  downloads: Download[]
  downloadSpeed: number
  worker?: ServiceWorkerRegistration
  canPlay: boolean
  pending: number
}
const initial: Data = {
  lib: emptyLibrary(),
  device: defaultDevice,
  ready: false,
  error: '',
  online: true,
  offlineMode: false,
  sync: 'idle',
  notice: '',
  downloads: [],
  downloadSpeed: 0,
  canPlay: true,
  pending: 0,
}
export const useData = create<Data>(() => initial)
export const data = useData.getState
export const update = useData.setState
export const settings = (s: Data = data()) => s.lib.settings[singleton] ?? defaultSettings
export const queue = (s: Data = data()) => s.lib.queue[singleton] ?? defaultQueue
export const localDB = (): LibraryDB => {
  const account = data().account
  if (!account) throw Error('Sessão indisponível')
  return database(account.id)
}
let toastTimer: ReturnType<typeof setTimeout> | undefined
export function notify(notice: string) {
  clearTimeout(toastTimer)
  update({ notice })
  toastTimer = setTimeout(() => update({ notice: '' }), 4100)
}
export function warn(e: unknown) {
  notify(errorMessage(e))
}
let stamp = 0
let rerun = false
const optimistic = new Map<string, LocalRow>()
function receive(rows: LocalRow[]) {
  const fresh = rows.filter((r) => !optimistic.has(r.key))
  if (fresh.length) update((s) => ({ lib: apply(s.lib, fresh) }))
}
let channel: BroadcastChannel | undefined
let writing = Promise.resolve(),
  syncing: Promise<void> | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let manager: DownloadManager | undefined
let abort = new AbortController()
function broadcast(rows: { key?: string; kind: Kind; id: string }[]) {
  if (rows.length) channel?.postMessage({ type: 'rows', keys: rows.map(rowKey) })
}
const pendingCount = async (db: LibraryDB) =>
  update({
    pending: await db.rows
      .where('[pending+changed]')
      .between([1, 0], [1, Number.MAX_SAFE_INTEGER])
      .count(),
  })
export function mutate(items: Update[], urgent = false) {
  if (!items.length) return Promise.resolve()
  for (const item of items) {
    if (item.data && !validEntity(item.kind, item.data, item.data.id, DEMO))
      return Promise.reject(
        new UserError(
          item.kind === 'queue' || item.kind === 'playlists'
            ? 'Seleção inválida. Use até 50 mil episódios diferentes por lista.'
            : 'Há dados incompatíveis. Confira os campos antes de salvar.',
        ),
      )
  }
  const db = localDB()
  const rows = items.map((item) => {
    stamp = Math.max(stamp + 1, Date.now())
    const id = item.data?.id ?? ('id' in item ? item.id : '')
    return {
      kind: item.kind,
      data: item.data,
      id,
      key: rowKey({ kind: item.kind, id }),
      revision: 0,
      changed: stamp,
      pending: DEMO ? 0 : 1,
    } as LocalRow
  })
  const before = data().lib
  for (const row of rows) optimistic.set(row.key, row)
  update((s) => ({ lib: apply(s.lib, rows) }))
  const saved = writing.then(async () => {
    const stale: LocalRow[] = []
    try {
      await db.transaction('rw', db.rows, async () => {
        const previous = await db.rows.bulkGet(rows.map((r) => r.key))
        const out = rows.filter((r, i) => {
          r.revision = previous[i]?.revision ?? 0
          if (newer(r, previous[i])) return true
          if (previous[i]) stale.push(previous[i])
          return false
        })
        await db.rows.bulkPut(out)
      })
    } catch (e) {
      if (data().account?.id === db.owner) {
        const reverted = rows
          .filter((r) => optimistic.get(r.key) === r)
          .map((r) => ({ ...r, data: before[r.kind][r.id] ?? null }))
        update((s) => ({ lib: apply(s.lib, reverted) }))
      }
      throw e
    } finally {
      for (const r of rows) if (optimistic.get(r.key) === r) optimistic.delete(r.key)
    }
    if (data().account?.id !== db.owner) return
    receive(stale)
    broadcast(rows)
    if (!DEMO) {
      await pendingCount(db)
      if (urgent) {
        clearTimeout(timer)
        timer = undefined
        void syncNow()
      } else if (!timer)
        timer = setTimeout(() => {
          timer = undefined
          void syncNow()
        }, 18000)
    }
  })
  writing = saved.catch(() => {
    notify('Não foi possível gravar no aparelho. Confira o espaço disponível.')
    update({ sync: 'failed' })
  })
  return saved
}
export function put<K extends Kind>(kind: K, value: Entities[K], urgent = false) {
  return mutate([{ kind, data: value } as Update], urgent)
}
export function erase(kind: Kind, id: string) {
  return mutate([{ kind, id, data: null }], true)
}
export function preferences(p: Partial<Settings>) {
  return put('settings', { ...settings(), ...p }, true)
}
export function setQueue(q: Queue) {
  return put('queue', q, true)
}
export async function devicePrefs(p: Partial<Device>) {
  const device = { ...data().device, ...p }
  update({ device })
  await localDB().meta.put({ id: 'device', value: device })
  if ('trusted' in p) await access.active.update('active', { trusted: device.trusted })
}
export function downloads() {
  if (!manager) throw Error('Downloads indisponíveis')
  return manager
}
export async function download(items: Episode[]) {
  if (!data().canPlay) {
    notify('O navegador não permite downloads offline nesta conexão.')
    return
  }
  await downloads().add(items)
}
export async function flushLocal() {
  await writing
}
export function syncNow(): Promise<void> {
  if (DEMO || !data().online || !data().account || abort.signal.aborted) return Promise.resolve()
  if (syncing) {
    rerun = true
    return syncing
  }
  const db = localDB(),
    signal = abort.signal
  const run = async () => {
    await writing
    if (signal.aborted) return
    update({ sync: 'syncing' })
    try {
      await exchange(
        db,
        send,
        (rows) => {
          if (signal.aborted) return
          receive(rows)
          broadcast(rows)
        },
        signal,
      )
      if (!signal.aborted) {
        await pendingCount(db)
        update({ sync: 'idle', lastSync: Date.now(), offlineMode: false })
      }
    } catch (e) {
      if (signal.aborted) return
      const expired = e instanceof SyncError && [401, 403].includes(e.status)
      update({ sync: expired ? 'expired' : 'failed' })
      if (expired && (e.status === 403 || !(await access.active.get('active'))?.trusted)) lock()
    }
  }
  syncing = Promise.resolve()
    .then(() => (navigator.locks ? navigator.locks.request('mc-sync-' + db.owner, run) : run()))
    .finally(() => {
      syncing = undefined
      if (rerun && !signal.aborted && data().sync === 'idle' && data().pending > 0) {
        rerun = false
        return syncNow()
      }
      rerun = false
    })
  return syncing
}
export async function identify() {
  if (DEMO) return { id: 'demo', name: 'Demonstração', email: '' } as Account
  const res = await fetch('/api/session', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
  if (res.status === 204 || res.status === 401 || res.status === 403) return
  if (!res.ok) throw new SyncError(res.status)
  return (await res.json()) as Account
}
export async function bootstrap(onReady: () => void, onLock: () => void) {
  abort = new AbortController()
  const { signal } = abort
  const offline = () => update({ online: false })
  const online = () => {
    update({ online: true })
    void syncNow()
    void manager?.pump()
  }
  window.addEventListener('offline', offline, { signal })
  window.addEventListener('online', online, { signal })
  signal.addEventListener('abort', onLock, { once: true })
  const worker = installWorker((reg) => update({ worker: reg }))
    .then((canPlay) => update({ canPlay }))
    .catch(() => update({ canPlay: false }))
  try {
    const active = await access.active.get('active')
    let account: Account | undefined,
      offlineMode = false
    try {
      if (!navigator.onLine && !DEMO) throw new Error()
      account = await identify()
    } catch {
      if (!active?.trusted || active.account.id === 'demo' || DEMO) {
        update({ ready: true, error: 'Conecte-se à internet para entrar neste aparelho.' })
        return
      }
      account = active.account
      offlineMode = true
    }
    if (signal.aborted) return
    if (!account) {
      await access.active.delete('active')
      update({ ready: true })
      return
    }
    const db = database(account.id)
    const old = active?.account.id === account.id ? active : undefined
    const savedDevice = await db.read('device')
    const device = savedDevice ?? {
      ...defaultDevice,
      trusted: DEMO,
      cacheMB: Math.floor(
        (await cacheBudget(matchMedia('(max-width: 760px)').matches ? 1024 : 5120)) / 1024 ** 2,
      ),
    }
    const current: Active = {
      id: 'active',
      account,
      nonce: old?.nonce ?? uuid(),
      trusted: device.trusted,
      lastVerified: offlineMode ? old!.lastVerified : Date.now(),
    }
    if (signal.aborted) return
    if (!savedDevice) await db.meta.put({ id: 'device', value: device })
    await access.active.put(current)
    let seeded = false
    if (DEMO && !(await db.read('init'))) {
      const { demoLibrary } = await import('./demo')
      const demo = demoLibrary()
      await db.transaction('rw', [db.rows, db.meta], async () => {
        if (await db.read('init')) return
        await db.rows.bulkPut(
          changes(demo, Date.now()).map((r) => ({ ...r, key: rowKey(r), pending: 0 })),
        )
        await db.meta.put({ id: 'init', value: true })
        seeded = true
      })
    }
    const lib = await readLibrary(db)
    if (signal.aborted) return
    update({ account, lib, device, ready: true, online: navigator.onLine, offlineMode })
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('mc-library-' + account.id)
      channel.onmessage = async (e) => {
        if (e.data.type === 'lock') {
          lock(false)
          return
        }
        if (e.data.type === 'rows') {
          const rows = (await db.rows.bulkGet(e.data.keys)).filter((r): r is LocalRow => !!r)
          if (!signal.aborted) receive(rows)
        }
      }
    }
    manager = new DownloadManager(
      db,
      (id) => data().lib.episodes[id],
      (downloads, downloadSpeed) => update({ downloads, downloadSpeed }),
    )
    onReady()
    if (!DEMO) {
      const interval = setInterval(() => {
        if (!document.hidden) void syncNow()
      }, 60000)
      signal.addEventListener('abort', () => clearInterval(interval))
      void syncNow()
    }
    await worker
    if (signal.aborted || !data().canPlay) return
    await manager?.init()
    if (seeded && manager) {
      const samples = Object.values(lib.episodes).filter((ep) => ep.duration <= 90000)
      if (samples.length) await manager.add(samples)
    }
  } catch (e) {
    if (!signal.aborted)
      update({
        ready: true,
        error: errorMessage(
          e,
          'Não foi possível abrir os dados locais. Verifique as permissões de armazenamento e recarregue.',
        ),
      })
  }
}
export function lock(announce = true) {
  if (announce) channel?.postMessage({ type: 'lock' })
  clearGrant()
  abort.abort()
  clearTimeout(timer)
  channel?.close()
  channel = undefined
  manager?.dispose()
  manager = undefined
  navigator.serviceWorker?.controller?.postMessage({ type: 'logout' })
  void access.active.delete('active')
  // Replace the store so optional fields (including account) cannot survive a lock.
  update({ ...initial, ready: true }, true)
}
export function dispose() {
  abort.abort()
  clearTimeout(timer)
  channel?.close()
  channel = undefined
  manager?.dispose()
  manager = undefined
}
