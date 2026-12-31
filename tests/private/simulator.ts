import type { BrowserContext } from '@playwright/test'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { type Change, type Episode, type Podcast, defaultQueue } from '../../src/core/model'
import { readRange } from '../../src/media/range'
import { syncSchema } from '../../src/core/schema'
import type { SyncResult } from '../../src/data/sync'
// All data stays in this local, ephemeral PostgreSQL. The endpoints used for real accounts are intercepted in the test context only.
const id = (n: number) => '13370000-0000-4000-8000-' + String(n).padStart(12, '0')
export const fakeOwner = id(1)
const frame = readFileSync('fixtures/audio/serra.mp3')
const total = 43200000
function getBytes(start: number, end: number) {
  const block = Buffer.alloc(end - start + 1)
  for (let i = start; i <= end;) {
    const from = i % frame.length
    const n = Math.min(end + 1 - i, frame.length - from)
    frame.copy(block, i - start, from, from + n)
    i += n
  }
  return block
}
function hash() {
  const digest = createHash('sha256')
  for (let i = 0; i < total; i += frame.length)
    digest.update(frame.subarray(0, Math.min(total - i, frame.length)))
  return digest.digest('hex')
}
const sha = hash()
export const show: Podcast = {
  id: id(2),
  name: 'Vento na serra',
  author: 'Estúdio de exemplo',
  description: 'Um passeio pela montanha.',
  category: 'Natureza',
  added: 1,
}
export const episode: Episode = {
  id: id(3),
  podcastId: show.id,
  title: 'Trilha até o mirante',
  description: 'Gravação de teste',
  duration: 7200000,
  added: 2,
  published: '2013-07-07',
  file: {
    provider: 'drive',
    key: 'sample_mp3',
    version: 'revision_a',
    mime: 'audio/mpeg',
    size: total,
    name: 'serra.mp3',
    checksum: 'sha256:' + sha,
  },
}
export class LocalLibrary {
  db = new PGlite()
  failSync = false
  requests = 0
  refresh = 0
  batches = 0
  rejected = 0
  deniedOnce = false
  mediaStatus = 0
  changedVersion = false
  cutAt = 0
  blocked = false
  successfulRanges: number[] = []
  errors: string[] = []
  async start(populate = true) {
    await this.db.exec(readFileSync('tests/database/setup.sql', 'utf8'))
    for (const local of readdirSync('supabase/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort())
      await this.db.exec(readFileSync('supabase/migrations/' + local, 'utf8'))
    await this.db.exec(
      "insert into auth.users values ('" +
        fakeOwner +
        "');insert into mycasts_private.owner(user_id) values ('" +
        fakeOwner +
        "');set role authenticated;set request.jwt.claim.sub='" +
        fakeOwner +
        "'",
    )
    if (populate) {
      const q = { ...defaultQueue, current: episode.id }
      await this.exchange(
        [
          { kind: 'podcasts', data: show, id: show.id, changed: 1, revision: 0 },
          { kind: 'episodes', data: episode, id: episode.id, changed: 2, revision: 0 },
          { kind: 'queue', id: q.id, data: q, changed: 3, revision: 0 },
        ],
        0,
      )
    }
  }
  async exchange(batch: Change[], cursor: number) {
    const response = await this.db.query<{ v: SyncResult }>(
      'select public.mycasts_sync($1::jsonb,$2) as v',
      [JSON.stringify(batch), cursor],
    )
    return response.rows[0].v
  }
  async position() {
    const out = await this.db.query<{ position_ms: string }>(
      'select position_ms from public.playback_progress where id=$1',
      [episode.id],
    )
    return Number(out.rows[0]?.position_ms || 0)
  }
  async wire(context: BrowserContext) {
    await context.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (url.hostname === '127.0.0.1') {
        if (url.pathname === '/api/session')
          return route.fulfill({
            json: {
              id: fakeOwner,
              email: 'teste@example.org',
              name: 'Conta de teste',
              drive: true,
              driveReady: true,
            },
          })
        if (url.pathname === '/api/sync') {
          this.batches++
          if (this.failSync) return route.fulfill({ status: 503, json: {} })
          const input = syncSchema.safeParse(req.postDataJSON())
          if (!input.success) {
            this.errors.push('formato')
            return route.fulfill({ status: 400, json: {} })
          }
          try {
            return route.fulfill({ json: await this.exchange(input.data.batch, input.data.cursor) })
          } catch (e) {
            this.errors.push(e instanceof Error ? e.name : 'Banco')
            return route.fulfill({ status: 422, json: {} })
          }
        }
        if (url.pathname === '/api/drive/token') {
          this.refresh++
          return route.fulfill({
            json: {
              token: 'somente-teste-' + this.refresh,
              account: fakeOwner,
              expires: Date.now() + 3600000,
            },
          })
        }
        if (url.pathname.startsWith('/api/rss/')) return route.fulfill({ status: 422, json: {} })
        return route.continue()
      }
      if (url.hostname !== 'www.googleapis.com') return route.abort()
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization,range',
        'Access-Control-Expose-Headers': 'Content-Range,Content-Length',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
      if (!url.pathname.endsWith('/' + episode.file.key) || req.method() !== 'GET') {
        this.errors.push('Drive')
        return route.fulfill({ headers, status: 403 })
      }
      if (!req.headers()['authorization']) return route.fulfill({ headers, status: 401 })
      if (this.deniedOnce) {
        this.deniedOnce = false
        this.rejected++
        return route.fulfill({ headers, status: 401 })
      }
      if (this.mediaStatus) return route.fulfill({ headers, status: this.mediaStatus })
      if (!url.searchParams.has('alt'))
        return route.fulfill({
          headers,
          json: {
            size: String(total),
            headRevisionId: this.changedVersion ? 'revision_b' : episode.file.version,
            sha256Checksum: sha,
            trashed: false,
          },
        })
      const interval = readRange(req.headers()['range'] || null, total)
      if (!interval || interval.end - interval.start + 1 > 524288)
        return route.fulfill({ headers, status: 416 })
      this.requests++
      const { start, end } = interval
      if (this.cutAt && this.requests === this.cutAt) {
        this.blocked = true
        await context.setOffline(true)
      }
      if (this.blocked) return route.abort('internetdisconnected')
      this.successfulRanges.push(start)
      return route.fulfill({
        status: 206,
        headers: {
          ...headers,
          'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
          'Content-Type': 'audio/mpeg',
        },
        body: getBytes(start, end),
      })
    })
  }
}
