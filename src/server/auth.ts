import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { DEMO } from '@/core/model'
import type { Database } from './database.types'
export class HTTPError extends Error {
  constructor(readonly status: number) {
    super('HTTP ' + status)
  }
}
export function origin() {
  const raw = process.env.APP_ORIGIN
  if (!raw) throw new HTTPError(503)
  const u = new URL(raw)
  if (
    u.protocol !== 'https:' &&
    !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
  )
    throw new HTTPError(503)
  return u.origin
}
export function validateRequest(req: Request) {
  if (DEMO) throw new HTTPError(404)
  if (
    req.method === 'POST' &&
    (req.headers.get('origin') !== origin() || req.headers.get('X-MyCasts') !== '1')
  )
    throw new HTTPError(403)
  if (req.headers.get('Sec-Fetch-Site') === 'cross-site') throw new HTTPError(403)
}
export async function body(req: Request, max = 8192): Promise<unknown> {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new HTTPError(415)
  if (Number(req.headers.get('content-length')) > max) throw new HTTPError(413)
  const reader = req.body?.getReader()
  if (!reader) throw new HTTPError(400)
  const decoder = new TextDecoder()
  let input = '',
    bytes = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > max) {
      await reader.cancel()
      throw new HTTPError(413)
    }
    input += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(input + decoder.decode())
  } catch {
    throw new HTTPError(400)
  }
}
export function reject(e: unknown) {
  const status = e instanceof HTTPError ? e.status : 503
  return Response.json(
    {
      error:
        status === 401
          ? 'Entre novamente.'
          : status === 403
            ? 'Acesso negado.'
            : 'Não foi possível concluir a operação.',
    },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}
export async function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || DEMO) throw new HTTPError(503)
  const jar = await cookies()
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items)
          jar.set(name, value, {
            ...options,
            path: '/',
            httpOnly: true,
            secure: origin().startsWith('https:'),
            sameSite: 'lax',
          })
      },
    },
  })
}
export function identityAllowed(id: string, authorized: boolean, expected = process.env.OWNER_USER_ID) {
  return !!id && authorized && (!expected || id === expected)
}
export async function owner(req?: Request) {
  if (req) validateRequest(req)
  const db = await client()
  const {
    data: { user },
    error,
  } = await db.auth.getUser()
  if (!user || error) {
    throw new HTTPError(error?.status && error.status >= 500 ? 503 : 401)
  }
  const access = await db.rpc('mycasts_owner')
  if (access.error) throw new HTTPError(503)
  if (!identityAllowed(user.id, access.data === true)) throw new HTTPError(403)
  return { db, user }
}
