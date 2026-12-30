import { client, origin, owner } from '@/server/auth'
export async function GET(req: Request) {
  try {
    const code = new URL(req.url).searchParams.get('code')
    if (!code) throw Error()
    const db = await client()
    const { error } = await db.auth.exchangeCodeForSession(code)
    if (error) throw Error()
    try {
      await owner()
    } catch (e) {
      await db.auth.signOut({ scope: 'local' })
      throw e
    }
    return Response.redirect(origin() + '/', 303)
  } catch {
    return new Response(null, { status: 303, headers: { Location: '/?erro=login' } })
  }
}
