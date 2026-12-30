import { validId } from '@/core/model'
import { create } from 'zustand'
import type { Episode, Playlist, Podcast } from '@/core/model'
export const names = {
  home: 'Início',
  explore: 'Explorar',
  library: 'Biblioteca',
  podcasts: 'Podcasts',
  episodes: 'Episódios',
  star: 'Favoritos',
  downloads: 'Downloads',
  history: 'Histórico',
  stats: 'Estatísticas',
  search: 'Buscar',
  settings: 'Configurações',
  import: 'Importar',
  time: 'Máquina do Tempo',
  storage: 'Armazenamento e dados',
  playlist: 'Playlist',
  podcast: 'Podcast',
  episode: 'Episódio',
  collection: 'Coleção',
  drive: 'Google Drive',
  rss: 'Feeds RSS',
  archive: 'Arquivo',
  bookmarks: 'Marcadores',
  year: 'Meu ano no MyCasts',
  preserve: 'Preservação',
  about: 'Sobre o MyCasts',
  privacy: 'Privacidade',
}
export type Page = keyof typeof names
export type DialogState =
  | { type: 'menu' | 'editEpisode' | 'addBookmark'; episode: Episode; at?: number }
  | { type: 'editPodcast' | 'showMenu'; show: Podcast }
  | { type: 'chooseEpisodes'; list: Playlist }
  | { type: 'editPlaylist'; list?: Playlist; items?: string[] }
  | { type: 'addToList' | 'bulk' | 'download'; items: string[] }
  | {
      type: 'confirm'
      title: string
      description: string
      action: string
      run: () => unknown
      danger?: boolean
    }
  | { type: 'speed' | 'sleep' | 'collections' }
interface UI {
  page: Page
  id: string
  dialog?: DialogState
  expanded: boolean
  queueOpen: boolean
  collapsed: boolean
  query: string
  install?: Event & { prompt: () => Promise<unknown> }
  files?: File[]
}
export const useUI = create<UI>(() => ({
  page: 'home',
  id: '',
  expanded: false,
  queueOpen: false,
  collapsed: false,
  query: '',
}))
export const ui = useUI.getState
export const setUI = useUI.setState
export function modal(dialog?: DialogState) {
  setUI({ dialog })
}
export const close = () => modal()
export function confirmAction(
  title: string,
  description: string,
  action: string,
  run: () => unknown,
  danger = true,
) {
  modal({ type: 'confirm', title, description, action, run, danger })
}
const positions = new Map<string, number>()
export function parseHash() {
  const [raw, requested = ''] = location.hash.slice(1).split('/')
  const page = Object.hasOwn(names, raw) ? (raw as Page) : 'home'
  const id = ['playlist', 'podcast', 'episode'].includes(page)
    ? validId(requested)
      ? requested
      : ''
    : /^[A-Za-z0-9-]{1,60}$/.test(requested) && !Object.hasOwn(Object.prototype, requested)
      ? requested
      : ''
  const old = ui()
  const area = document.querySelector<HTMLElement>('main.scroller')
  positions.set(old.page + old.id, area?.scrollTop || 0)
  setUI({ page, id, expanded: false, dialog: undefined, queueOpen: false })
  requestAnimationFrame(() => {
    if (area) {
      area.scrollTop = positions.get(page + id) || 0
      area.focus({ preventScroll: true })
    }
    if (page === 'search')
      document.querySelector<HTMLInputElement>('.mainSearch input')?.focus({ preventScroll: true })
  })
}
export function go(page: Page, id = '') {
  const hash = '#' + page + (id ? '/' + id : '')
  const same = location.hash === hash || (!location.hash && page === 'home')
  if (!same) {
    history.pushState({ mycasts: true }, '', hash)
    positions.delete(page + id)
  }
  parseHash()
  if (same) document.querySelector('main.scroller')?.scrollTo({ top: 0 })
}
export function back(page: Page = 'home') {
  if (history.state?.mycasts) history.back()
  else go(page)
}
export function find(query = '') {
  setUI({ query })
  go('search')
}
