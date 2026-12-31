import { createHash } from 'node:crypto'
import { z } from 'zod'
import { owner, body, HTTPError, reject } from '@/server/auth'
import { parseFeed } from '@/server/rss'
import { fetchPublic, remoteAddress, validateAudio, type RemotePart } from '@/server/public-source'
import { rangeHeaders, CHUNK } from '@/media/range'
export const runtime = 'nodejs'
type Context = { params: Promise<{ operation: string }> }
const schema = z.object({ url: z.string().min(1).max(4096), version: z.string().max(128).optional() })
function version(part: RemotePart, size: number) {
  return createHash('sha256')
    .update([size, part.etag || part.modified || ''].join(':'))
    .digest('hex')
    .slice(0, 32)
}
export async function POST(req: Request, context: Context) {
  try {
    await owner(req)
    const parsed = schema.safeParse(await body(req, 12000))
    if (!parsed.success) throw new HTTPError(400)
    const { operation } = await context.params
    const url = remoteAddress(parsed.data.url).href
    if (operation === 'preview') {
      const res = await fetchPublic(url, undefined, req.signal)
      const feed = parseFeed(res.bytes.toString('utf8'), url)
      return Response.json(feed)
    }
    if (operation === 'art') {
      const part = await fetchPublic(url, undefined, req.signal)
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(part.type)) throw new HTTPError(422)
      return new Response(new Uint8Array(part.bytes), {
        headers: { 'Content-Type': part.type, 'X-Content-Type-Options': 'nosniff' },
      })
    }
    if (operation === 'probe') {
      const part = await fetchPublic(url, { start: 0, end: 0 }, req.signal)
      const size = validateAudio(part, 0, 0)
      return Response.json({
        size,
        version: version(part, size),
        mime: part.type,
        resolved: process.env.NEXT_PUBLIC_RSS_DIRECT === 'true' ? part.resolved : undefined,
      })
    }
    if (operation === 'audio') {
      if (process.env.VERCEL === '1' || process.env.NEXT_PUBLIC_RSS_DIRECT === 'true')
        throw new HTTPError(404)
      const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.get('range') || '')
      if (!match) throw new HTTPError(416)
      const start = Number(match[1]),
        end = Number(match[2])
      if (end - start + 1 > CHUNK || end < start) throw new HTTPError(416)
      const part = await fetchPublic(url, { start, end }, req.signal)
      const total = validateAudio(part, start, end)
      if (parsed.data.version !== version(part, total)) throw new HTTPError(409)
      const headers = rangeHeaders(total, { start, end }, true, part.type)
      return new Response(new Uint8Array(part.bytes), { status: 206, headers })
    }
    throw new HTTPError(404)
  } catch (e) {
    return reject(e)
  }
}
