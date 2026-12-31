import { contentVersion, type DriveFile } from '@/drive/files'
import type { AudioFile } from '@/core/model'
import { DEMO } from '@/core/model'
import { UserError } from '@/core/format'
import { matchesRange, type Interval } from './range'
export class TransportError extends UserError {
  constructor(
    public status: number,
    message?: string,
  ) {
    super(
      message ||
        (
          {
            401: 'Autorização expirada. Reconecte o Google Drive.',
            403: 'O Drive recusou o acesso. Confira as permissões e a cota.',
            404: 'O arquivo não está mais disponível. Os dados do episódio foram preservados.',
            409: 'O original mudou. Sincronize a biblioteca antes de continuar.',
            415: 'O navegador não conseguiu reproduzir este áudio. Confira o formato ou tente outro navegador.',
            416: 'Trecho indisponível. Verifique a versão do arquivo.',
            424: 'Este servidor RSS não permitiu o acesso direto. Confira o feed ou use uma cópia autorizada no Drive.',
            429: 'Cota de acesso atingida. Tente novamente em alguns minutos.',
            507: 'Espaço insuficiente para concluir o download.',
          } as Record<number, string>
        )[status] ||
        'Conexão interrompida. Verifique sua internet e tente novamente.',
    )
  }
}
type Grant = { token: string; expires: number; account: string }
let grant: Grant | undefined, refreshing: Promise<Grant> | undefined
let generation = 0
export function clearGrant() {
  generation++
  checked.clear()
  endpoints.clear()
  grant = undefined
  refreshing = undefined
}
export async function driveToken(account: string, force = false): Promise<string> {
  if (DEMO) throw new TransportError(403)
  if (!force && grant?.account === account && grant.expires > Date.now() + 60_000) return grant.token
  const attempt = generation
  refreshing ??= fetch('/api/drive/token', {
    method: 'POST',
    headers: { 'X-MyCasts': '1' },
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(15000),
  })
    .then(async (r) => {
      if (!r.ok) throw new TransportError(r.status)
      return (await r.json()) as Grant
    })
    .finally(() => {
      if (attempt === generation) refreshing = undefined
    })
  const value = await refreshing
  if (attempt !== generation || !value.token || account !== value.account) throw new TransportError(401)
  grant = value
  return value.token
}
const driveOrigin = 'https://www.googleapis.com'
export async function driveRequest(
  account: string,
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const url = new URL(path, driveOrigin)
  if (url.origin !== driveOrigin || !/^\/(upload\/)?drive\/v3\//.test(url.pathname))
    throw new TransportError(403)
  const headers = new Headers(init.headers)
  headers.set('Authorization', 'Bearer ' + (await driveToken(account)))
  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  })
  if (res.status === 401 && retry) {
    await res.body?.cancel()
    await driveToken(account, true)
    return driveRequest(account, path, init, false) as Promise<Response>
  }
  return res
}
export interface StorageProvider {
  read: (file: AudioFile, range: Interval, signal: AbortSignal) => Promise<Response>
}
const checked = new Map<string, number>()
// Versions are identifiers for the cache. Ordinary heads aren't downloadable as archived revisions.
async function checkCurrent(account: string, file: AudioFile, signal: AbortSignal) {
  const key = account + '|' + file.key + '|' + file.version
  if ((checked.get(key) ?? 0) > Date.now()) return
  const result = await driveRequest(
    account,
    '/drive/v3/files/' +
      file.key +
      '?fields=size%2Cversion%2CheadRevisionId%2Cmd5Checksum%2Csha256Checksum%2Ctrashed&supportsAllDrives=true',
    { signal },
  )
  if (!result.ok) throw new TransportError(result.status)
  const meta: DriveFile = await result.json()
  if (meta.trashed) throw new TransportError(404)
  if (contentVersion(meta) !== file.version || Number(meta.size) !== file.size)
    throw new TransportError(409)
  if (checked.size > 80) checked.clear()
  checked.set(key, Date.now() + 60000)
}
// The Vercel build only resolves the public source. Audio goes directly to the browser.
const endpoints = new Map<string, { url: string; expires: number }>()
async function readFeed(account: string, file: AudioFile, range: Interval, signal: AbortSignal) {
  const key = JSON.stringify([account, file.key, file.version, file.size])
  const attempt = generation
  let target = endpoints.get(key)
  if (!target || target.expires <= Date.now()) {
    const res = await fetch('/api/rss/probe', {
      signal,
      cache: 'no-store',
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-MyCasts': '1' },
      body: JSON.stringify({ url: file.key }),
    })
    if (!res.ok) throw new TransportError(res.status)
    const data = await res.json()
    if (attempt !== generation) throw new TransportError(401)
    if (data.version !== file.version || data.size !== file.size) throw new TransportError(409)
    if (typeof data.resolved !== 'string') throw new TransportError(424)
    const url = new URL(data.resolved)
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !url.hostname.includes('.')
    )
      throw new TransportError(424)
    target = { url: url.href, expires: Date.now() + 60000 }
    if (endpoints.size >= 60) endpoints.clear()
    endpoints.set(key, target)
  }
  let response: Response
  try {
    response = await fetch(target.url, {
      signal,
      cache: 'no-store',
      method: 'GET',
      mode: 'cors',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      headers: { Range: 'bytes=' + range.start + '-' + range.end },
    })
  } catch {
    endpoints.delete(key)
    if (signal.aborted || (typeof navigator !== 'undefined' && navigator.onLine === false))
      throw new TransportError(503)
    throw new TransportError(424)
  }
  if (!response.ok) {
    endpoints.delete(key)
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel()
      throw new TransportError(424)
    }
    return response
  }
  if (
    response.status !== 206 ||
    !/^(audio\/[\w.+-]+|application\/(octet-stream|ogg))$/i.test(
      (response.headers.get('Content-Type') || '').split(';')[0].trim(),
    )
  ) {
    await response.body?.cancel()
    throw new TransportError(424)
  }
  return response
}
export function provider(
  account: string,
  directRSS = process.env.NEXT_PUBLIC_RSS_DIRECT === 'true',
): StorageProvider {
  return {
    async read(file, range, signal) {
      const init = {
        signal,
        headers: { Range: 'bytes=' + range.start + '-' + range.end },
        cache: 'no-store' as const,
      }
      if (file.provider === 'demo' && DEMO) return fetch('/api/sample?size=' + file.size, init)
      if (file.provider === 'drive' && !DEMO) {
        if (!/^[\w-]{1,256}$/.test(file.key)) throw new TransportError(404)
        await checkCurrent(account, file, signal)
        return driveRequest(
          account,
          '/drive/v3/files/' + file.key + '?alt=media&supportsAllDrives=true',
          init,
        )
      }
      if (file.provider === 'rss' && !DEMO) {
        if (directRSS) return readFeed(account, file, range, signal)
        return fetch('/api/rss/audio', {
          ...init,
          method: 'POST',
          headers: { ...init.headers, 'Content-Type': 'application/json', 'X-MyCasts': '1' },
          body: JSON.stringify({ url: file.key, version: file.version }),
        })
      }
      throw new TransportError(404)
    },
  }
}
export async function readRemote(
  storage: StorageProvider,
  file: AudioFile,
  r: Interval,
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  let failure = new TransportError(503)
  for (let i = 0; i < 3; i++) {
    try {
      const res = await storage.read(file, r, AbortSignal.timeout(30000))
      if (!res.ok) {
        await res.body?.cancel()
        throw new TransportError(res.status)
      }
      const full = r.start === 0 && r.end === file.size - 1
      const contentRange = res.headers.get('Content-Range')
      if (
        (res.status !== 206 && !(res.status === 200 && full)) ||
        (contentRange && !matchesRange(contentRange, r, file.size))
      ) {
        await res.body?.cancel()
        throw new TransportError(409)
      }
      const expected = r.end - r.start + 1
      const reader = res.body?.getReader()
      if (!reader) throw new TransportError(503)
      const block = new Uint8Array(expected)
      let written = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (written + value.length > block.length) {
          await reader.cancel()
          throw new TransportError(409)
        }
        block.set(value, written)
        written += value.length
      }
      if (written !== block.length) throw new TransportError(503)
      return block.buffer
    } catch (e) {
      failure = e instanceof TransportError ? e : new TransportError(503)
      if (
        (failure.status < 500 && failure.status !== 429) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      )
        throw failure
      if (i < 2) await wait((failure.status === 429 ? 1000 : 250) * 2 ** i)
    }
  }
  throw failure
}
