import { readFile } from 'node:fs/promises'
import { expect, describe, it } from 'vitest'
import { infer, inferName, isoDate, duplicateIndex } from '@/core/metadata'
import { demoLibrary } from '@/data/demo'
import { readTags, tagText } from '@/import/tags'
import { sourceId } from '@/core/identity'
describe('importação brasileira', () => {
  it('mantém o mesmo UUID por origem e preserva caracteres válidos nos limites de campos', () => {
    expect(sourceId('drive', 'um')).toEqual(sourceId('drive', 'um'))
    expect(sourceId('drive', 'um')).not.toEqual(sourceId('drive', 'dois'))
    expect(sourceId('drive', 'um')).not.toEqual(sourceId('feed', 'um'))
    expect(tagText('  Terra\u0000 e mar ')).toBe('Terra e mar')
    expect(tagText('A𝄞', 2)).toBe('A')
    expect(tagText('A𝄞', 3)).toBe('A𝄞')
    expect(tagText('\u0000')).toBeUndefined()
  })
  it.each([
    ['Podcast 001 - Título do episódio.mp3', 'Podcast', '001', 'Título do episódio'],
    ['Podcast_123_Titulo.mp3', 'Podcast', '123', 'Titulo'],
    ['Podcast #245 - Assunto.mp3', 'Podcast', '245', 'Assunto'],
    ['Nome do Podcast - EP 018.mp3', 'Nome do Podcast', '018', 'Episódio 018'],
    ['Podcast 042A - Especial.mp3', 'Podcast', '042A', 'Especial'],
    ['Podcast 042B - Continuação.mp3', 'Podcast', '042B', 'Continuação'],
    ['Rádio T02E07 — Festa no cais.ogg', 'Rádio', '07', 'Festa no cais'],
  ])('interpreta %s', (filename, podcast, number, title) => {
    expect(inferName(filename)).toMatchObject({ title, podcast, number })
  })
  it('não trata um ano como número, nem inventa uma data original', () => {
    expect(inferName('2014-05-10 - Nome do Episódio.mp3', 'Coleção/Brasil/Episódios')).toMatchObject({
      title: 'Nome do Episódio',
      published: '2014-05-10',
      podcast: 'Brasil',
      number: undefined,
    })
    expect(infer('Podcast_123_Titulo.mp3', '', { year: 2018 })).toMatchObject({
      year: 2018,
      published: undefined,
    })
    expect(isoDate('2019-02-29')).toBeUndefined()
    expect(isoDate('2020-02-29')).toBe('2020-02-29')
  })
  it('usa tags reais de um MP3 antes do nome e reconhece duração e SHA-256', async () => {
    const sample = await readFile('fixtures/audio/serra.mp3')
    function frame(name: string, text: string) {
      const value = Buffer.from(text, 'latin1')
      const head = Buffer.alloc(11)
      head.write(name)
      head.writeUInt32BE(value.length + 1, 4)
      return Buffer.concat([head, value])
    }
    const frames = Buffer.concat([
      frame('TIT2', 'Uma carta'),
      frame('TALB', 'Notas do dia'),
      frame('TPE1', 'Joana'),
      frame('TRCK', '19/25'),
      frame('TYER', '2014'),
    ])
    const h = Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, frames.length])
    const file = new File(
      [Uint8Array.from(Buffer.concat([h, frames, sample]))],
      'Falso 002 - Nome.mp3',
      { type: 'audio/mpeg' },
    )
    const tags = await readTags(file)
    expect(infer(file.name, '', tags)).toMatchObject({
      title: 'Uma carta',
      podcast: 'Notas do dia',
      number: '19',
      author: 'Joana',
      year: 2014,
      confidence: 'alta',
    })
    expect(tags.duration).toBeGreaterThan(23500)
    expect(tags.duration).toBeLessThan(24500)
    expect(tags.sampleRate).toBe(24000)
    expect(tags.checksum).toMatch(/^sha256:[a-f0-9]{64}$/)
  })
  it('trata metadados ilegíveis como aviso, sem apagar os dados', async () => {
    const tags = await readTags(new Blob(['isto não é áudio'], { type: 'audio/mpeg' }))
    expect(tags.warning).toBeTruthy()
    expect(tags.checksum).toBeTruthy()
  })
  it('distingue fonte, checksum e possível homônimo por nome e tamanho', () => {
    const ep = Object.values(demoLibrary().episodes)[0]
    const item = { ...ep, file: { ...ep.file, provider: 'drive' as const, checksum: 'sha256:abc' } }
    const ix = duplicateIndex({ episodes: { [item.id]: item } })
    expect(ix.find({ ...item.file, name: 'novo.mp3' })?.match.id).toBe(ep.id)
    expect(ix.find({ ...item.file, key: 'outro', name: 'novo.mp3' })?.exact).toBe(true)
    expect(ix.find({ ...item.file, key: 'outro', checksum: undefined })?.exact).toBe(false)
    expect(ix.find({ ...item.file, key: 'outro', checksum: 'sha256:novo' })).toBeUndefined()
  })
})
