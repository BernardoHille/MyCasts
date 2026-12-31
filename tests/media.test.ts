import { afterEach, describe, it, expect, vi } from 'vitest'
import { LibraryDB, type Download } from '@/data/db'
import { CHUNK, readRange, blockSize, matchesRange, attachmentHeader } from '@/media/range'
import {
  cachedBlock,
  evict,
  mayPrefetch,
  removeFile,
  storeBlock,
  usage,
  verifyFile,
  reconcileDownload,
  chunkKey,
} from '@/media/cache'
import { completeDownload } from '@/media/downloads'
import { fileKey, type AudioFile } from '@/core/model'
import { readRemote, TransportError } from '@/media/cloud'
import { createHash } from 'node:crypto'
import { mediaDuration } from '@/media/engine'
import { TransferSlots } from '@/media/slots'
import { singleFlight } from '@/worker/media'
const file: AudioFile = {
  key: 'media',
  provider: 'drive',
  size: 20,
  mime: 'audio/mpeg',
  name: 'teste.mp3',
  version: '1',
}
const dl = (key: string, total: number): Download => ({
  key,
  id: '01',
  state: 'running',
  total,
  done: 0,
  created: 1,
})
const db = new LibraryDB('unit')
afterEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('prefere a contagem completa do AAC à duração estimada e ignora metadados parciais', () => {
  const raw = { ...file, mime: 'audio/aac', name: 'teste.aac', sampleRate: 24000 }
  expect(mediaDuration({ ...raw, adtsSamples: 578560 }, 19.830916)).toBe(24107)
  expect(mediaDuration(raw, 19.830916)).toBe(19831)
  expect(mediaDuration(raw, Number.POSITIVE_INFINITY)).toBe(0)
  expect(mediaDuration(file, 441.52)).toBe(441520)
})
describe('pedido por intervalo', () => {
  it('preserva o nome acentuado e oferece uma alternativa ASCII com a extensão', () => {
    const value = attachmentHeader("História d'água (2).mp3")
    expect(value).toContain('filename="Historia d_agua (2).mp3"')
    expect(value).toContain("filename*=UTF-8''Hist%C3%B3ria%20d%27%C3%A1gua%20%282%29.mp3")
    expect(attachmentHeader('arquivo\r\nnovo".flac')).not.toMatch(/[\r\n]/)
    expect(attachmentHeader('pasta/nome.ogg')).toContain('filename="pasta-nome.ogg"')
  })
  it('respeita limites, sufixo e intervalos abertos', () => {
    expect(readRange(null, 20)).toEqual({ start: 0, end: 19 })
    expect(readRange('bytes=0-', 20)).toEqual({ start: 0, end: 19 })
    expect(readRange('bytes=-7', 20)).toEqual({ start: 13, end: 19 })
    expect(readRange('bytes=8-50', 20)).toEqual({ start: 8, end: 19 })
    expect(readRange('bytes=5-5', 20)).toEqual({ start: 5, end: 5 })
    expect(matchesRange('bytes 0-0/20', { start: 0, end: 0 }, 20)).toBe(true)
  })
  it.each([
    'bytes=',
    'bytes=-',
    'bytes=-0',
    'bytes=20-',
    'bytes=1-0',
    'bytes=0-2,3-8',
    'other=0-1',
    'bytes=apple',
  ])('rejeita %s', (header) => expect(readRange(header, 20)).toBeNull())
  it('rejeita arquivo completo no lugar da parte, versão errada e corpo truncado', async () => {
    for (const make of [
      () => new Response(new Uint8Array(20)),
      () => new Response('1234', { status: 206, headers: { 'Content-Range': 'bytes 0-3/19' } }),
      () => new Response('a', { status: 206 }),
    ]) {
      await expect(
        readRemote({ read: async () => make() }, file, { start: 0, end: 3 }, async () => {}),
      ).rejects.toThrow(TransportError)
    }
  })
  it('repete falhas transitórias e propaga falhas de permissão', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response('12', { status: 206 }))
    await expect(readRemote({ read }, file, { start: 0, end: 1 }, async () => {})).resolves.toEqual(
      new Uint8Array([49, 50]).buffer,
    )
    expect(read).toHaveBeenCalledTimes(2)
    for (const status of [401, 403, 404]) {
      const denied = vi.fn().mockResolvedValue(new Response(null, { status }))
      await expect(readRemote({ read: denied }, file, { start: 0, end: 3 })).rejects.toMatchObject({
        status,
      })
      expect(denied).toHaveBeenCalledOnce()
    }
  })
  it('compartilha trecho em trânsito e libera após erro', async () => {
    const read = vi.fn(async () => new ArrayBuffer(2))
    await Promise.all([singleFlight('a', read), singleFlight('a', read)])
    expect(read).toHaveBeenCalledOnce()
    await expect(
      singleFlight('a', async () => {
        throw Error('rede')
      }),
    ).rejects.toThrow()
    await singleFlight('a', read)
    expect(read).toHaveBeenCalledTimes(2)
  })
})
describe('persistência local', () => {
  it('respeita cache desativado e invalida nova versão', async () => {
    const key = fileKey(file)
    expect(await storeBlock(db, key, 0, new ArrayBuffer(20), 0)).toBe(false)
    await storeBlock(db, key, 0, new ArrayBuffer(20), 30)
    expect(await cachedBlock(db, fileKey({ ...file, version: '2' }), 0, 20)).toBeUndefined()
    expect((await cachedBlock(db, key, 0, 20))?.byteLength).toBe(20)
  })
  it('prioriza o atual, remove os antigos e protege downloads', async () => {
    for (const k of ['atual', 'b', 'c', 'd']) await storeBlock(db, k, 0, new ArrayBuffer(3), 100)
    await db.downloads.put({ ...dl('c', 3), state: 'ready' })
    await evict(db, 3, 'atual')
    expect(await usage(db)).toEqual({ cache: 3, downloads: 3 })
    expect(await verifyFile(db, 'atual', 3)).toBe(true)
    await evict(db, 0)
    expect(await verifyFile(db, 'c', 3)).toBe(true)
    await removeFile(db, 'c')
    expect(await usage(db)).toEqual({ cache: 0, downloads: 0 })
  })
  it('retoma sem transferir novamente a primeira parte e detecta expulsão', async () => {
    const item = dl('ep', CHUNK * 2 + 3)
    await db.downloads.put(item)
    const control = new AbortController()
    const transferred: number[] = []
    const fetcher = async (_url: string, total: number, i: number) => {
      if (!(await cachedBlock(db, item.key, i, blockSize(i, total)))) {
        transferred.push(i)
        await storeBlock(db, item.key, i, new ArrayBuffer(blockSize(i, total)), 0)
      }
    }
    await expect(
      completeDownload(db, item, '', control.signal, async () => control.abort(), fetcher),
    ).rejects.toThrow()
    expect(await verifyFile(db, item.key, item.total)).toBe(false)
    await completeDownload(db, item, '', new AbortController().signal, async () => {}, fetcher)
    expect(transferred).toEqual([0, 1, 2])
    expect(await verifyFile(db, item.key, item.total)).toBe(true)
    await db.blocks.delete(chunkKey(item.key, 0))
    expect(await reconcileDownload(db, { ...item, state: 'ready' })).toBe(false)
  })
  it('identifica espaço insuficiente antes da transferência', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 100, usage: 99 }) } })
    await expect(
      completeDownload(db, dl('file', 45), '', new AbortController().signal, async () => {}),
    ).rejects.toThrow('Espaço')
  })
  it('não gasta dados em rede desconhecida', () => {
    expect(mayPrefetch(true)).toBe(false)
    expect(mayPrefetch(true, { type: 'wifi' })).toBe(true)
    expect(mayPrefetch(false, { saveData: true })).toBe(false)
  })
})
it('compara a soma do arquivo mesmo quando o tamanho continua igual e permite refazer o download', async () => {
  const item = dl('confere', 123)
  const original = new Uint8Array(123).fill(17)
  const sha = 'sha256:' + createHash('sha256').update(original).digest('hex')
  await db.downloads.put(item)
  await storeBlock(db, item.key, 0, new Uint8Array(123).fill(31).buffer, 0)
  await expect(
    completeDownload(
      db,
      item,
      '',
      new AbortController().signal,
      async () => {},
      async () => {},
      sha,
    ),
  ).rejects.toThrow('integridade')
  expect(await db.chunks.count()).toBe(0)
  expect(await db.downloads.count()).toBe(1)
  await storeBlock(db, item.key, 0, original.buffer, 0)
  expect(await verifyFile(db, item.key, 123, undefined, sha)).toBe(true)
  await db.chunks.delete(chunkKey(item.key, 0))
  expect(await reconcileDownload(db, { ...item, state: 'ready' })).toBe(false)
})
it('reserva uma via ao player, mantém trabalho de fundo sequencial e libera após erro', async () => {
  const pool = new TransferSlots<number>(2)
  const events: number[] = []
  let release: (v: number) => void = () => {}
  const first = pool.run(
    () =>
      new Promise<number>((ok) => {
        events.push(1)
        release = ok
      }),
    true,
  )
  const another = pool.run(async () => {
    events.push(2)
    return 2
  }, true)
  await expect(
    pool.run(async () => {
      events.push(3)
      throw new Error('falha')
    }, false),
  ).rejects.toThrow()
  await pool.run(async () => {
    events.push(4)
    return 4
  }, false)
  expect(events).toEqual([1, 3, 4])
  release(1)
  await Promise.all([first, another])
  expect(events).toEqual([1, 3, 4, 2])
})
