import { beforeAll, afterAll, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { type Change, singleton } from '@/core/model'
import type { SyncResult } from '@/data/sync'
const db = new PGlite()
const id = (n: number) => '00000000-1234-4000-a000-' + String(n).padStart(12, '0')
const owner = id(900),
  other = id(901)
const get = async (sql: string) => (await db.query(sql)).rows
async function asUser(uid?: string) {
  await db.exec(
    'reset role;set role ' +
      (uid ? 'authenticated' : 'anon') +
      "; set request.jwt.claim.sub = '" +
      (uid || '') +
      "';",
  )
}
const invoke = async (batch: Change[], cursor = 0) =>
  (
    await db.query<{ response: SyncResult }>('select public.mycasts_sync($1::jsonb,$2) as response', [
      JSON.stringify(batch),
      cursor,
    ])
  ).rows[0].response
const op = (kind: Change['kind'], n: number, fields: object = {}, changed = 1, revision = 0): Change => {
  const key = n ? id(n) : singleton
  return { kind, id: key, data: { id: key, ...fields } as Change['data'], changed, revision }
}
const episode = (n: number, pod = 1) =>
  op('episodes', n, {
    podcastId: id(pod),
    title: 'Livro',
    duration: 1000,
    file: { provider: 'drive', key: 'ep' + n },
  })
const progress = (
  timestamp: number,
  sequence: number,
  position: number,
  action = 'tick',
  session = 32,
  started = 2,
  revision = 0,
) =>
  op(
    'progress',
    2,
    { position, sequence, started, action, session: id(session), completed: false },
    timestamp,
    revision,
  )
beforeAll(async () => {
  await db.exec(readFileSync('tests/database/setup.sql', 'utf8'))
  for (const f of readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
  await db.exec(
    "insert into auth.users values ('" +
      owner +
      "'),('" +
      other +
      "');insert into mycasts_private.owner(user_id) values ('" +
      owner +
      "');",
  )
  await db.exec(
    "insert into public.podcasts(owner_id,id,payload,client_ms) values ('" +
      other +
      "','" +
      id(333) +
      "',jsonb_build_object('id','" +
      id(333) +
      "','name','Terceiro'),1);",
  )
}, 30000)
afterAll(async () => db.close())
it('ativa RLS e restringe grants em todas as tabelas públicas, inclusive com concessões padrão inseguras', async () => {
  const list = await get(
    "select relname,relrowsecurity as rls,has_table_privilege('anon',oid,'select,insert,update,delete') as exposed,has_table_privilege('authenticated',oid,'delete') as del from pg_class where relnamespace='public'::regnamespace and relkind='r'",
  )
  expect(list.length).toBe(9)
  list.forEach((row) => expect(row).toMatchObject({ rls: true, exposed: false, del: false }))
  await asUser()
  await expect(get('select * from public.mycasts_changes')).rejects.toThrow(/permission denied/i)
  await expect(invoke([])).rejects.toThrow(/permission denied/i)
})
it('recusa contas fora da lista até para registros com o próprio UID, sem elevação de privilégio', async () => {
  await asUser(other)
  expect(await get('select * from public.podcasts')).toEqual([])
  await expect(invoke([])).rejects.toThrow(/forbidden/)
  await expect(get('select * from mycasts_private.owner')).rejects.toThrow(/permission denied/i)
  await expect(
    db.exec('insert into public.podcasts(id,client_ms) values(gen_random_uuid(),10)'),
  ).rejects.toThrow(/row.level security/i)
  await expect(
    db.exec("insert into mycasts_private.owner(user_id) values('" + other + "')"),
  ).rejects.toThrow(/permission denied/i)
})
it('aplica apenas registros do titular, com todas as associações e paginação incremental', async () => {
  await asUser(owner)
  const data = [
    op('podcasts', 1, { name: 'Rádio' }),
    episode(2),
    progress(3, 1, 200),
    op('playlists', 4, { items: [id(2)] }),
    op('queue', 0, { items: [id(2)], current: id(2) }),
    op('sessions', 5, { episodeId: id(2), elapsed: 125, started: 500 }),
    op('bookmarks', 6, { episodeId: id(2), position: 500 }),
    op('feeds', 7, { podcastId: id(1), url: 'https://example.org/feed' }),
    op('settings', 0, { speed: 1 }),
  ]
  const x = await invoke(data)
  expect(x.rows.map((r) => r.kind)).toEqual(data.map((r) => r.kind))
  expect(x.accepted).toHaveLength(9)
  expect((await invoke([], x.rows.at(-1)!.revision)).rows).toHaveLength(0)
  expect(await get('select name from public.podcasts')).toEqual([{ name: 'Rádio' }])
  expect(await get('select ordinal from mycasts_private.members')).toHaveLength(2)
})
it('protege referências cruzadas e desfaz o lote inteiro em caso de falha', async () => {
  await asUser(owner)
  await expect(invoke([episode(10), episode(12, 333)])).rejects.toThrow(/foreign key/i)
  expect(await get('select * from public.episodes')).toHaveLength(1)
  await expect(invoke([op('playlists', 11, { items: [id(333)] })])).rejects.toThrow(/foreign key/i)
  await expect(db.exec("update public.episodes set owner_id='" + other + "'")).rejects.toThrow()
  await expect(db.exec('delete from public.podcasts')).rejects.toThrow()
  await expect(
    invoke([
      op('episodes', 14, {
        podcastId: id(1),
        title: 'Repetido',
        file: { provider: 'drive', key: 'ep2' },
      }),
    ]),
  ).rejects.toThrow(/unique/)
  await expect(
    invoke([
      op('episodes', 15, { podcastId: id(1), title: 'Demo', file: { provider: 'demo', key: 'ep3' } }),
    ]),
  ).rejects.toThrow(/check/)
})
it('rejeita atrasos e reconhece a versão correta mesmo em reenvio idempotente', async () => {
  await asUser(owner)
  const incoming = progress(4, 2, 900)
  const a = (await invoke([incoming])).accepted[0]
  expect((await invoke([incoming])).accepted[0].revision).toBe(a.revision)
  expect((await invoke([progress(8, 1, 100)])).accepted[0].data).toMatchObject({ position: 900 })
  expect((await invoke([progress(10, 1, 100, 'restart', 33, 10)])).accepted[0].data).toMatchObject({
    position: 100,
  })
  expect((await invoke([progress(12, 3, 905)])).accepted[0].data).toMatchObject({ position: 100 })
  const tombstone = { ...op('bookmarks', 6, {}, 30), data: null }
  expect((await invoke([tombstone])).accepted[0].data).toBeNull()
})
it('pagina sem pular revisões', async () => {
  await asUser(owner)
  const last = (await invoke([])).rows.at(-1)!.revision
  for (let block = 0; block < 2; block++)
    await invoke(Array.from({ length: 80 }, (_, n) => episode(500 + block * 80 + n)))
  const first = await invoke([], last)
  expect(first.more).toBe(true)
  expect((await invoke([], first.rows.at(-1)!.revision)).rows).toHaveLength(10)
})
