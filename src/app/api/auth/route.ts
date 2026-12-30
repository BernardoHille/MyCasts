import { z } from 'zod'
import { cookies } from 'next/headers'
import { client, origin, reject, validateRequest, body, HTTPError, owner } from '@/server/auth'
import { driveCookie, stateCookie } from '@/server/google'
const request = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('password'),
    email: z.email().max(320),
    password: z.string().min(1).max(2048),
  }),
  z.object({ action: z.literal('google') }),
  z.object({ action: z.literal('logout') }),
])
export async function POST(req: Request) {
  try {
    validateRequest(req)
    const parsed = request.safeParse(await body(req))
    if (!parsed.success) throw new HTTPError(400)
    const db = await client()
    const input = parsed.data
    if (input.action === 'google') {
      const { data, error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: origin() + '/api/auth/callback', skipBrowserRedirect: true },
      })
      if (error || !data.url) throw new HTTPError(503)
      return Response.json({ url: data.url })
    }
    if (input.action === 'logout') {
      await db.auth.signOut({ scope: 'local' }).catch(() => {})
      const jar = await cookies()
      for (const c of jar.getAll())
        if (c.name === driveCookie || c.name === stateCookie || /^sb-[\w-]+-auth-token/.test(c.name))
          jar.delete(c.name)
      return Response.json({ ok: true })
    }
    const login = await db.auth.signInWithPassword({ email: input.email, password: input.password })
    if (login.error) throw new HTTPError(login.error.status === 429 ? 429 : 401)
    try {
      await owner()
    } catch (e) {
      await db.auth.signOut({ scope: 'local' })
      throw e
    }
    return Response.json({ ok: true })
  } catch (e) {
    return reject(e)
  }
}
