import { it, expect, afterEach, describe } from 'vitest'
import { LibraryDB, type LocalRow } from '@/data/db'
import { newer, done, startFrom, selectEpisode, enqueue, previousQueue } from '@/data/conflict'
import { exchange, apply, type Transport } from '@/data/sync'
import { defaultQueue, emptyLibrary, type Progress, type Change } from '@/core/model'
import { listened, failureState } from '@/media/engine'
import { demoLibrary } from '@/data/demo'
const db = new LibraryDB('phone'),
  desktop = new LibraryDB('desktop')
afterEach(async () => {
  for (const d of [db, desktop]) await Promise.all(d.tables.map((t) => t.clear()))
})
function change(at: number, position: number, opts: Partial<Progress> = {}, revision = 0): LocalRow {
  const data: Progress = {
    id: 'ep',
    at,
    position,
    session: 'one',
    started: 1,
    sequence: at,
    action: 'pause',
    duration: 7200000,
    completed: false,
    speed: 1,
    ...opts,
  }
  return { key: 'progress:ep', kind: 'progress', id: 'ep', data, changed: at, revision, pending: 1 }
}
describe('posição e sessão', () => {
  it('respeita o retrocesso intencional e rejeita eventos antigos', () => {
    expect(newer(change(12, 0, { action: 'restart' }), change(11, 1234))).toBe(true)
    expect(newer(change(12, 777, { sequence: 2 }), change(10, 55))).toBe(false)
    expect(
      newer(change(12, 777, { session: 'old', action: 'tick' }, 2), change(10, 55, { started: 5 }, 3)),
    ).toBe(false)
    expect(
      newer(change(12, 44, { session: 'new', action: 'seek' }, 2), change(10, 55, { started: 5 }, 3)),
    ).toBe(true)
  })
  it('só conclui na margem configurada e permite recuo automático', () => {
    expect(done(94999, 100000, 95)).toBe(false)
    expect(done(95000, 100000, 95)).toBe(true)
    expect(done(0, 0, 95)).toBe(false)
    expect(startFrom(change(1, 10000).data as Progress, 7)).toBe(3000)
    expect(startFrom(change(1, 7200000, { completed: true }).data as Progress, 5)).toBe(0)
  })
  it('retoma o trecho final depois de marcar o limiar de escuta e respeita uma conclusão explícita', () => {
    const p = change(1, 7000000, { completed: true }).data as Progress
    expect(startFrom(p, 0)).toBe(7000000)
    expect(startFrom({ ...p, action: 'finish' }, 0)).toBe(0)
    expect(startFrom({ ...p, action: 'manual' }, 0)).toBe(0)
  })
  it('não deixa uma aba antiga sobrescrever outra sessão depois de ver a nova revisão', () => {
    expect(
      newer(
        change(90, 12000, { session: 'old', action: 'pause' }, 4),
        change(21, 500, { session: 'new', started: 19 }, 4),
      ),
    ).toBe(false)
  })
  it('não soma pausas, saltos ou grandes saltos ao ouvir em 2×', () => {
    expect(listened(3000, 3000, 10000, 1).elapsed).toBe(0)
    expect(listened(3000, 33000, 300, 1).consumed).toBe(0)
    expect(listened(3000, 0, 250, 2).elapsed).toBe(0)
    expect(listened(3000, 5000, 1000, 2)).toEqual({ elapsed: 1000, consumed: 2000 })
  })
  it('distingue origem indisponível, expiração e falha de rede', () => {
    expect(failureState(401, true)).toBe('expired')
    expect(failureState(404, true)).toBe('unavailable')
    expect(failureState(503, false)).toBe('offline')
  })
  it('preserva fila, deslocamento e histórico sem repetição involuntária', () => {
    const q = selectEpisode(defaultQueue, 'a', ['b', 'c'])
    expect(enqueue(q, ['c', 'a', 'd'], true).items).toEqual(['c', 'd', 'b'])
    expect(previousQueue(selectEpisode(q, 'b'))).toEqual(q)
  })
})
it('sincroniza 42:37 → 58:12 entre duas bases e reconcilia após uma queda', async () => {
  let remote: Change | undefined
  const transport: Transport = async (batch, cursor) => {
    const accepted: Change[] = []
    for (const row of batch) {
      if (!remote || newer(row, remote)) remote = { ...row, revision: (remote?.revision ?? 0) + 1 }
      accepted.push(remote)
    }
    return { rows: remote && remote.revision > cursor ? [remote] : [], accepted, more: false }
  }
  const run = (d: LibraryDB, t = transport) => exchange(d, t, () => {}, new AbortController().signal)
  const position = async (d: LibraryDB) => ((await d.rows.get('progress:ep'))?.data as Progress).position
  await desktop.rows.put(change(1, 2557000))
  await run(desktop)
  await run(db)
  expect(await position(db)).toBe(2557000)
  await db.rows.put(change(2, 3492000, { session: 'phone', started: 2 }, 1))
  await expect(
    run(db, async () => {
      throw Error('offline')
    }),
  ).rejects.toThrow()
  expect((await db.rows.toArray())[0].pending).toBe(1)
  await run(db)
  await run(desktop)
  expect(await position(desktop)).toBe(3492000)
  await desktop.rows.put(change(4, 6000, { session: 'desktop', started: 4, action: 'restart' }, 2))
  await run(desktop)
  await run(db)
  expect(await position(db)).toBe(6000)
})
it('não perde edição durante o pedido, permite exclusão e mantém a demonstração isolada', async () => {
  await db.rows.put(change(1, 100))
  let latest = 0
  const transport: Transport = async (batch) => {
    if (batch.length && batch[0].changed === 1) await db.rows.put(change(2, 30))
    if (batch.length) latest = batch[0].changed
    const a = batch.map((b) => ({ ...b, revision: latest }))
    return { accepted: a, rows: a, more: false }
  }
  await exchange(db, transport, () => {}, new AbortController().signal)
  expect(latest).toBe(2)
  expect((await db.rows.get('progress:ep'))?.pending).toBe(0)
  const lib = apply(emptyLibrary(), [change(1, 33)])
  expect(apply(lib, [{ ...change(2, 100), data: null }]).progress.ep).toBeUndefined()
  const demo = demoLibrary()
  expect(Object.keys(demo.podcasts)).toHaveLength(12)
  expect(Object.keys(demo.episodes)).toHaveLength(120)
  expect(
    Object.values(demo.episodes).every((x) => x.file.provider === 'demo' && x.file.size % 144 === 0),
  ).toBe(true)
})
it('envia pais antes dos filhos mesmo quando a edição de metadados é mais recente que a fila', async () => {
  const kinds = [
    'queue',
    'playlists',
    'progress',
    'sessions',
    'bookmarks',
    'episodes',
    'feeds',
    'podcasts',
  ] as const
  const entries = kinds.flatMap((kind, i) =>
    Array.from({ length: kind === 'episodes' ? 151 : 1 }, (_, n) => {
      const id = String(n)
      return { ...change(10 + i, n), id, key: kind + ':' + id, kind }
    }),
  )
  await db.rows.bulkPut(entries)
  let rev = 0
  const sent: string[] = []
  await exchange(
    db,
    async (batch) => {
      expect(batch.length).toBeLessThanOrEqual(80)
      sent.push(...batch.map((r) => r.kind))
      const accepted = batch.map((r) => ({ ...r, revision: ++rev }))
      return { accepted, rows: accepted, more: false }
    },
    () => {},
    new AbortController().signal,
  )
  expect(sent.slice(0, 3)).toEqual(['podcasts', 'feeds', 'episodes'])
  expect(sent.lastIndexOf('episodes')).toBeLessThan(sent.indexOf('progress'))
  expect(sent.lastIndexOf('episodes')).toBeLessThan(sent.indexOf('queue'))
  expect(sent).toHaveLength(entries.length)
})
it('percebe uma nova edição no último pedido vazio', async () => {
  let calls = 0
  await exchange(
    db,
    async (batch) => {
      if (calls++ === 0) await db.rows.put(change(1, 127))
      const accepted = batch.map((r) => ({ ...r, revision: 1 }))
      return { accepted, rows: accepted, more: false }
    },
    () => {},
    new AbortController().signal,
  )
  expect(calls).toBe(3)
  expect((await db.rows.get('progress:ep'))?.pending).toBe(0)
})
it('preserva alterações quando uma confirmação não corresponde ao lote enviado', async () => {
  await db.rows.put(change(1, 127))
  await expect(
    exchange(
      db,
      async () => ({ accepted: [{ ...change(1, 0), id: 'outro' }], rows: [], more: false }),
      () => {},
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ status: 502 })
  expect((await db.rows.get('progress:ep'))?.pending).toBe(1)
})
