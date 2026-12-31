import { type AudioFile, type Episode, type Device, fileKey } from '@/core/model'
import { UserError } from '@/core/format'
import { TransportError } from '@/media/cloud'
import type { DriveClient } from './api'
import { directory, isAudio, toAudio, type DriveFile, type DriveFolder } from './files'

export type ScanChange = {
  id: string
  file: AudioFile
  replaced: boolean
  moved: boolean
  renamed: boolean
  missing: boolean
  restored: boolean
}
export type ScanStatus = { folders: number; checked: number; found: number }
export type ScanResult = {
  changes: ScanChange[]
  discovered: DriveFile[]
  checkpoint: Partial<Device>
  status: ScanStatus
  incremental: boolean
}
type ScanArgs = {
  api: Pick<DriveClient, 'children' | 'get' | 'cursor' | 'changes'>
  library: Episode[]
  device: Device
  folder: DriveFolder
  signal: AbortSignal
  progress?: (state: ScanStatus) => void
  full?: boolean
}
export function compareSource(ep: Episode, meta?: DriveFile, root?: string): ScanChange | undefined {
  const old = ep.file
  const file = meta && !meta.trashed ? toAudio(meta, old, root) : { ...old, missing: true }
  if (!file.version || !file.size) return
  const replaced = fileKey(old) !== fileKey(file)
  if (replaced) {
    delete file.adtsSamples
    delete file.sampleRate
    delete file.bitrate
    delete file.codec
  }
  const moved = (old.parent || '') !== (file.parent || '')
  const renamed = old.name !== file.name
  const missing = !!file.missing && !old.missing
  const restored = !file.missing && !!old.missing
  if (!renamed && !replaced && !moved && !missing && !restored && old.source === file.source) return
  return { id: ep.id, file, replaced, moved, renamed, missing, restored }
}
export async function scanDrive(args: ScanArgs): Promise<ScanResult> {
  const { api, library, device, folder, signal, progress } = args
  const known = new Map(
    library.filter((e) => e.file.provider === 'drive').map((ep) => [ep.file.key, ep]),
  )
  const found = new Map<string, DriveFile>(),
    changes = new Map<string, ScanChange>()
  let folders: Record<string, string> = Object.create(null)
  const status = { folders: 0, checked: 0, found: 0 }
  const announce = () => {
    status.found = found.size
    progress?.({ ...status })
  }
  const visit = (id: string, meta?: DriveFile, root?: string) => {
    const old = known.get(id)
    if (old) {
      const result = compareSource(old, meta, root)
      if (result) changes.set(id, result)
      else changes.delete(id)
    } else if (meta && isAudio(meta) && meta.capabilities?.canDownload !== false && root)
      found.set(id, meta)
    else found.delete(id)
    status.checked++
    if (status.checked % 40 === 0) announce()
  }
  const finish = (cursor: string, incremental: boolean) => {
    announce()
    return {
      changes: [...changes.values()],
      discovered: [...found.values()],
      checkpoint: { cursor, folders, lastScan: Date.now() },
      status,
      incremental,
    }
  }
  if (
    !args.full &&
    device.cursor &&
    device.folder?.id === folder.id &&
    device.folders &&
    Object.hasOwn(device.folders, folder.id)
  ) {
    folders = device.folders
    let token = device.cursor
    try {
      for (;;) {
        signal.throwIfAborted()
        const page = await api.changes(token, signal)
        for (const delta of page.changes ?? []) {
          const file = delta.file
          const watched = Object.hasOwn(folders, delta.fileId)
          const inside = file?.parents?.some((id) => Object.hasOwn(folders, id))
          if (watched || (inside && file?.mimeType === directory)) {
            // A changed folder can contain descendants with no individual change record.
            return scanDrive({ ...args, full: true })
          }
          if (inside || known.has(delta.fileId) || found.has(delta.fileId))
            visit(delta.fileId, delta.removed ? undefined : file, inside ? folder.id : undefined)
        }
        announce()
        if (!page.nextPageToken) {
          if (!page.newStartPageToken) throw new TransportError(503)
          return finish(page.newStartPageToken, true)
        }
        token = page.nextPageToken
      }
    } catch (e) {
      if (e instanceof TransportError && (e.status === 410 || e.status === 400))
        return scanDrive({ ...args, full: true })
      throw e
    }
  }
  const root = await api.get(folder.id, signal)
  if (root.trashed || root.mimeType !== directory)
    throw new UserError('A pasta escolhida não está disponível. Selecione outra pasta do Drive.')
  const cursor = await api.cursor(signal)
  const queue = [folder.id],
    seen = new Set<string>()
  folders[folder.id] = root.name
  for (let i = 0; i < queue.length; i++) {
    signal.throwIfAborted()
    const parent = queue[i]
    for await (const file of api.children(parent, signal)) {
      signal.throwIfAborted()
      if (file.trashed) continue
      if (file.mimeType === directory) {
        if (!Object.hasOwn(folders, file.id)) {
          folders[file.id] = folders[parent] + '/' + file.name
          queue.push(file.id)
        }
        continue
      }
      if (known.has(file.id) || isAudio(file)) {
        seen.add(file.id)
        visit(file.id, file, folder.id)
      }
    }
    status.folders++
    announce()
  }
  for (const [key, ep] of known) {
    signal.throwIfAborted()
    if (seen.has(key) || (ep.file.source && ep.file.source !== folder.id)) continue
    // A file missing from this tree may simply have moved. Check its stable ID.
    try {
      visit(key, await api.get(key, signal))
    } catch (e) {
      if (e instanceof TransportError && e.status === 404) visit(key)
      else throw e
    }
  }
  return finish(cursor, false)
}
