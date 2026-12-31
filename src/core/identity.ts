import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export const digest = (s: string) => bytesToHex(sha256(new TextEncoder().encode(s)))

// A stable UUIDv8 per source keeps the same episode ID when two devices import one file.
export function sourceId(namespace: string, key: string) {
  const h = digest(JSON.stringify([namespace, key]))
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '8' + h.slice(13, 16),
    '8' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-')
}
