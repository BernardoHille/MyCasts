import { z } from 'zod'
import { body, HTTPError, owner, reject } from '@/server/auth'
import type { Json } from '@/server/database.types'
const schema = z.object({
  cursor: z.int().nonnegative(),
  batch: z
    .array(
      z
        .object({
          id: z.uuid(),
          kind: z.enum([
            'podcasts',
            'episodes',
            'progress',
            'sessions',
            'queue',
            'playlists',
            'bookmarks',
            'feeds',
            'settings',
          ]),
          data: z.looseObject({ id: z.uuid() }).nullable(),
          changed: z.int().positive(),
          revision: z.int().nonnegative(),
        })
        .refine((x) => !x.data || x.data.id === x.id),
    )
    .max(100),
})
export async function POST(req: Request) {
  try {
    const { db } = await owner(req)
    const result = schema.safeParse(await body(req, 3_900_000))
    if (!result.success) throw new HTTPError(400)
    const { batch, cursor } = result.data
    const response = await db.rpc('mycasts_sync', { batch: batch as Json, cursor_rev: cursor })
    if (response.error)
      throw new HTTPError(
        response.error.code === '42501' ? 403 : response.error.code === '23505' ? 409 : 422,
      )
    return Response.json(response.data)
  } catch (e) {
    return reject(e)
  }
}
