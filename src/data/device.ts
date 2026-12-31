import { DEMO } from '@/core/model'
import { UserError } from '@/core/format'
import { player } from '@/media/engine'
import { clearGrant } from '@/media/cloud'
import { space, usage } from '@/media/cache'
import { post } from './api'
import { access, removeDatabase } from './db'
import { data, devicePrefs, flushLocal, localDB, lock, syncNow } from './store'

async function cacheStats() {
  let art = 0,
    app = 0
  if (typeof caches === 'undefined') return { art, app }
  for (const name of await caches.keys()) {
    if (!name.startsWith('mycasts-shell-') && !name.startsWith('mycasts-art-')) continue
    const cache = await caches.open(name)
    // Only small, public shell assets and demo art live in these caches.
    // Reading the responses in a single snapshot avoids per-file round trips.
    for (const response of await cache.matchAll()) {
      const length = Number(response.headers.get('content-length')) || (await response.blob()).size
      if (name.startsWith('mycasts-art-')) art += length
      else app += length
    }
  }
  return { art, app }
}
export async function clearImages() {
  if (typeof caches !== 'undefined')
    for (const name of await caches.keys())
      if (name.startsWith('mycasts-art-')) await caches.delete(name)
}
export async function measure() {
  const db = localDB()
  const [{ cache, downloads }, estimate, assets, persistent] = await Promise.all([
    usage(db),
    space(),
    cacheStats().catch(() => ({ art: 0, app: 0 })),
    navigator.storage?.persisted?.().catch(() => false),
  ])
  let local = 0,
    count = 0
  await db.local.each((blob) => {
    local += blob.size
    count++
  })
  return { ...estimate, cache, downloads, local, count, ...assets, persistent }
}
export async function forgetBrowser(signOut = false) {
  await player.pauseForExit()
  const account = data().account
  if (!account) return
  await flushLocal()
  if (!DEMO) {
    if (data().online) await syncNow()
    await flushLocal()
    const count = await localDB()
      .rows.where('[pending+changed]')
      .between([1, 0], [1, Number.MAX_SAFE_INTEGER])
      .count()
    if (count > 0 && !signOut)
      throw new UserError(
        'Há alterações sem sincronizar. Conecte-se e sincronize antes de apagar os dados.',
      )
    if (signOut) {
      if (!data().online)
        throw new UserError('Conecte-se à internet para encerrar a sessão do servidor.')
      await post('auth', { action: 'logout' })
    }
    await devicePrefs({ trusted: false })
    if (count > 0 && signOut) {
      // Keep unsent work isolated for the next authenticated sign-in by the same owner.
      clearGrant()
      lock()
      await access.active.delete('active')
      location.replace('/')
      return
    }
  }
  clearGrant()
  lock()
  await access.active.delete('active')
  await removeDatabase(account.id)
  await clearImages().catch(() => {})
  try {
    localStorage.removeItem('mc-theme')
  } catch {}
  location.replace('/')
}
