import { access, database, type LibraryDB, type MediaRef } from '@/data/db'
import { defaultDevice, fileKey, DEMO } from '@/core/model'
import { cachedBlock, evict, storeBlock, usage, cacheBudget, chunkKey } from '@/media/cache'
import { TransferSlots } from '@/media/slots'
import {
  CHUNK,
  mediaVersion,
  badRange,
  blockRange,
  blockSize,
  rangeHeaders,
  readRange,
} from '@/media/range'
import { provider, readRemote, TransportError } from '@/media/cloud'
const slots = new TransferSlots<ArrayBuffer>()
const requests = new Map<string, Promise<ArrayBuffer>>()
export function singleFlight(id: string, task: () => Promise<ArrayBuffer>) {
  const pending = requests.get(id)
  if (pending) return pending
  const work = task().finally(() => requests.delete(id))
  requests.set(id, work)
  return work
}
async function getBlock(
  db: LibraryDB,
  ref: MediaRef,
  index: number,
  nonce: string,
  background: boolean,
) {
  const { key, file } = ref
  if ((await access.active.get('active'))?.nonce !== nonce) throw new TransportError(401)
  return singleFlight(nonce + chunkKey(key, index), async () => {
    const cached = await cachedBlock(db, key, index, blockSize(index, file.size))
    if (cached) return cached
    const range = blockRange(index, file.size)
    if (file.provider === 'local') {
      const source = await db.local.get(file.key)
      if (!source) throw new TransportError(404)
      return source.slice(range.start, range.end + 1).arrayBuffer()
    }
    if (file.missing) throw new TransportError(404)
    const data = await slots.run(async () => {
      if ((await access.active.get('active'))?.nonce !== nonce) throw new TransportError(401)
      const latest = await db.media.get(ref.id)
      if (!latest || latest.key !== key) throw new TransportError(409)
      return readRemote(provider(db.owner), file, range)
    }, background)
    if ((await access.active.get('active'))?.nonce !== nonce) throw new TransportError(401)
    const device = (await db.read('device')) ?? defaultDevice
    const pinned = !!(await db.downloads.get(key))
    if (pinned || device.cacheMB > 0) {
      try {
        const limit = pinned ? 0 : await cacheBudget(device.cacheMB, (await usage(db)).cache)
        const saved = await storeBlock(db, key, index, data, limit)
        if (!pinned && saved) await evict(db, limit, await db.read('playing'))
      } catch {
        if (pinned) throw new TransportError(507)
      }
    }
    return data
  })
}
export async function serveMedia(req: Request, report: (id: string, status: number) => void) {
  const u = new URL(req.url)
  const id = u.pathname.split('/').pop() || ''
  const active = await access.active.get('active')
  if (
    !active ||
    active.nonce !== u.searchParams.get('v') ||
    DEMO !== (active.account.id === 'demo') ||
    ['cross-site', 'same-site'].includes(req.headers.get('Sec-Fetch-Site') || '')
  )
    return new Response(null, { status: 403 })
  const db = database(active.account.id)
  const ref = await db.media.get(id)
  if (!ref || fileKey(ref.file) !== ref.key) return new Response(null, { status: 404 })
  if (u.searchParams.get('r') !== mediaVersion(ref.key)) return new Response(null, { status: 409 })
  const background = req.headers.has('X-Download') || u.searchParams.has('save')
  const { size, mime, name } = ref.file
  const header = req.headers.get('Range')
  const range = readRange(header, size)
  if (!range) return badRange(size)
  const headers = rangeHeaders(
    size,
    range,
    !!header,
    /^audio\/[\w.+-]+$/.test(mime) ? mime : 'application/octet-stream',
  )
  if (u.searchParams.get('save') === '1')
    headers.set(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" +
        encodeURIComponent(name.replace(/[/\\\r\n]/g, '-')).replace(/'/g, '%27'),
    )
  const init = { headers, status: header ? 206 : 200 }
  if (req.method === 'HEAD') return new Response(null, init)
  let offset = range.start
  const onFailure = (err: unknown) => {
    const status = err instanceof TransportError ? err.status : 503
    if (!background && !req.signal.aborted) report(id, status)
    return status
  }
  // Resolve the first block before sending HTTP headers so errors reach the player.
  let first: ArrayBuffer | undefined
  try {
    first = await getBlock(db, ref, Math.floor(offset / CHUNK), active.nonce, background)
  } catch (e) {
    return new Response(null, { status: onFailure(e) })
  }
  let cancelled = false
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const index = Math.floor(offset / CHUNK)
          const block = first ?? (await getBlock(db, ref, index, active.nonce, background))
          first = undefined
          if (cancelled || req.signal.aborted) {
            controller.close()
            return
          }
          const at = offset - index * CHUNK
          const length = Math.min(range.end - offset + 1, block.byteLength - at)
          if (length <= 0) throw new TransportError(409)
          controller.enqueue(new Uint8Array(block, at, length))
          offset += length
          if (offset > range.end) controller.close()
        } catch (e) {
          if (!cancelled) {
            onFailure(e)
            controller.error(e)
          }
        }
      },
      cancel() {
        cancelled = true
      },
    },
    { highWaterMark: 0 },
  )
  return new Response(body, init)
}
