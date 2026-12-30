import { UserError } from '@/core/format'
import { driveRequest, TransportError } from '@/media/cloud'
import { directory, fields, validDriveId, type DriveFile, type DriveFolder } from './files'

export type About = {
  user?: { displayName?: string; emailAddress?: string; permissionId?: string }
  storageQuota?: { limit?: string; usage?: string; usageInDrive?: string }
}
export type Page<T> = { nextPageToken?: string; files?: T[]; incompleteSearch?: boolean }
export type Delta = { fileId: string; removed?: boolean; file?: DriveFile }
type ChangePage = { changes?: Delta[]; newStartPageToken?: string; nextPageToken?: string }
export type RequestDrive = (path: string, init?: RequestInit) => Promise<Response>
export const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const abort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
export function checkId(id: string) {
  if (!validDriveId(id)) throw new UserError('Identificador de arquivo do Drive inválido.')
  return id
}
export function escaped(value: string) {
  return "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"
}
const params = (values: Record<string, string>) => '?' + new URLSearchParams(values)
const folderQuery = (parent: string) => escaped(checkId(parent)) + ' in parents and trashed = false'
export class DriveClient {
  readonly request: RequestDrive
  constructor(account: string, request?: RequestDrive) {
    this.request = request ?? ((path, init) => driveRequest(account, path, init))
  }
  private async json<T>(
    path: string,
    args: Record<string, string>,
    signal?: AbortSignal,
    body?: object,
  ): Promise<T> {
    const url = '/drive/v3/' + path + params(args)
    for (let i = 0; ; i++) {
      signal?.throwIfAborted()
      try {
        const res = await this.request(url, {
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(40000)])
            : AbortSignal.timeout(40000),
          ...(body
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              }
            : {}),
        })
        if (!res.ok) {
          await res.body?.cancel()
          throw new TransportError(res.status)
        }
        return (await res.json()) as T
      } catch (err) {
        signal?.throwIfAborted()
        if (body || i >= 3 || (err instanceof TransportError && err.status < 500 && err.status !== 429))
          throw err
        await delay(600 * 2 ** i + Math.random() * 160, signal)
      }
    }
  }
  about(signal?: AbortSignal) {
    return this.json<About>(
      'about',
      { fields: 'user(displayName,emailAddress,permissionId),storageQuota(limit,usage,usageInDrive)' },
      signal,
    )
  }
  get(id: string, signal?: AbortSignal) {
    return this.json<DriveFile>('files/' + checkId(id), { fields, supportsAllDrives: 'true' }, signal)
  }
  async *list(q: string, signal?: AbortSignal) {
    let token = ''
    do {
      const res: Page<DriveFile> = await this.json(
        'files',
        {
          q,
          spaces: 'drive',
          fields: 'nextPageToken,incompleteSearch,files(' + fields + ')',
          pageSize: '1000',
          supportsAllDrives: 'true',
          includeItemsFromAllDrives: 'true',
          ...(token ? { pageToken: token } : {}),
        },
        signal,
      )
      if (res.incompleteSearch)
        throw new UserError(
          'O Drive devolveu uma lista incompleta. Escolha uma pasta menor ou tente novamente.',
        )
      for (const file of res.files ?? []) yield file
      token = res.nextPageToken || ''
    } while (token)
  }
  children(id: string, signal?: AbortSignal) {
    return this.list(folderQuery(id), signal)
  }
  async cursor(signal?: AbortSignal) {
    const res = await this.json<{ startPageToken: string }>(
      'changes/startPageToken',
      { supportsAllDrives: 'true' },
      signal,
    )
    if (!res.startPageToken) throw new TransportError(503)
    return res.startPageToken
  }
  changes(cursor: string, signal?: AbortSignal) {
    return this.json<ChangePage>(
      'changes',
      {
        pageToken: cursor,
        fields: 'nextPageToken,newStartPageToken,changes(removed,fileId,file(' + fields + '))',
        pageSize: '500',
        spaces: 'drive',
        includeRemoved: 'true',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      },
      signal,
    )
  }
  async generateId(signal?: AbortSignal) {
    const result = await this.json<{ ids: string[] }>(
      'files/generateIds',
      { count: '1', space: 'drive', type: 'files' },
      signal,
    )
    if (!result.ids?.[0]) throw new TransportError(503)
    return checkId(result.ids[0])
  }
  private dirs = new Map<string, Promise<DriveFolder>>()
  async ensureFolder(parent: string, name: string, signal?: AbortSignal): Promise<DriveFolder> {
    const key = parent + '|' + name
    let task = this.dirs.get(key)
    if (!task) {
      task = this.ensure(parent, name, signal)
      this.dirs.set(key, task)
    }
    try {
      return await task
    } catch (e) {
      this.dirs.delete(key)
      throw e
    }
  }
  private async ensure(parent: string, name: string, signal?: AbortSignal): Promise<DriveFolder> {
    const q =
      folderQuery(parent) + ' and mimeType = ' + escaped(directory) + ' and name = ' + escaped(name)
    for await (const child of this.list(q, signal)) {
      if (child.capabilities?.canAddChildren === false)
        throw new UserError('A pasta permite apenas leitura. Escolha uma pasta gravável para os envios.')
      return { id: child.id, name: child.name }
    }
    const created = await this.json<DriveFile>(
      'files',
      { fields: 'id,name', supportsAllDrives: 'true' },
      signal,
      { name, mimeType: directory, parents: [checkId(parent)] },
    )
    return { id: checkId(created.id), name: created.name }
  }
  async uploadFolder(root: DriveFolder | undefined, show: string, signal: AbortSignal) {
    root ??= await this.ensureFolder('root', 'MyCasts', signal)
    const library = await this.ensureFolder(root.id, 'Podcasts', signal)
    const podcast = await this.ensureFolder(library.id, show.trim().slice(0, 220), signal)
    const target = await this.ensureFolder(podcast.id, 'Episodes', signal)
    return { root, podcast, target }
  }
}
