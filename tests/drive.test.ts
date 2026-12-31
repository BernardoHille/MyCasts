import { it, expect, describe, vi, afterEach } from 'vitest'
import { DriveClient } from '@/drive/api'
import { type DriveFile, toAudio, directory } from '@/drive/files'
import { compareSource, scanDrive } from '@/drive/scan'
import { uploadFile, localSource, sessionUrl, partSize, received, type Resume } from '@/drive/upload'
import { defaultDevice, fileKey, type Episode } from '@/core/model'
import { clearGrant, driveToken, driveRequest, TransportError, provider } from '@/media/cloud'
const folder = { id: 'raiz', name: 'Acervo' }
const dir = { ...folder, mimeType: directory }
const base: DriveFile = {
  id: 'a',
  name: 'original.mp3',
  mimeType: 'audio/mpeg',
  size: '1024',
  version: '1',
  headRevisionId: 'v1',
  parents: ['raiz'],
  sha256Checksum: 'abc',
}
const ep: Episode = {
  file: toAudio(base, undefined, folder.id),
  title: 'Título preservado',
  duration: 120000,
  id: 'ep',
  podcastId: 'show',
  added: 10,
  description: '',
}
function controller() {
  return new AbortController().signal
}
afterEach(() => {
  vi.unstubAllGlobals()
  clearGrant()
})
describe('varredura autorizada do Drive', () => {
  it('conserva os detalhes do áudio ao renomear mas os invalida ao trocar o conteúdo', () => {
    const item = {
      ...ep,
      file: { ...ep.file, codec: 'AAC', adtsSamples: 578560, sampleRate: 24000, bitrate: 71869 },
    }
    const rename = compareSource(item, { ...base, name: 'serra.aac' })
    expect(rename?.file.adtsSamples).toBe(578560)
    const replacement = compareSource(item, { ...base, headRevisionId: 'v2' })
    expect(replacement?.replaced).toBe(true)
    for (const key of ['adtsSamples', 'sampleRate', 'bitrate', 'codec'])
      expect(replacement?.file).not.toHaveProperty(key)
    expect(item.file.adtsSamples).toBe(578560)
  })
  it('entra nas subpastas, ignora outros tipos e detecta renomeação e movimento sem baixar mídia', async () => {
    const get = vi.fn(async () => dir)
    const api = {
      get,
      cursor: async () => 'ultimo',
      changes: vi.fn(),
      async *children(id: string) {
        if (id === folder.id) {
          yield { ...dir, id: 'sub', name: 'Pasta' }
          yield { ...base, id: 'x', name: 'notas.pdf', mimeType: 'application/pdf' }
        } else {
          yield { ...base, name: 'novo.mp3', parents: ['sub'] }
          yield { ...base, id: 'b', name: 'segundo.mp3' }
        }
      },
    }
    const result = await scanDrive({
      api,
      library: [ep],
      device: defaultDevice,
      folder,
      signal: controller(),
    })
    expect(result.checkpoint).toMatchObject({ cursor: 'ultimo', folders: { sub: 'Acervo/Pasta' } })
    expect(result.discovered.map((x) => x.id)).toEqual(['b'])
    expect(result.changes[0]).toMatchObject({
      id: 'ep',
      renamed: true,
      moved: true,
      replaced: false,
      file: { name: 'novo.mp3', originalName: 'original.mp3' },
    })
    expect(get).toHaveBeenCalledTimes(1)
    expect(ep.title).toBe('Título preservado')
  })
  it('segue páginas incrementais sem guardar itens de pastas fora do acervo e separa versões', async () => {
    const api = {
      get: vi.fn(),
      cursor: vi.fn(),
      children: vi.fn(),
      changes: async (cursor: string) =>
        cursor === 'antigo'
          ? {
              nextPageToken: 'mais',
              changes: [{ fileId: 'x', file: { ...base, id: 'x', parents: ['outra'] } }],
            }
          : {
              newStartPageToken: 'novo',
              changes: [{ fileId: 'a', file: { ...base, sha256Checksum: 'xyz', headRevisionId: 'v2' } }],
            },
    }
    const device = { ...defaultDevice, folder, cursor: 'antigo', folders: { raiz: 'Acervo' } }
    const out = await scanDrive({ api, library: [ep], device, folder, signal: controller() })
    expect(out.incremental).toBe(true)
    expect(out.discovered).toHaveLength(0)
    expect(out.changes[0].replaced).toBe(true)
    expect(fileKey(out.changes[0].file)).not.toBe(fileKey(ep.file))
    expect(out.checkpoint.cursor).toBe('novo')
    expect(api.children).not.toHaveBeenCalled()
  })
  it('só marca como ausente depois de confirmar a falta por ID', async () => {
    const api = {
      async get(id: string) {
        if (id === 'raiz') return dir
        throw new TransportError(404)
      },
      cursor: async () => 'x',
      changes: vi.fn(),
      async *children() {
        yield { ...base, id: 'b' }
      },
    }
    const out = await scanDrive({
      api,
      library: [ep],
      device: defaultDevice,
      folder,
      signal: controller(),
    })
    expect(out.changes[0]).toMatchObject({
      missing: true,
      file: { missing: true, key: 'a', name: base.name },
    })
    await expect(
      scanDrive({ api, library: [ep], device: defaultDevice, folder, signal: AbortSignal.abort() }),
    ).rejects.toThrow()
  })
  it('usa paginação no REST para grandes pastas e rejeita resultados incompletos', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ nextPageToken: 'outros', files: [base] }))
      .mockResolvedValueOnce(Response.json({ files: [{ ...base, id: 'b' }] }))
      .mockResolvedValueOnce(Response.json({ incompleteSearch: true }))
    const api = new DriveClient('conta', request)
    const ids = []
    for await (const f of api.children('raiz')) ids.push(f.id)
    expect(ids).toEqual(['a', 'b'])
    expect(request.mock.calls[1][0]).toContain('pageToken=outros')
    await expect(api.children('raiz').next()).rejects.toThrow(/incompleta/)
  })
})
describe('envio retomável sem substituir originais', () => {
  const location = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=teste'
  const total = partSize + 500
  const source = localSource(new Blob([new Uint8Array(total)]), 'novo.mp3', 'audio/mpeg', 'sha256:abc')
  it('reconcilia o intervalo após falha e reutiliza o ID reservado', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { headers: { location } }))
      .mockRejectedValueOnce(new TypeError('interrupção'))
      .mockResolvedValueOnce(new Response(null, { status: 308, headers: { Range: 'bytes=0-262143' } }))
      .mockResolvedValueOnce(Response.json({ ...base, size: String(total) }))
    const api = { request: send, generateId: vi.fn(async () => base.id), get: vi.fn() }
    const state: Resume = {}
    const result = await uploadFile({
      api,
      source,
      state,
      signal: controller(),
      parent: 'raiz',
      wait: async () => {},
    })
    expect(result.id).toBe('a')
    expect(state.location).toBeUndefined()
    expect(api.generateId).toHaveBeenCalledOnce()
    expect(send.mock.calls[2][1].headers['Content-Range']).toBe('bytes */' + total)
    expect(send.mock.calls[3][1].headers['Content-Range']).toBe(
      'bytes 262144-' + (total - 1) + '/' + total,
    )
    expect(send.mock.calls.map((x) => x[1].method)).toEqual(['POST', 'PUT', 'PUT', 'PUT'])
  })
  it('não conclui se o checksum divergir nem envia tokens a outro domínio', async () => {
    const api = {
      request: vi
        .fn()
        .mockResolvedValueOnce(Response.json({ ...base, sha256Checksum: 'xyz', size: String(total) })),
      generateId: vi.fn(),
      get: vi.fn(),
    }
    await expect(
      uploadFile({ api, source, state: { location, id: 'a' }, parent: 'raiz', signal: controller() }),
    ).rejects.toThrow(/integridade/)
    expect(() => sessionUrl('https://example.com/upload/drive/v3/files?upload_id=teste')).toThrow()
    expect(() => received('bytes=32-99', 100)).toThrow()
    await expect(driveRequest('conta', 'https://example.com/drive/v3/files')).rejects.toMatchObject({
      status: 403,
    })
  })
})
describe('clientes OAuth', () => {
  it('renova uma vez diante de uma autorização expirada e descarta o erro', async () => {
    const mock = vi.fn()
    for (const token of ['primeiro', 'segundo']) {
      mock
        .mockResolvedValueOnce(Response.json({ account: 'conta', token, expires: Date.now() + 3600000 }))
        .mockResolvedValueOnce(new Response(null, { status: token === 'primeiro' ? 401 : 200 }))
    }
    vi.stubGlobal('fetch', mock)
    expect((await driveRequest('conta', '/drive/v3/about')).ok).toBe(true)
    expect(mock.mock.calls[3][1].headers.get('Authorization')).toBe('Bearer segundo')
  })
  it('nega conteúdo modificado antes de misturar novos bytes no cache', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ account: 'conta', token: 'falso', expires: Date.now() + 3600000 }),
        )
        .mockResolvedValueOnce(Response.json({ ...base, headRevisionId: 'alterado' })),
    )
    await expect(
      provider('conta').read(ep.file, { start: 0, end: 512 }, controller()),
    ).rejects.toMatchObject({ status: 409 })
  })
})
it('ignora uma autorização recebida depois de desconectar o Drive', async () => {
  let finish!: (response: Response) => void
  const api = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce(
      Response.json({ account: 'test', token: 'new', expires: Date.now() + 120000 }),
    )
  vi.stubGlobal('fetch', api)
  const pending = driveToken('test')
  clearGrant()
  finish(Response.json({ account: 'test', token: 'stale', expires: Date.now() + 120000 }))
  await expect(pending).rejects.toMatchObject({ status: 401 })
  expect(await driveToken('test')).toBe('new')
  expect(api).toHaveBeenCalledTimes(2)
})
describe('RSS com leitura direta na implantação hospedada', () => {
  const file = { ...ep.file, key: 'https://feed.example.org/sample.mp3', provider: 'rss' as const }
  const target = 'https://audio.example.org/sample.mp3'
  const fakeProbe = { size: file.size, version: file.version, resolved: target }
  it('usa somente a URL validada, sem cookies, redirecionamentos ou token do titular', async () => {
    const bytes = () =>
      new Response(new Uint8Array([3]), { status: 206, headers: { 'Content-Type': 'audio/mpeg' } })
    const http = vi
      .fn()
      .mockResolvedValueOnce(Response.json(fakeProbe))
      .mockResolvedValueOnce(bytes())
      .mockResolvedValueOnce(bytes())
    vi.stubGlobal('fetch', http)
    const source = provider('owner', true)
    for (const n of [1, 2]) await source.read(file, { start: n, end: n }, controller())
    expect(http.mock.calls[0][0]).toBe('/api/rss/probe')
    expect(http).toHaveBeenCalledTimes(3)
    expect(http.mock.calls[1][0]).toBe(target)
    expect(http.mock.calls[1][1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      mode: 'cors',
      referrerPolicy: 'no-referrer',
    })
    expect(http.mock.calls[1][1].headers).toEqual({ Range: 'bytes=1-1' })
  })
  it('explica uma origem que bloqueia CORS e ignora uma mudança de versão', async () => {
    const http = vi
      .fn()
      .mockResolvedValueOnce(Response.json(fakeProbe))
      .mockRejectedValueOnce(new TypeError('CORS'))
      .mockResolvedValueOnce(Response.json({ ...fakeProbe, version: 'nova' }))
    vi.stubGlobal('fetch', http)
    const source = provider('owner', true)
    await expect(source.read(file, { start: 0, end: 5 }, controller())).rejects.toMatchObject({
      status: 424,
    })
    await expect(source.read(file, { start: 0, end: 5 }, controller())).rejects.toMatchObject({
      status: 409,
    })
    expect(http).toHaveBeenCalledTimes(3)
  })
})
