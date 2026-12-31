import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
export const mediaVersion = (key: string) =>
  bytesToHex(sha256(new TextEncoder().encode(key))).slice(0, 32)
export const CHUNK = 512 * 1024
export type Interval = { start: number; end: number }
export function readRange(header: string | null, total: number): Interval | null {
  if (!Number.isSafeInteger(total) || total <= 0) return null
  if (header === null) return { start: 0, end: total - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end ? { start, end } : null
}
export function rangeHeaders(total: number, r: Interval, partial: boolean, mime: string) {
  const h = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': mime,
    'Content-Length': String(r.end - r.start + 1),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  if (partial) h.set('Content-Range', 'bytes ' + r.start + '-' + r.end + '/' + total)
  return h
}
// Send both forms so browsers without filename* support still retain the extension.
export function attachmentHeader(name: string) {
  const clean = name.replace(/[\p{Cc}<>:"/\\|?*]/gu, '-').trim() || 'MyCasts'
  const ascii = clean
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9 ._()+-]/g, '_')
  const utf8 = encodeURIComponent(clean).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16))
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`
}
export const badRange = (total: number) =>
  new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } })
export const blockRange = (index: number, total: number) => ({
  start: index * CHUNK,
  end: Math.min(total, (index + 1) * CHUNK) - 1,
})
export const blockSize = (index: number, total: number) => Math.min(CHUNK, total - index * CHUNK)
export function matchesRange(h: string | null, r: Interval, size: number) {
  return h === 'bytes ' + r.start + '-' + r.end + '/' + size
}
