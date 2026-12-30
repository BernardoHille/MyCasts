import { it, expect } from 'vitest'
import { changes, trimBatch } from '@/data/sync'
import { defaultSettings, singleton } from '@/core/model'
import { demoLibrary } from '@/data/demo'
import { validEntity, syncSchema } from '@/core/schema'
import { syncResponse } from '@/server/sync-response'

it('verifica todas as entidades, singleton, modo e capas antes de sincronizar', () => {
  const demo = demoLibrary()
  demo.settings[singleton] = defaultSettings
  for (const row of changes(demo, Date.now()))
    expect(validEntity(row.kind, row.data, row.id, true), row.kind + ' / ' + row.id).toBe(true)
  const ep = Object.values(demo.episodes)[0]
  expect(validEntity('episodes', ep, ep.id, false)).toBe(false)
  const privateEp = { ...ep, file: { ...ep.file, key: 'arquivo', provider: 'drive' } }
  expect(validEntity('episodes', privateEp, ep.id, false)).toBe(true)
  expect(
    validEntity('episodes', { ...privateEp, artwork: 'https://example.org/imagem.jpg' }, ep.id, false),
  ).toBe(false)
  expect(
    validEntity(
      'episodes',
      { ...privateEp, file: { ...privateEp.file, key: '../destino' } },
      ep.id,
      false,
    ),
  ).toBe(false)
  const row = { id: ep.id, data: privateEp, kind: 'episodes', changed: 100, revision: 0 }
  expect(syncSchema.safeParse({ cursor: 0, batch: [row] }).success).toBe(true)
  expect(syncSchema.safeParse({ cursor: 0, batch: [{ ...row, id: singleton }] }).success).toBe(false)
  expect(
    syncSchema.safeParse({ cursor: 0, batch: [{ ...row, data: { ...privateEp, duration: -1 } }] })
      .success,
  ).toBe(false)
  expect(
    syncSchema.safeParse({ cursor: 0, batch: [{ ...row, data: { ...privateEp, token: 'privado' } }] })
      .success,
  ).toBe(false)
})
it('mantém o cursor e o reconhecimento completos quando muitas capas não cabem na resposta', async () => {
  const row = changes(demoLibrary(), 1)[0]
  const rows = Array.from({ length: 15 }, (_, i) => ({
    ...row,
    revision: i + 1,
    data: { ...row.data!, artwork: 'a'.repeat(160000) },
  }))
  const out = syncResponse({ accepted: rows.slice(0, 2), rows, more: false }, 850000)
  const serialized = await out.text()
  const parsed = JSON.parse(serialized)
  expect(Buffer.byteLength(serialized)).toBeLessThan(850000)
  expect(parsed.more).toBe(true)
  expect(parsed.accepted).toHaveLength(2)
  expect(parsed.rows.map((r: { revision: number }) => r.revision)).toEqual([1, 2, 3])
  expect(trimBatch(rows)).toHaveLength(5)
})
