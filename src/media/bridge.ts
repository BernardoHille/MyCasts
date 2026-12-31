import { access, type LibraryDB } from '@/data/db'
import { fileKey, type Episode } from '@/core/model'
import { UserError } from '@/core/format'
import { TransportError } from './cloud'
import { blockRange, CHUNK, mediaVersion } from './range'
export async function installWorker(onUpdate: (reg: ServiceWorkerRegistration) => void) {
  if (!('serviceWorker' in navigator)) return false
  const workers = navigator.serviceWorker
  const current = async () => {
    if (!workers.controller) return
    const previous = await workers.getRegistration('/')
    if (!previous?.active || previous.scope !== location.origin + '/') return
    const url = new URL(previous.active.scriptURL)
    if (url.origin === location.origin && url.pathname === '/sw.js') return previous
  }
  // A previously installed worker may still be serving an offline shell after an update.
  let reg = !navigator.onLine ? await current() : undefined
  if (!reg) {
    try {
      reg = await workers.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    } catch {
      reg = await current()
    }
  }
  if (!reg) return false
  // A first install may briefly be "installed" before activation. Only an older
  // active worker and a distinct waiting one constitute an actionable update.
  const checkUpdate = () => {
    if (reg.active && reg.waiting && reg.waiting !== reg.active) onUpdate(reg)
  }
  const followInstall = () => {
    const next = reg.installing
    next?.addEventListener('statechange', () => {
      if (next.state === 'installed') checkUpdate()
    })
  }
  checkUpdate()
  followInstall()
  reg.addEventListener('updatefound', followInstall)
  await navigator.serviceWorker.ready
  return true
}
export async function mediaURL(db: LibraryDB, episode: Episode) {
  if (!navigator.serviceWorker?.controller) {
    if (!navigator.serviceWorker)
      throw new UserError('Use HTTPS em um navegador com suporte a service workers.')
    await new Promise<void>((ok, fail) => {
      const timer = setTimeout(
        () => fail(new UserError('O reprodutor ainda não está pronto. Atualize o aplicativo.')),
        10000,
      )
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          clearTimeout(timer)
          ok()
        },
        { once: true },
      )
    })
  }
  const active = await access.active.get('active')
  if (!active || active.account.id !== db.owner) throw new TransportError(401)
  const { id, file } = episode
  await db.media.put({ id, file, key: fileKey(file) })
  return '/media/' + id + '?v=' + active.nonce + '&r=' + mediaVersion(fileKey(file))
}
export async function requestChunk(url: string, total: number, index: number, signal: AbortSignal) {
  const { start, end } = blockRange(index, total)
  const result = await fetch(url, {
    signal,
    headers: { Range: 'bytes=' + start + '-' + end, 'X-Download': '1' },
    cache: 'no-store',
  })
  if (result.status !== 206) throw new TransportError(result.ok ? 409 : result.status)
  if ((await result.arrayBuffer()).byteLength !== end - start + 1) throw new TransportError(503)
}
export async function saveOriginal(db: LibraryDB, episode: Episode) {
  const url = await mediaURL(db, episode)
  // A small read detects a missing source before handing off a streaming attachment.
  const check = await fetch(url, { headers: { Range: 'bytes=0-0', 'X-Download': '1' } })
  if (!check.ok) throw new TransportError(check.status)
  await check.body?.cancel()
  const a = document.createElement('a')
  a.href = url + '&save=1'
  // Let the worker set Content-Disposition. Chromium can bypass FetchEvent for a[download].
  document.body.appendChild(a)
  a.click()
  a.remove()
}
export async function prefetch(db: LibraryDB, episode: Episode, at = 0) {
  const idx = Math.max(0, Math.floor((episode.file.size * at) / Math.max(1, episode.duration) / CHUNK))
  await requestChunk(await mediaURL(db, episode), episode.file.size, idx, AbortSignal.timeout(30000))
}
