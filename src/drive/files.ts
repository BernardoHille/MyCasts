import type { AudioFile } from '@/core/model'
import { audioMime } from '@/core/metadata'

export type DriveFile = {
  id: string
  name: string
  mimeType: string
  size?: string
  version?: string
  headRevisionId?: string
  md5Checksum?: string
  sha256Checksum?: string
  modifiedTime?: string
  parents?: string[]
  trashed?: boolean
  capabilities?: { canDownload?: boolean; canAddChildren?: boolean }
}
export type DriveFolder = Pick<DriveFile, 'id' | 'name'>
export const directory = 'application/vnd.google-apps.folder'
export const fields =
  'id,name,mimeType,size,version,headRevisionId,md5Checksum,sha256Checksum,modifiedTime,parents,trashed,capabilities(canDownload,canAddChildren)'
export const validDriveId = (id: string) => /^[\w-]{1,256}$/.test(id)
export function driveHash(meta: DriveFile) {
  return meta.sha256Checksum
    ? 'sha256:' + meta.sha256Checksum.toLowerCase()
    : meta.md5Checksum
      ? 'md5:' + meta.md5Checksum.toLowerCase()
      : undefined
}
export function contentVersion(meta: DriveFile) {
  return meta.headRevisionId || driveHash(meta) || meta.version || meta.modifiedTime || ''
}
export function isAudio(meta: DriveFile) {
  return (
    !meta.trashed &&
    meta.mimeType !== directory &&
    !!audioMime(meta.name) &&
    Number(meta.size) > 0 &&
    Number.isSafeInteger(+meta.size!) &&
    !!contentVersion(meta)
  )
}
export function toAudio(meta: DriveFile, old?: AudioFile, source?: string): AudioFile {
  return {
    ...old,
    provider: 'drive',
    key: meta.id,
    version: contentVersion(meta),
    checksum: driveHash(meta),
    revision: meta.headRevisionId,
    name: meta.name,
    originalName: old?.originalName || old?.name || meta.name,
    mime: audioMime(meta.name) || meta.mimeType,
    size: Number(meta.size) || old?.size || 0,
    missing: !!meta.trashed || meta.capabilities?.canDownload === false,
    parent: meta.parents?.[0],
    source: source || old?.source,
  }
}
