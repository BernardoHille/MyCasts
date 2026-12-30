import Dexie, { type Table } from 'dexie'
import type { Account, AudioFile, Change, Device, ID } from '@/core/model'
export type Active = {
  id: 'active'
  account: Account
  trusted: boolean
  nonce: string
  lastVerified: number
}
class AccessDB extends Dexie {
  active!: Table<Active, string>
  constructor() {
    super('mycasts-access')
    this.version(1).stores({ active: 'id' })
  }
}
export const access = new AccessDB()
export type LocalRow = Change & { key: string; pending: 0 | 1 }
export type Download = {
  key: string
  id: ID
  state: 'queued' | 'running' | 'paused' | 'failed' | 'ready'
  done: number
  total: number
  created: number
  error?: string
}
export type BlockMeta = { key: string; file: string; index: number; bytes: number; touched: number }
export type Meta =
  | { id: 'device'; value: Device }
  | { id: 'cursor'; value: number }
  | { id: 'init'; value: true }
  | { id: 'playing'; value: string }
export type MediaRef = { id: ID; key: string; file: AudioFile }
export class LibraryDB extends Dexie {
  rows!: Table<LocalRow, string>
  downloads!: Table<Download, string>
  media!: Table<MediaRef, ID>
  chunks!: Table<ArrayBuffer, string>
  blocks!: Table<BlockMeta, string>
  inventory!: Table<{ key: string; bytes: number }, string>
  local!: Table<Blob, string>
  meta!: Table<Meta, string>
  constructor(public owner: string) {
    super('mycasts-' + owner)
    this.version(1).stores({
      rows: 'key,kind,[pending+changed]',
      downloads: 'key,id,state,created',
      media: 'id,key',
      chunks: '',
      blocks: 'key,file,touched,[file+index]',
      inventory: 'key',
      local: '',
      meta: 'id',
    })
    this.version(2).stores({ rows: 'key,kind,[pending+changed],[pending+kind+changed]' })
  }
  async read<T extends Meta['id']>(id: T) {
    return (await this.meta.get(id))?.value as Extract<Meta, { id: T }>['value'] | undefined
  }
}
const instances = new Map<string, LibraryDB>()
export function database(owner: string) {
  let db = instances.get(owner)
  if (!db) {
    db = new LibraryDB(owner)
    instances.set(owner, db)
  }
  return db
}
export async function removeDatabase(owner: string) {
  const db = database(owner)
  instances.delete(owner)
  await db.delete()
}
