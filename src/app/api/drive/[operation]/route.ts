import { owner, body, HTTPError, reject } from '@/server/auth'
import { authorize, disconnect, finishConsent, renew } from '@/server/google'
type Context = { params: Promise<{ operation: string }> }
export async function POST(req: Request, context: Context) {
  try {
    const { user } = await owner(req)
    const { operation } = await context.params
    if (operation === 'token') return Response.json(await renew(user.id))
    if (operation === 'authorize') {
      const value = (await body(req)) as { broad?: boolean }
      return Response.json({ url: await authorize(user.id, value?.broad === true) })
    }
    if (operation === 'disconnect') {
      await disconnect(user.id)
      return Response.json({ ok: true })
    }
    throw new HTTPError(404)
  } catch (e) {
    return reject(e)
  }
}
export async function GET(req: Request, context: Context) {
  if ((await context.params).operation !== 'callback') return new Response(null, { status: 404 })
  try {
    const { user } = await owner()
    await finishConsent(user.id, new URL(req.url))
    return new Response(null, { status: 303, headers: { Location: '/?drive=ok#drive' } })
  } catch {
    return new Response(null, { status: 303, headers: { Location: '/?erro=drive#drive' } })
  }
}
