import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import type { LibraryDB, BlockMeta, Download } from '@/data/db'
import { CHUNK, blockSize } from './range'
import { UserError } from '@/core/format'
export const chunkKey = (file: string, index: number) => file + ':' + index
export const insufficient = () =>
  new UserError('Espaço insuficiente. Libere espaço em Armazenamento e dados.')
export async function usage(db: LibraryDB) {
  return db.transaction('r', [db.inventory, db.downloads], async () => {
    const files = await db.inventory.toArray()
    const pinned = new Set(await db.downloads.toCollection().primaryKeys())
    let cache = 0,
      downloads = 0
    for (const file of files) {
      if (pinned.has(file.key)) downloads += file.bytes
      else cache += file.bytes
    }
    return { cache, downloads }
  })
}
async function adjust(db: LibraryDB, key: string, diff: number) {
  const bytes = ((await db.inventory.get(key))?.bytes ?? 0) + diff
  if (bytes <= 0) await db.inventory.delete(key)
  else await db.inventory.put({ key, bytes })
}
export async function storeBlock(
  db: LibraryDB,
  file: string,
  index: number,
  data: ArrayBuffer,
  limit: number,
) {
  const key = chunkKey(file, index)
  return db.transaction('rw', [db.blocks, db.chunks, db.inventory, db.downloads], async () => {
    if (!limit && !(await db.downloads.get(file))) return false
    const old = await db.blocks.get(key)
    await db.chunks.put(data, key)
    await db.blocks.put({ key, file, index, bytes: data.byteLength, touched: Date.now() })
    await adjust(db, file, data.byteLength - (old?.bytes ?? 0))
    return true
  })
}
export async function cachedBlock(db: LibraryDB, file: string, index: number, bytes: number) {
  const key = chunkKey(file, index)
  const data = await db.chunks.get(key)
  if (!data) return
  if (data.byteLength !== bytes) return
  // An LRU touch must never block playback, even at full quota.
  void db.blocks.update(key, { touched: Date.now() }).catch(() => {})
  return data
}
export async function evict(db: LibraryDB, limit: number, playing?: string) {
  return db.transaction('rw', [db.blocks, db.chunks, db.inventory, db.downloads], async () => {
    const pinned = new Set(await db.downloads.toCollection().primaryKeys())
    let over =
      (await db.inventory.toArray()).reduce((s, m) => s + (pinned.has(m.key) ? 0 : m.bytes), 0) -
      Math.max(0, limit)
    if (over <= 0) return 0
    const keys: string[] = [],
      freed = new Map<string, number>()
    const choose = (block: BlockMeta) => {
      keys.push(block.key)
      freed.set(block.file, (freed.get(block.file) || 0) + block.bytes)
      over -= block.bytes
    }
    // Read only metadata, never audio buffers, while choosing victims.
    for (const active of [false, true]) {
      await db.blocks
        .orderBy('touched')
        .until(() => over <= 0)
        .each((b) => {
          if (!pinned.has(b.file) && Boolean(b.file === playing) === active) choose(b)
        })
      if (over <= 0) break
    }
    await db.chunks.bulkDelete(keys)
    await db.blocks.bulkDelete(keys)
    for (const [file, bytes] of freed) await adjust(db, file, -bytes)
    return keys.length
  })
}
export async function removeFile(db: LibraryDB, key: string, retainJob = false) {
  await db.transaction('rw', [db.chunks, db.blocks, db.inventory, db.downloads], async () => {
    const ids = await db.blocks.where('file').equals(key).primaryKeys()
    await db.chunks.bulkDelete(ids)
    await db.blocks.bulkDelete(ids)
    await db.inventory.delete(key)
    if (!retainJob) await db.downloads.delete(key)
    else await db.downloads.update(key, { done: 0 })
  })
}
export async function verifyFile(
  db: LibraryDB,
  file: string,
  total: number,
  signal?: AbortSignal,
  checksum?: string,
) {
  if (total <= 0) return false
  const count = Math.ceil(total / CHUNK)
  const digest = checksum && /^sha256:[a-f0-9]{64}$/i.test(checksum) ? sha256.create() : undefined
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted()
    const block = await db.chunks.get(chunkKey(file, i))
    if (block?.byteLength !== blockSize(i, total)) return false
    digest?.update(new Uint8Array(block))
  }
  return !digest || 'sha256:' + bytesToHex(digest.digest()) === checksum?.toLowerCase()
}
export async function reconcileDownload(db: LibraryDB, item: Download) {
  const bytes = (await db.inventory.get(item.key))?.bytes ?? 0
  if (
    item.state === 'ready' &&
    (bytes !== item.total ||
      (await db.blocks.where('file').equals(item.key).count()) !== Math.ceil(item.total / CHUNK) ||
      (await db.chunks
        .where(':id')
        .between(item.key + ':', item.key + ':\uffff')
        .count()) !== Math.ceil(item.total / CHUNK))
  ) {
    await db.downloads.update(item.key, {
      state: 'failed',
      done: bytes,
      error: 'O arquivo local está incompleto. Retome o download.',
    })
    return false
  }
  return item.state === 'ready'
}
export async function space() {
  try {
    const s = await navigator.storage?.estimate?.()
    return {
      used: s?.usage ?? 0,
      quota: s?.quota ?? 0,
      available: s?.quota ? Math.max(0, s.quota - (s.usage ?? 0)) : null,
    }
  } catch {
    return { used: 0, quota: 0, available: null }
  }
}
export async function cacheBudget(mb: number, existing = 0) {
  const { available } = await space()
  const goal = Math.max(0, mb) * 1024 ** 2
  return Math.floor(available === null ? goal : Math.min(goal, (available + existing) * 0.75))
}
export function mayPrefetch(
  saveData: boolean,
  c?: { saveData?: boolean; type?: string; effectiveType?: string },
) {
  if (c?.saveData) return false
  return !saveData || c?.type === 'wifi' || c?.type === 'ethernet'
}
