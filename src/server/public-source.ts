import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { HTTPError } from './auth'
import { CHUNK, type Interval } from '@/media/range'

// Remote feeds are untrusted even when submitted by the authenticated owner.
export function publicAddress(address: string) {
  if (!ipaddr.isValid(address)) return false
  const ip = ipaddr.parse(address)
  if (ip.range() !== 'unicast') return false
  if (ip.kind() === 'ipv6') {
    const first = ip.toByteArray()[0]
    return first >= 0x20 && first <= 0x3f
  }
  return true
}
export function remoteAddress(raw: string, base?: URL) {
  if (!raw || raw.length > 4096 || /[\x00-\x1F\x7F\\]/.test(raw)) throw new HTTPError(422)
  let url: URL
  try {
    url = new URL(raw, base)
  } catch {
    throw new HTTPError(422)
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !host.includes('.') ||
    isIP(host.replace(/^\[|\]$/g, '')) ||
    !/^[\da-z.-]+$/.test(host) ||
    host.length > 253 ||
    /(?:^|\.)(?:localhost|invalid|test|example|local|internal|home|lan|onion|home\.arpa)$/i.test(host)
  )
    throw new HTTPError(422)
  url.hash = ''
  return url
}
type Address = { address: string; family: number }
type Resolve = (host: string) => Promise<Address[]>
export async function resolvePublic(
  host: string,
  resolve: Resolve = (host) => lookup(host, { all: true, verbatim: true }),
) {
  const list = await resolve(host)
  if (!list.length || list.some((x) => !publicAddress(x.address))) throw new HTTPError(422)
  return list.find((x) => x.family === 4) || list[0]
}
export type RemotePart = {
  bytes: Buffer
  type: string
  range?: string
  status: number
  location?: string
  etag?: string
  modified?: string
}
type Options = { range?: Interval; signal: AbortSignal; max: number }
async function readPublic(url: URL, { range, signal, max }: Options): Promise<RemotePart> {
  const chosen = await resolvePublic(url.hostname)
  signal.throwIfAborted()
  // Pin the already checked address, keep the hostname for SNI and certificate validation.
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        agent: false,
        signal,
        family: chosen.family,
        servername: url.hostname,
        lookup: (_host, _options, done) => done(null, chosen.address, chosen.family),
        headers: {
          Accept: range
            ? 'audio/*, application/octet-stream'
            : 'application/rss+xml, application/xml, text/xml, */*;q=0.1',
          'User-Agent': 'MyCasts/1.0',
          'Accept-Encoding': 'identity',
          ...(range ? { Range: 'bytes=' + range.start + '-' + range.end } : {}),
        },
      },
      (res) => {
        const status = res.statusCode || 0
        const stop = (code: number) => {
          reject(new HTTPError(code))
          res.destroy()
        }
        const type = (res.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
        if (status >= 300 && status < 400) {
          resolve({ bytes: Buffer.alloc(0), status, type, location: res.headers.location })
          res.destroy()
          return
        }
        if (status !== 200 && status !== 206) {
          stop(status === 429 ? 429 : status === 404 ? 404 : 422)
          return
        }
        if (range && status !== 206) {
          stop(416)
          return
        }
        if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') {
          stop(422)
          return
        }
        if (Number(res.headers['content-length'] || 0) > max) {
          stop(413)
          return
        }
        let received = 0
        const chunks: Buffer[] = []
        res.on('data', (part: Buffer) => {
          received += part.length
          if (received > max) {
            stop(413)
            return
          }
          chunks.push(part)
        })
        res.on('error', () => reject(new HTTPError(502)))
        res.on('end', () => {
          if (!res.complete || received < 1 || received > max) {
            stop(422)
            return
          }
          resolve({
            bytes: Buffer.concat(chunks, received),
            status,
            type,
            range: res.headers['content-range'],
            etag: res.headers.etag,
            modified: res.headers['last-modified'],
          })
        })
      },
    )
    req.on('error', () => reject(new HTTPError(502)))
    req.end()
  })
}
export async function fetchPublic(
  raw: string,
  range?: Interval,
  signal?: AbortSignal,
  fetchPart = readPublic,
) {
  let url = remoteAddress(raw)
  const timeout = AbortSignal.timeout(18000)
  const abort = signal ? AbortSignal.any([signal, timeout]) : timeout
  const max = range ? range.end - range.start + 1 : 2 * 1024 ** 2
  if (
    range &&
    (!Number.isSafeInteger(range.start) ||
      !Number.isSafeInteger(range.end) ||
      range.start < 0 ||
      max > CHUNK ||
      max <= 0)
  )
    throw new HTTPError(416)
  for (let i = 0; i <= 3; i++) {
    abort.throwIfAborted()
    const part = await fetchPart(url, { signal: abort, max, range })
    if (part.status >= 300 && part.status < 400) {
      if (!part.location || ![301, 302, 303, 307, 308].includes(part.status) || i === 3)
        throw new HTTPError(422)
      url = remoteAddress(part.location, url)
      continue
    }
    if (part.bytes.byteLength > max) throw new HTTPError(413)
    return { ...part, resolved: url.href }
  }
  throw new HTTPError(422)
}
export function validateAudio(part: RemotePart, start: number, end: number) {
  const match = part.range?.match(/^bytes (\d+)-(\d+)\/(\d+)$/i)
  if (
    part.status !== 206 ||
    !match ||
    Number(match[1]) !== start ||
    Number(match[2]) !== end ||
    part.bytes.length !== end - start + 1
  )
    throw new HTTPError(416)
  const size = Number(match[3])
  if (
    !Number.isSafeInteger(size) ||
    size <= end ||
    !/^audio\/[\w.+-]+$|^application\/(?:octet-stream|ogg)$/.test(part.type)
  )
    throw new HTTPError(422)
  return size
}
