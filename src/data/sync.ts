import type { Change, Library, Kind, Entities } from '@/core/model'
import { emptyLibrary } from '@/core/model'
import type { LibraryDB, LocalRow } from './db'
import { newer } from './conflict'
import { UserError } from '@/core/format'
export const rowKey = (v: Pick<Change, 'kind' | 'id'>) => v.kind + ':' + v.id
export type Update = {
  [K in Kind]: { kind: K; data: Entities[K] } | { kind: K; data: null; id: string }
}[Kind]
export function apply(lib: Library, rows: Change[]) {
  const copy = { ...lib }
  const copied = new Set<string>()
  for (const { kind, id, data } of rows) {
    if (!copied.has(kind)) {
      Object.assign(copy, { [kind]: { ...lib[kind] } })
      copied.add(kind)
    }
    if (data) copy[kind][id] = data as never
    else delete copy[kind][id]
  }
  return copy
}
export function changes(lib: Library, stamp: number) {
  return (Object.keys(lib) as Kind[]).flatMap((kind) =>
    Object.values(lib[kind]).map(
      (data) => ({ kind, id: data.id, data, changed: stamp, revision: 0 }) as Change,
    ),
  )
}
export async function readLibrary(db: LibraryDB) {
  const lib = emptyLibrary()
  // Read metadata in bounded getAll pages under one snapshot. Media is kept in other stores.
  await db.transaction('r', db.rows, async () => {
    let after = ''
    const limit = 1024
    for (;;) {
      const rows = await db.rows.where(':id').above(after).limit(limit).toArray()
      for (const r of rows) if (r.data) lib[r.kind][r.id] = r.data as never
      if (rows.length < limit) break
      after = rows[rows.length - 1].key
    }
  })
  return lib
}
export class SyncError extends UserError {
  constructor(public status: number) {
    super(
      status === 401 || status === 403
        ? 'Sua sessão expirou. Entre novamente para sincronizar.'
        : 'Sincronização pendente. Os dados estão salvos neste aparelho.',
    )
  }
}
export type SyncResult = { rows: Change[]; accepted: Change[]; more: boolean }
export type Transport = (batch: Change[], cursor: number) => Promise<SyncResult>
export const send: Transport = async (batch, cursor) => {
  const body = JSON.stringify({ batch, cursor })
  const response = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-MyCasts': '1' },
    body,
    keepalive: body.length < 28000,
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) throw new SyncError(response.status)
  return response.json()
}

export const uploadOrder: Kind[] = [
  'podcasts',
  'feeds',
  'episodes',
  'progress',
  'queue',
  'sessions',
  'bookmarks',
  'playlists',
  'settings',
]
// Overwriting a parent while offline changes its timestamp. Respect foreign keys even across batch boundaries.
export async function getPending(db: LibraryDB, limit = 80) {
  return db.transaction('r', db.rows, async () => {
    const pending: LocalRow[] = []
    if (
      !(await db.rows.where('[pending+changed]').between([1, 0], [1, Number.MAX_SAFE_INTEGER]).first())
    )
      return pending
    for (const kind of uploadOrder) {
      const next = await db.rows
        .where('[pending+kind+changed]')
        .between([1, kind, 0], [1, kind, Number.MAX_SAFE_INTEGER])
        .limit(limit - pending.length)
        .toArray()
      pending.push(...next)
      if (pending.length >= limit) break
    }
    return pending
  })
}
export function trimBatch(items: Change[]) {
  let total = 0
  const batch: Change[] = []
  for (const row of items) {
    total += new TextEncoder().encode(JSON.stringify(row)).length
    if (total > 850000 && batch.length) break
    batch.push(row)
  }
  return batch
}
export async function exchange(
  db: LibraryDB,
  transport: Transport,
  onRows: (rows: LocalRow[]) => void,
  signal: AbortSignal,
) {
  let more = true
  while (more && !signal.aborted) {
    const cursor = (await db.read('cursor')) ?? 0
    const pending = await getPending(db)
    const batch = trimBatch(
      pending.map(({ kind, id, data, changed, revision }) => ({ kind, id, data, changed, revision })),
    )
    const out = await transport(batch, cursor)
    if (signal.aborted) return
    const sent = new Map(batch.map((b) => [rowKey(b), b]))
    if (
      out.accepted.length !== batch.length ||
      out.accepted.some((row, i) => rowKey(row) !== rowKey(batch[i])) ||
      (out.more && !out.accepted.length && (!out.rows.length || out.rows.at(-1)!.revision <= cursor))
    )
      throw new SyncError(502)
    const writes: LocalRow[] = []
    // A new seek may have been saved while the request was in flight. Acknowledge only the old change.
    await db.transaction('rw', [db.rows, db.meta], async () => {
      const merged = new Map<string, Change>()
      for (const next of [...out.rows, ...out.accepted]) {
        const key = rowKey(next)
        if ((merged.get(key)?.revision ?? -1) < next.revision) merged.set(key, next)
      }
      const previous = await db.rows.bulkGet([...merged.keys()])
      let index = 0
      for (const [key, next] of merged) {
        const old = previous[index++]
        if (old && old.revision > next.revision) continue
        if (old?.pending && sent.get(key)?.changed !== old.changed && newer(old, next)) {
          await db.rows.update(key, { revision: next.revision })
          continue
        }
        const row: LocalRow = { ...next, pending: 0, key }
        writes.push(row)
      }
      await db.rows.bulkPut(writes)
      if (out.rows.length)
        await db.meta.put({ id: 'cursor', value: Math.max(cursor, ...out.rows.map((r) => r.revision)) })
    })
    if (writes.length) onRows(writes)
    more =
      out.more ||
      batch.length > 0 ||
      !!(await db.rows.where('[pending+changed]').between([1, 0], [1, Number.MAX_SAFE_INTEGER]).first())
  }
}
