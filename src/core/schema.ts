import { z } from 'zod'
import { singleton, type Kind, type Entities, type Change } from './model'

// Browser validators must never probe dynamic code execution under the production CSP.
if (typeof window !== 'undefined') z.config({ jitless: true })

const id = z.uuid()
const time = z.int().nonnegative().max(8640000000000000)
const text = (limit = 50000) =>
  z
    .string()
    .max(limit)
    .refine((s) => !s.includes('\u0000'))
const name = (limit = 1000) => text(limit).refine((s) => s.trim().length > 0)
const url = text(4096).refine((s) => {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.includes('.')
  } catch {
    return false
  }
})
const art = text(165000)
  .refine(
    (s) =>
      /^data:image\/(?:jpeg|webp|png);base64,[\w+/]+=*$/.test(s) || /^\/demo\/[a-z]+-800\.webp$/.test(s),
  )
  .optional()
const speed = z.number().min(0.25).max(4)
const active = z.boolean()
const list = z
  .array(id)
  .max(50000)
  .refine((xs) => new Set(xs).size === xs.length)
const file = z
  .strictObject({
    provider: z.enum(['drive', 'demo', 'local', 'rss']),
    key: name(4096),
    version: name(1000),
    size: z.int().positive(),
    mime: z.string().regex(/^(?:audio\/[\w.+-]+|application\/(?:octet-stream|ogg))$/),
    name: name(4000),
    originalName: text(4000).optional(),
    checksum: text(512).optional(),
    revision: text(512).optional(),
    parent: text(512).optional(),
    missing: active.optional(),
    codec: text(400).optional(),
    bitrate: time.optional(),
    sampleRate: time.optional(),
    adtsSamples: z.int().positive().max(8640000000000).optional(),
    source: text(512).optional(),
    artist: text(2000).optional(),
    album: text(2000).optional(),
    genre: text(2000).optional(),
  })
  .refine((f) =>
    f.provider === 'rss'
      ? url.safeParse(f.key).success
      : f.provider === 'drive'
        ? /^[\w-]{1,256}$/.test(f.key)
        : true,
  )
const schemas = {
  podcasts: z.strictObject({
    id,
    name: name(),
    author: text(2000),
    category: text(500),
    description: text(),
    artwork: art,
    added: time,
    favorite: active.optional(),
    archived: active.optional(),
    speed: speed.optional(),
    gaps: z.array(text(120)).max(10000).optional(),
  }),
  feeds: z.strictObject({
    id,
    podcastId: id,
    url,
    refreshed: time,
    automatic: active,
    seen: z
      .array(z.string().regex(/^[0-9a-f]{24}$/))
      .max(1500)
      .optional(),
  }),
  episodes: z.strictObject({
    id,
    podcastId: id,
    title: name(1400),
    description: text(),
    number: text(80).optional(),
    season: text(80).optional(),
    published: z.iso.date().optional(),
    year: z.int().min(1000).max(9999).optional(),
    duration: time,
    added: time,
    favorite: active.optional(),
    artwork: art,
    file,
    enclosure: url.optional(),
    guid: name(4096).optional(),
    feedId: id.optional(),
  }),
  progress: z.strictObject({
    id,
    position: time,
    duration: time,
    completed: active,
    speed,
    session: id,
    at: time,
    action: z.enum(['play', 'pause', 'seek', 'tick', 'restart', 'finish', 'manual']),
    sequence: time,
    started: time,
  }),
  sessions: z.strictObject({
    from: time.optional(),
    completed: active.optional(),
    bins: z
      .array(z.strictObject({ at: time, elapsed: time, consumed: time, saved: time }))
      .max(1000)
      .optional(),
    id,
    episodeId: id,
    session: id,
    started: time,
    ended: time,
    elapsed: time,
    consumed: time,
    position: time,
  }),
  playlists: z.strictObject({ id, name: name(), items: list, added: time, artwork: art }),
  bookmarks: z.strictObject({
    id,
    episodeId: id,
    position: time,
    title: name(500),
    note: text(6000),
    added: time,
  }),
  queue: z.strictObject({
    id: z.literal(singleton),
    items: list,
    past: z.array(id).max(100),
    current: id.optional(),
    repeat: active,
  }),
  settings: z.strictObject({
    id: z.literal(singleton),
    speed,
    back: z.int().min(1).max(600),
    forward: z.int().min(1).max(600),
    autoNext: active,
    rewind: z.int().min(0).max(120),
    finish: z.number().min(1).max(100),
    theme: z.enum(['light', 'dark', 'system']),
    view: z.enum(['grid', 'list', 'table']),
    history: active,
    searches: active,
  }),
} satisfies { [K in Kind]: z.ZodType<Entities[K]> }
export const kinds = Object.keys(schemas) as Kind[]
export function validEntity(kind: Kind, value: unknown, expectedId: string, demo: boolean) {
  const result = schemas[kind].safeParse(value)
  if (!result.success || result.data.id !== expectedId) return false
  const o = result.data
  if (!demo && 'artwork' in o && o.artwork?.startsWith('/demo/')) return false
  if ('file' in o) {
    const f = o.file
    if (demo !== ['demo', 'local'].includes(f.provider)) return false
    if (f.provider === 'rss' && o.enclosure && o.enclosure !== f.key) return false
  }
  return true
}
const envelope = z.strictObject({
  id,
  kind: z.enum(kinds),
  changed: time.positive(),
  revision: time,
  data: z.unknown(),
})
export function validChange(input: unknown): input is Change {
  const parsed = envelope.safeParse(input)
  if (!parsed.success) return false
  const { kind, id, data } = parsed.data
  if ((kind === 'queue' || kind === 'settings') && id !== singleton) return false
  return data === null || validEntity(kind, data, id, false)
}
export const syncSchema = z.strictObject({
  cursor: time,
  batch: z.array(z.custom<Change>(validChange)).max(100),
})
