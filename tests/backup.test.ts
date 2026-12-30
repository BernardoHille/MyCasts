import { it, expect, describe } from 'vitest'
import { parseBackup, planRestore, restoreOptions, snapshot } from '@/core/backup'
import { demoLibrary } from '@/data/demo'
import { emptyLibrary, defaultSettings, singleton, uuid } from '@/core/model'
import { apply, changes } from '@/data/sync'

describe('restauração de acervo', () => {
  it('reconstitui em base vazia e uma segunda restauração é idempotente', () => {
    const start = demoLibrary()
    start.settings[singleton] = { ...defaultSettings, theme: 'dark' }
    const backup = parseBackup(JSON.stringify(snapshot(start, true)), true)
    const plan = planRestore(emptyLibrary(), backup, { ...restoreOptions, preferences: true })
    expect(plan.added).toBe(changes(start, 1).length)
    expect(plan.modified).toBe(0)
    const end = apply(
      emptyLibrary(),
      plan.changes.map((r) => ({ kind: r.kind, id: r.data!.id, data: r.data, changed: 1, revision: 0 })),
    )
    expect(end).toEqual(start)
    expect(planRestore(end, backup).changes).toEqual([])
  })
  it('exige formato válido, modo correspondente, chaves seguras e referências íntegras', () => {
    const lib = demoLibrary()
    const text = JSON.stringify(snapshot(lib, true))
    expect(() => parseBackup(text, false)).toThrow(/modo/)
    expect(() => parseBackup('{', true)).toThrow()
    expect(() =>
      parseBackup(text.replace('"podcasts":{', '"podcasts":{"__proto__":{},'), true),
    ).toThrow()
    const ep = Object.values(lib.episodes)[0]
    ep.podcastId = uuid()
    expect(() => parseBackup(JSON.stringify(snapshot(lib, true)), true)).toThrow()
  })
  it('restaura metadados por escolha e mantém a versão e a posição mais atuais', () => {
    const current = demoLibrary()
    const old = snapshot(structuredClone(current), true)
    const id = current.queue[singleton].current!
    current.episodes[id].file.version = '2'
    current.episodes[id].title = 'Novo'
    current.progress[id].at += 10
    current.progress[id].position = 10
    expect(planRestore(current, old).changes).toHaveLength(0)
    const restored = planRestore(current, old, { ...restoreOptions, metadata: true })
    expect(restored.modified).toBe(1)
    expect(restored.changes[0].data).toMatchObject({
      title: old.lib.episodes[id].title,
      file: { version: '2' },
    })
  })
  it('remapeia referências para um original já presente sem duplicar arquivo ou fila', () => {
    const current = demoLibrary()
    const old = snapshot(structuredClone(current), true)
    const id = current.queue[singleton].current!,
      other = uuid()
    current.episodes[other] = { ...current.episodes[id], id: other }
    delete current.episodes[id]
    delete current.queue[singleton]
    delete current.progress[id]
    const plan = planRestore(current, old)
    expect(plan.changes.find((r) => r.kind === 'episodes')).toBeUndefined()
    expect(plan.changes.find((r) => r.kind === 'queue')?.data).toMatchObject({ current: other })
    expect(plan.changes.find((r) => r.kind === 'progress')?.data).toMatchObject({ id: other })
  })
  it('evita apontar para blobs locais ausentes e rejeita substituir arquivos em conflito', () => {
    const current = demoLibrary(),
      backup = snapshot(structuredClone(current), true)
    const id = current.queue[singleton].current!
    backup.lib.episodes[id].file.provider = 'local'
    expect(planRestore(current, backup).conflicts).toBe(1)
    delete current.episodes[id]
    expect(planRestore(current, backup).missing).toBeGreaterThan(0)
    expect(planRestore(current, backup).changes.some((r) => r.kind === 'episodes')).toBe(false)
  })
})
