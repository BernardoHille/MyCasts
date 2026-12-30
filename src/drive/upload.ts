import { UserError } from '@/core/format'
import { TransportError } from '@/media/cloud'
import { checkId, delay, type DriveClient } from './api'
import { fields, type DriveFile } from './files'
export interface UploadSource {
  size: number
  type: string
  name: string
  checksum?: string
  read: (start: number, end: number, signal: AbortSignal) => Promise<Blob>
}
export const localSource = (
  blob: Blob,
  name: string,
  type: string,
  checksum?: string,
): UploadSource => ({
  size: blob.size,
  name,
  type,
  checksum,
  read: async (start, end) => blob.slice(start, end, type),
})
// Keep the session URI (a credential) in process memory only. The Drive ID is stable across retries.
export type Resume = { id?: string; location?: string }
type Args = {
  api: Pick<DriveClient, 'request' | 'generateId' | 'get'>
  parent: string
  source: UploadSource
  signal: AbortSignal
  state: Resume
  progress?: (done: number) => void
  wait?: typeof delay
}
export const partSize = 4 * 1024 * 1024
export function sessionUrl(location: string | null) {
  let u: URL
  try {
    u = new URL(location || '')
  } catch {
    throw new UserError('O Drive não disponibilizou a sessão de envio.')
  }
  if (
    u.origin !== 'https://www.googleapis.com' ||
    u.pathname !== '/upload/drive/v3/files' ||
    u.username ||
    u.password ||
    !u.searchParams.has('upload_id')
  )
    throw new UserError('O Drive retornou um endereço de envio incompatível.')
  return u.href
}
export function received(range: string | null, total: number) {
  if (!range) return 0
  const m = /^bytes=0-(\d+)$/i.exec(range.trim())
  const next = m ? Number(m[1]) + 1 : -1
  if (!Number.isSafeInteger(next) || next < 1 || next > total)
    throw new UserError('Resposta de envio inválida. Confira o arquivo no Drive.')
  return next
}
export async function uploadFile({
  api,
  parent,
  source,
  signal,
  state,
  progress,
  wait = delay,
}: Args): Promise<DriveFile> {
  const total = source.size
  if (!Number.isSafeInteger(total) || total <= 0)
    throw new UserError('Não é possível enviar um arquivo vazio.')
  signal.throwIfAborted()
  state.id ??= await api.generateId(signal)
  const id = checkId(state.id)
  const validate = (file: DriveFile) => {
    if (file.id !== id || Number(file.size) !== total || file.trashed)
      throw new UserError(
        'O tamanho do arquivo no Drive não corresponde ao original. Verifique o envio.',
      )
    if (
      source.checksum?.startsWith('sha256:') &&
      file.sha256Checksum &&
      'sha256:' + file.sha256Checksum.toLowerCase() !== source.checksum
    )
      throw new UserError('A cópia do Drive não passou na verificação de integridade.')
    state.location = undefined
    progress?.(total)
    return file
  }
  const start = async () => {
    const params = new URLSearchParams({ uploadType: 'resumable', supportsAllDrives: 'true', fields })
    const r = await api.request('/upload/drive/v3/files?' + params, {
      method: 'POST',
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': source.type,
        'X-Upload-Content-Length': String(total),
      },
      body: JSON.stringify({ name: source.name, id, parents: [checkId(parent)], mimeType: source.type }),
    })
    if (r.status === 409) return validate(await api.get(id, signal))
    if (!r.ok) throw new TransportError(r.status)
    state.location = sessionUrl(r.headers.get('location'))
  }
  let probe = !!state.location,
    at = 0,
    retries = 0,
    restarts = 0
  for (;;) {
    signal.throwIfAborted()
    if (!state.location) {
      const existing = await start()
      if (existing) return existing
      probe = false
      at = 0
    }
    const end = Math.min(total, at + partSize)
    try {
      const blob = probe ? undefined : await source.read(at, end, signal)
      if (blob && blob.size !== end - at)
        throw new UserError('Um bloco do arquivo de origem está incompleto.')
      const headers = {
        'Content-Type': source.type,
        'Content-Range': probe ? 'bytes */' + total : 'bytes ' + at + '-' + (end - 1) + '/' + total,
      }
      const response = await api.request(sessionUrl(state.location!), {
        method: 'PUT',
        body: blob,
        headers,
        signal: AbortSignal.any([signal, AbortSignal.timeout(150000)]),
        redirect: 'error',
      })
      if (response.status === 200 || response.status === 201) return validate(await response.json())
      if (response.status === 404 || response.status === 410) {
        if (restarts++ >= 1)
          throw new UserError('A sessão de envio expirou. Tente novamente para abrir uma nova sessão.')
        state.location = undefined
        try {
          return validate(await api.get(id, signal))
        } catch (e) {
          if (!(e instanceof TransportError && e.status === 404)) throw e
        }
        continue
      }
      if (response.status !== 308) throw new TransportError(response.status)
      const next = received(response.headers.get('Range'), total)
      if (next > total || (!probe && next > end))
        throw new UserError('O Drive informou um intervalo inesperado.')
      if (!probe && next <= at) throw new TransportError(503)
      if (next > at) retries = 0
      if (next === total) throw new TransportError(503)
      at = next
      probe = false
      progress?.(at)
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof UserError && !(e instanceof TransportError)) throw e
      if (e instanceof TransportError && e.status < 500 && e.status !== 429) throw e
      if (retries++ >= 4)
        throw new UserError('Envio interrompido. Mantenha esta aba aberta e tente retomar.')
      await wait(500 * 2 ** (retries - 1), signal)
      probe = true
    }
  }
}
