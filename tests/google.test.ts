import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  authorize,
  finishConsent,
  renew,
  disconnect,
  readGrant,
  stateCookie,
  driveCookie,
} from '@/server/google'

const { jar } = vi.hoisted(() => ({
  jar: new Map<string, { value: string; options: Record<string, unknown> }>(),
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string, options: Record<string, unknown>) =>
      jar.set(name, { value, options }),
    delete: (name: string) => jar.delete(name),
  }),
}))
const account = randomUUID()
const origin = 'https://app.example.org'
const file = 'https://www.googleapis.com/auth/drive.file'
const read = 'https://www.googleapis.com/auth/drive.readonly'
const callback = (u: URL) =>
  new URL(origin + '/api/drive/callback?code=exemplo&state=' + u.searchParams.get('state'))
const configure = () => {
  vi.stubEnv('APP_ORIGIN', origin)
  vi.stubEnv('DRIVE_COOKIE_SECRET', randomBytes(32).toString('base64url'))
  vi.stubEnv('GOOGLE_CLIENT_ID', 'cliente-de-teste')
  vi.stubEnv('GOOGLE_CLIENT_SECRET', randomUUID())
}

beforeEach(() => {
  configure()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw Error('Sem tráfego externo')
    }),
  )
})
afterEach(() => {
  jar.clear()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
it('cria consentimento restrito, aceita uma única vez e desvincula o Drive sem envolver o Supabase', async () => {
  const access = randomUUID()
  const refresh = randomUUID()
  const rotated = randomUUID()
  const provider = vi.fn(async (url: string, init: RequestInit) => {
    const body = init.body as URLSearchParams
    if (url.endsWith('/revoke')) {
      expect(body.get('token') === rotated).toBe(true)
      return Response.json({})
    }
    expect(url).toBe('https://oauth2.googleapis.com/token')
    expect(body.get('client_id')).toBe('cliente-de-teste')
    expect(body.get('client_secret') === process.env.GOOGLE_CLIENT_SECRET).toBe(true)
    if (body.get('grant_type') === 'authorization_code') {
      expect(body.get('redirect_uri')).toBe(origin + '/api/drive/callback')
      expect(body.get('code')).toBe('exemplo')
      const actual = createHash('sha256').update(body.get('code_verifier')!).digest('base64url')
      expect(actual === params.get('code_challenge')).toBe(true)
      return Response.json({
        access_token: access,
        refresh_token: refresh,
        scope: file,
        expires_in: 3600,
      })
    }
    if (body.get('grant_type') === 'refresh_token') {
      expect(body.get('refresh_token') === refresh).toBe(true)
      return Response.json({ access_token: access, refresh_token: rotated, expires_in: 3600 })
    }
    throw Error('pedido inválido')
  })
  vi.stubGlobal('fetch', provider)
  const url = new URL(await authorize(account, false))
  const params = url.searchParams
  expect(url.origin).toBe('https://accounts.google.com')
  expect(params.get('scope')).toBe(file)
  expect(params.get('code_challenge_method')).toBe('S256')
  expect(params.get('access_type')).toBe('offline')
  expect(params.has('client_secret')).toBe(false)
  expect(jar.get(stateCookie)?.options).toMatchObject({
    maxAge: 600,
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
  })
  await finishConsent(account, callback(url))
  expect(jar.has(stateCookie)).toBe(false)
  expect(jar.get(driveCookie)?.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' })
  expect(jar.get(driveCookie)?.value.includes(refresh)).toBe(false)
  expect((await readGrant(account))?.broad).toBe(false)
  await expect(finishConsent(account, callback(url))).rejects.toMatchObject({ status: 403 })
  await expect(renew(randomUUID())).rejects.toMatchObject({ status: 401 })
  const response = await renew(account)
  expect(Object.keys(response).sort()).toEqual(['account', 'expires', 'token'])
  expect(response.token === access).toBe(true)
  expect(response.expires - Date.now()).toBeGreaterThan(3500000)
  expect((await readGrant(account))?.refresh === rotated).toBe(true)
  await disconnect(account)
  expect(jar.size).toBe(0)
  expect(provider).toHaveBeenCalledTimes(3)
})
it('solicita leitura ampla apenas por escolha explícita e confere o escopo efetivamente concedido', async () => {
  for (const granted of [file, file + ' ' + read]) {
    const consent = new URL(await authorize(account, true))
    expect(consent.searchParams.get('scope')).toBe(file + ' ' + read)
    vi.stubGlobal('fetch', async () =>
      Response.json({
        scope: granted,
        access_token: randomUUID(),
        refresh_token: randomUUID(),
        expires_in: 3600,
      }),
    )
    await finishConsent(account, callback(consent))
    expect((await readGrant(account))?.broad).toBe(granted.endsWith(read))
  }
})
it('mantém a autorização anterior se houver cancelamento ou resposta sem renovação', async () => {
  const consent = async () => callback(new URL(await authorize(account, false)))
  vi.stubGlobal('fetch', async () =>
    Response.json({
      scope: file,
      access_token: randomUUID(),
      refresh_token: randomUUID(),
      expires_in: 3600,
    }),
  )
  await finishConsent(account, await consent())
  const before = jar.get(driveCookie)?.value
  const cancelled = await consent()
  cancelled.searchParams.delete('code')
  cancelled.searchParams.set('error', 'access_denied')
  await expect(finishConsent(account, cancelled)).rejects.toMatchObject({ status: 403 })
  vi.stubGlobal('fetch', async () =>
    Response.json({ scope: file, access_token: randomUUID(), expires_in: 3600 }),
  )
  await expect(finishConsent(account, await consent())).rejects.toMatchObject({ status: 403 })
  expect(jar.get(driveCookie)?.value === before).toBe(true)
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
  await expect(renew(account)).rejects.toMatchObject({ status: 503 })
  await expect(disconnect(account)).rejects.toMatchObject({ status: 503 })
  expect(jar.get(driveCookie)?.value === before).toBe(true)
})
it('não solicita uma conexão sem configuração ou com consentimento de outro titular', async () => {
  const other = callback(new URL(await authorize(randomUUID(), false)))
  await expect(finishConsent(account, other)).rejects.toMatchObject({ status: 403 })
  expect(fetch).not.toHaveBeenCalled()
  vi.stubEnv('GOOGLE_CLIENT_ID', '')
  await expect(authorize(account, false)).rejects.toMatchObject({ status: 503 })
  expect(jar.size).toBe(0)
})
