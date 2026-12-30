import { cookies } from 'next/headers'
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { HTTPError, origin } from './auth'
export const driveCookie = 'mc-drive'
export const stateCookie = 'mc-consent'
const driveScope = 'https://www.googleapis.com/auth/drive.file'
const readScope = 'https://www.googleapis.com/auth/drive.readonly'
type Consent = { owner: string; state: string; verifier: string; expires: number; broad: boolean }
type DriveGrant = { owner: string; refresh: string; broad: boolean; expires: number }
const secret = () => Buffer.from(process.env.DRIVE_COOKIE_SECRET || '', 'base64url')
export function configured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && secret().length === 32,
  )
}
const options = (maxAge: number) => ({
  maxAge,
  httpOnly: true,
  secure: origin().startsWith('https:'),
  sameSite: 'lax' as const,
  path: '/',
})
export function seal(v: unknown, context: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(v), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64url')
}
export function unseal<T extends { owner: string; expires: number }>(
  text: string | undefined,
  context: string,
  account: string,
): T | undefined {
  if (!text || !account) return
  try {
    const raw = Buffer.from(text, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', secret(), raw.subarray(0, 12))
    decipher.setAAD(Buffer.from(context))
    decipher.setAuthTag(raw.subarray(-16))
    const value = JSON.parse(
      Buffer.concat([decipher.update(raw.subarray(12, -16)), decipher.final()]).toString('utf8'),
    ) as T
    if (value.expires > Date.now() && value.owner === account) return value
  } catch {}
}
export async function readGrant(account: string) {
  return unseal<DriveGrant>((await cookies()).get(driveCookie)?.value, driveCookie, account)
}
const redirect = () => origin() + '/api/drive/callback'
export async function authorize(account: string, broad: boolean) {
  if (!configured()) throw new HTTPError(503)
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(64).toString('base64url')
  const consent: Consent = { owner: account, state, verifier, broad, expires: Date.now() + 600000 }
  const jar = await cookies()
  jar.set(stateCookie, seal(consent, stateCookie), options(600))
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirect(),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent select_account',
    scope: broad ? driveScope + ' ' + readScope : driveScope,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  })
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString()
}
type Token = { access_token: string; refresh_token?: string; expires_in: number; scope?: string }
async function exchange(payload: Record<string, string>) {
  if (!configured()) throw new HTTPError(503)
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      ...payload,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  if (!r.ok) throw new HTTPError(r.status >= 500 ? 503 : 401)
  const token: Token = await r.json()
  if (!token.access_token) throw new HTTPError(401)
  return token
}
async function save(g: DriveGrant) {
  const jar = await cookies()
  jar.set(driveCookie, seal(g, driveCookie), options(Math.ceil((g.expires - Date.now()) / 1000)))
}
export async function finishConsent(account: string, url: URL) {
  const jar = await cookies()
  const saved = unseal<Consent>(jar.get(stateCookie)?.value, stateCookie, account)
  jar.delete(stateCookie)
  const code = url.searchParams.get('code')
  if (!saved || saved.state !== url.searchParams.get('state') || !code) throw new HTTPError(403)
  const result = await exchange({
    code,
    code_verifier: saved.verifier,
    redirect_uri: redirect(),
    grant_type: 'authorization_code',
  })
  const scopes = result.scope?.split(' ') ?? []
  if (!result.refresh_token || !scopes.includes(driveScope)) throw new HTTPError(403)
  await save({
    owner: account,
    broad: saved.broad && scopes.includes(readScope),
    refresh: result.refresh_token,
    expires: Date.now() + 180 * 86400000,
  })
}
export async function renew(account: string) {
  const g = await readGrant(account)
  if (!g) throw new HTTPError(401)
  const t = await exchange({ refresh_token: g.refresh, grant_type: 'refresh_token' })
  if (t.refresh_token) await save({ ...g, refresh: t.refresh_token })
  return { token: t.access_token, account, expires: Date.now() + t.expires_in * 1000 }
}
export async function disconnect(account: string) {
  const g = await readGrant(account)
  if (g) {
    const response = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      body: new URLSearchParams({ token: g.refresh }),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok && response.status !== 400) throw new HTTPError(503)
  }
  const jar = await cookies()
  jar.delete(driveCookie)
  jar.delete(stateCookie)
}
