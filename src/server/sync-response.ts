import type { SyncResult } from '@/data/sync'
import { HTTPError } from './auth'
// A single page of podcast thumbnails can exceed the function's response budget.
// Keep complete rows in revision order. Only the last delivered revision advances the client cursor.
export function syncResponse(page: SyncResult, limit = 3800000) {
  const accepted = JSON.stringify(page.accepted)
  let bytes = Buffer.byteLength(accepted) + 80
  const rows: string[] = []
  for (const row of page.rows) {
    const json = JSON.stringify(row)
    const cost = Buffer.byteLength(json) + 1
    if (bytes + cost > limit) break
    rows.push(json)
    bytes += cost
  }
  const more = page.more || rows.length < page.rows.length
  if (bytes > limit || (!rows.length && more && !page.accepted.length)) throw new HTTPError(413)
  return new Response(
    '{"rows":[' + rows.join(',') + '],"accepted":' + accepted + ',"more":' + more + '}',
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    },
  )
}
