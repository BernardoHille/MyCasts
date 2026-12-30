import { describe, expect, it } from 'vitest'
import { demoLibrary } from '@/data/demo'
import { gaps, searchIndex, selectEpisodes, summaries, timeTravel, uniqueItems } from '@/core/library'
import { fileKey } from '@/core/model'
import { move } from '@/core/format'
const lib = demoLibrary()
const episodes = Object.values(lib.episodes),
  ep = episodes[0]
describe('biblioteca pessoal', () => {
  it('tem massa variada e a busca normaliza português sem perder números, datas e anotações', () => {
    const lookup = searchIndex(lib)
    expect(Object.keys(lib.podcasts)).toHaveLength(12)
    expect(episodes).toHaveLength(120)
    expect(lookup('FICCAO').episodes.some((e) => e.title === 'Por que lemos ficção?')).toBe(true)
    expect(lookup('2010 #42').episodes.some((e) => e.title === 'O trem da Serra do Mar')).toBe(true)
    expect(lookup('estra').playlists.length).toBeGreaterThan(0)
    expect(lookup('estacao').bookmarks).toHaveLength(1)
    expect(lookup('LUISA').shows.map((p) => p.name)).toContain('Horizonte Sul')
  })
  it('só viaja por data original, em ordem cronológica e com limite inclusivo', () => {
    const items = [
      { ...ep, published: undefined },
      { ...ep, published: '2010-02-04' },
      { ...ep, published: '2010-02-01' },
    ]
    expect(
      timeTravel(items, lib, '2010-02-01', '2010-02-04', ep.podcastId, false).map((e) => e.published),
    ).toEqual(['2010-02-01', '2010-02-04'])
    expect(timeTravel(items, lib, '', '', '', false)).toHaveLength(2)
  })
  it('organiza as partes e não inventa lacunas entre temporadas ou saltos não sequenciais', () => {
    const parts = ['1', '02A', '02B', 'Bônus', '04', '999'].map((number) => ({ ...ep, number }))
    parts.push({ ...ep, number: '8', season: '2' })
    const missing = gaps(parts)
    expect(missing.map((x) => x.number)).toEqual(['003'])
    expect(
      gaps(
        parts,
        missing.map((x) => x.id),
      ),
    ).toEqual([])
  })
  it('resume a coleção e usa a versão exata do arquivo para o filtro offline', () => {
    const records = summaries(lib)
    expect(records.reduce((sum, p) => sum + p.episodes.length, 0)).toBe(120)
    expect(
      records.every(
        (p) => p.left <= p.total && p.ratio <= 1 && p.remaining + p.completed === p.episodes.length,
      ),
    ).toBe(true)
    const result = selectEpisodes(
      [ep, { ...ep, file: { ...ep.file, version: 'modificada' } }],
      lib.progress,
      new Set([fileKey(ep.file)]),
      'offline',
    )
    expect(result).toEqual([ep])
  })
  it('impede duplicação na playlist, conserva a ordem e limita a movimentação', () => {
    const ids = uniqueItems(['a', 'b', 'a', 'c'])
    expect(ids).toEqual(['a', 'b', 'c'])
    expect(move(ids, 2, 1)).toEqual(['a', 'c', 'b'])
    expect(move(ids, 0, -1)).toEqual(['a', 'b', 'c'])
  })
})
it('aceita anos sem dia apenas ao selecionar o ano inteiro e não usa a data de adição', () => {
  const items = [
    { ...ep, published: undefined, year: 2012 },
    { ...ep, published: '2012-11-18' },
    { ...ep, published: undefined, year: undefined },
  ]
  expect(timeTravel(items, lib, '2012-01-01', '2012-12-31', '', false)).toEqual([items[1], items[0]])
  expect(timeTravel(items, lib, '2012-03-01', '2012-12-31', '', false)).toEqual([items[1]])
  expect(timeTravel(items, lib, '', '', '', false)).toHaveLength(2)
})
