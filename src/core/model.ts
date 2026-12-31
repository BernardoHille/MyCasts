export type ID = string
export const singleton = '00000000-0000-4000-8000-000000000001'
export const DEMO = process.env.NEXT_PUBLIC_DEMO === 'true'
export const uuid = () => crypto.randomUUID()
export type Podcast = {
  id: ID
  name: string
  author: string
  description: string
  category: string
  artwork?: string
  added: number
  favorite?: boolean
  archived?: boolean
  speed?: number
  gaps?: string[]
}
export type AudioFile = {
  provider: 'drive' | 'demo' | 'local' | 'rss'
  key: string
  version: string
  size: number
  mime: string
  name: string
  originalName?: string
  checksum?: string
  revision?: string
  parent?: string
  missing?: boolean
  codec?: string
  bitrate?: number
  sampleRate?: number
  adtsSamples?: number
  source?: string
  artist?: string
  album?: string
  genre?: string
}
export type Episode = {
  id: ID
  podcastId: ID
  title: string
  number?: string
  season?: string
  description: string
  published?: string
  year?: number
  duration: number
  added: number
  favorite?: boolean
  artwork?: string
  file: AudioFile
  enclosure?: string
  guid?: string
  feedId?: ID
}
export type Progress = {
  id: ID
  position: number
  duration: number
  completed: boolean
  speed: number
  session: ID
  at: number
  action: 'play' | 'pause' | 'seek' | 'tick' | 'restart' | 'finish' | 'manual'
  sequence: number
  started: number
}
export type IntervalLog = { at: number; elapsed: number; consumed: number; saved: number }
export type Listening = {
  from?: number
  bins?: IntervalLog[]
  completed?: boolean
  id: ID
  episodeId: ID
  session: ID
  started: number
  ended: number
  elapsed: number
  consumed: number
  position: number
}
export type Playlist = { id: ID; name: string; items: ID[]; added: number; artwork?: string }
export type Bookmark = {
  id: ID
  episodeId: ID
  position: number
  title: string
  note: string
  added: number
}
export type Feed = {
  id: ID
  podcastId: ID
  url: string
  refreshed: number
  automatic: boolean
  seen?: string[]
}
export type Queue = { id: ID; items: ID[]; past: ID[]; current?: ID; repeat: boolean }
export type Settings = {
  id: ID
  speed: number
  back: number
  forward: number
  autoNext: boolean
  rewind: number
  finish: number
  theme: 'system' | 'dark' | 'light'
  view: 'grid' | 'list' | 'table'
  history: boolean
  searches: boolean
}
export type Device = {
  cacheMB: number
  preload: boolean
  preloadCurrent?: boolean
  saveData: boolean
  autoDownload: boolean
  volume: number
  folder?: { id: string; name: string }
  driveAccount?: string
  lastScan?: number
  cursor?: string
  folders?: Record<string, string>
  searches: string[]
  trusted: boolean
}
export type Account = {
  id: ID
  name: string
  email: string
  drive?: boolean
  broad?: boolean
  driveReady?: boolean
}
export const defaultSettings: Settings = {
  id: singleton,
  speed: 1,
  back: 15,
  forward: 30,
  autoNext: true,
  rewind: 0,
  finish: 95,
  theme: 'system',
  view: 'grid',
  history: true,
  searches: true,
}
export const defaultQueue: Queue = { id: singleton, items: [], past: [], repeat: false }
export const defaultDevice: Device = {
  cacheMB: 1024,
  preload: false,
  preloadCurrent: false,
  saveData: true,
  autoDownload: false,
  volume: 0.65,
  searches: [],
  trusted: false,
}
export interface Entities {
  podcasts: Podcast
  episodes: Episode
  progress: Progress
  sessions: Listening
  playlists: Playlist
  bookmarks: Bookmark
  feeds: Feed
  queue: Queue
  settings: Settings
}
export type Kind = keyof Entities
export type Library = { [K in Kind]: Record<ID, Entities[K]> }
export type Change<K extends Kind = Kind> = {
  kind: K
  id: ID
  data: Entities[K] | null
  changed: number
  revision: number
}
export const emptyLibrary = (): Library => ({
  podcasts: {},
  episodes: {},
  progress: {},
  sessions: {},
  playlists: {},
  bookmarks: {},
  feeds: {},
  queue: {},
  settings: {},
})
export const fileKey = (file: AudioFile) =>
  JSON.stringify([file.provider, file.key, file.version, file.checksum, file.size])
export const suffix = (file: AudioFile) => file.name.split('.').pop()?.toUpperCase() || 'ÁUDIO'
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const validId = (id: string) => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
