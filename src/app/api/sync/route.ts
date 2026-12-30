import { body, HTTPError, owner, reject } from '@/server/auth'
import { syncSchema } from '@/core/schema'
import type { SyncResult } from '@/data/sync'
import { syncResponse } from '@/server/sync-response'
import type { Json } from '@/server/database.types'
export async function POST(req: Request) {
  try {
    const { db } = await owner(req)
    const result = syncSchema.safeParse(await body(req, 3_900_000))
    if (!result.success) throw new HTTPError(400)
    const { batch, cursor } = result.data
    const response = await db.rpc('mycasts_sync', { batch: batch as Json, cursor_rev: cursor })
    if (response.error)
      throw new HTTPError(
        response.error.code === '42501' ? 403 : response.error.code === '23505' ? 409 : 422,
      )
    return syncResponse(response.data as unknown as SyncResult)
  } catch (e) {
    return reject(e)
  }
}
