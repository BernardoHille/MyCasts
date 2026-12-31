import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { POST as auth } from '@/app/api/auth/route'
import { GET as account } from '@/app/api/session/route'
import { POST as sync } from '@/app/api/sync/route'

const { store } = vi.hoisted(() => ({
  store: new Map<string, { value: string; options: Record<string, unknown> }>(),
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...store.entries()].map(([name, c]) => ({ name, value: c.value })),
    get: (name: string) => store.get(name),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      if (options.maxAge === 0) store.delete(name)
      else store.set(name, { value, options })
    },
    delete: (name: string) => store.delete(name),
  }),
}))
const origin = 'https://mycasts.example.org'
const project = 'https://database.example.org'
const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-MyCasts': '1' }
const post = (kind: string, data: unknown) =>
  new Request(origin + '/api/' + kind, { method: 'POST', headers, body: JSON.stringify(data) })
const session = () => account(new Request(origin + '/api/session'))
const user = {
  id: 'bbbbbbbb-1111-4444-8888-111111111111',
  aud: 'authenticated',
  email: 'owner@example.org',
  user_metadata: { full_name: 'Conta de teste' },
  app_metadata: { provider: 'email' },
  created_at: '2025-01-01T00:00:00Z',
}
let permit = true
let stored = false
let issues: string[] = []
let access = ''
const login = () => auth(post('auth', { action: 'password', email: user.email, password: randomUUID() }))
beforeEach(() => {
  vi.stubEnv('APP_ORIGIN', origin)
  vi.stubEnv('OWNER_USER_ID', '')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', project)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'public-test-key')
  access = randomUUID()
  permit = true
  stored = false
  issues = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init),
        url = new URL(req.url)
      if (url.origin !== project) throw Error('Tráfego externo não permitido no teste')
      if (url.pathname === '/auth/v1/token')
        return Response.json({
          access_token: access,
          expires_in: 3600,
          refresh_token: randomUUID(),
          token_type: 'bearer',
          user,
        })
      if (req.headers.get('authorization') !== 'Bearer ' + access) {
        issues.push('Sessão ausente')
        return Response.json({ message: 'login required' }, { status: 401 })
      }
      if (url.pathname === '/auth/v1/user') return Response.json(user)
      if (url.pathname === '/rest/v1/rpc/mycasts_owner') return Response.json(permit)
      if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 })
      if (url.pathname === '/rest/v1/rpc/mycasts_sync') {
        stored = true
        return Response.json({ rows: [], accepted: [], more: false })
      }
      issues.push(url.pathname)
      return Response.json({}, { status: 404 })
    }),
  )
})
afterEach(() => {
  store.clear()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
it('usa os cookies reais do cliente SSR com respostas locais e valida a titularidade a cada sincronização', async () => {
  expect((await session()).status).toBe(204)
  const result = await login()
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({ ok: true })
  const authCookie = [...store.values()].find((c) => c.value)
  expect(authCookie?.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' })
  const me = await session()
  expect(me.status).toBe(200)
  expect(await me.json()).toMatchObject({ id: user.id, name: 'Conta de teste', drive: false })
  const update = () => sync(post('sync', { cursor: 0, batch: [] }))
  expect((await update()).status).toBe(200)
  expect(stored).toBe(true)
  permit = false
  stored = false
  expect((await update()).status).toBe(403)
  expect(stored).toBe(false)
  const end = await auth(post('auth', { action: 'logout' }))
  expect(end.status).toBe(200)
  expect((await session()).status).toBe(204)
  expect(issues).toEqual([])
})
it('encerra o acesso imediatamente quando o usuário autenticado não é o proprietário', async () => {
  permit = false
  const result = await login()
  expect(result.status).toBe(403)
  expect((await session()).status).toBe(204)
  expect(issues).toEqual([])
})
