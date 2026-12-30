import { fileKey, type Podcast, type Episode, type Library, type Progress } from './model'
import { fold } from './format'
export const alphabetical = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
export const newest = (a: Episode, b: Episode) =>
  (b.published ?? '').localeCompare(a.published ?? '') ||
  alphabetical.compare(b.number ?? '', a.number ?? '')
export const numbered = (a: Episode, b: Episode) =>
  alphabetical.compare(a.season ?? '', b.season ?? '') ||
  alphabetical.compare(a.number ?? '', b.number ?? '') ||
  -newest(a, b)
export const publicationYear = (e: Episode) => e.published?.slice(0, 4) || (e.year ? String(e.year) : '')
const dateOrder = (ep: Episode) => ep.published || (ep.year ? String(ep.year) + '-99' : '99999')
export const chronological = (a: Episode, b: Episode) =>
  dateOrder(a).localeCompare(dateOrder(b)) || alphabetical.compare(a.number ?? '', b.number ?? '')
export const byAdded = (a: { added: number }, b: { added: number }) => b.added - a.added
export const inProgress = (p?: Progress) => !!p && !p.completed && p.position > 0
export const unplayed = (p?: Progress) => !p || (!p.completed && !p.position)
export function summarize(show: Podcast, episodes: Episode[], progress: Library['progress']) {
  let total = 0,
    completed = 0,
    left = 0,
    last = 0,
    added = show.added,
    first = '',
    end = ''
  let resume: Episode | undefined
  for (const ep of episodes) {
    const p = progress[ep.id]
    total += ep.duration
    if (p?.completed) completed++
    else left += Math.max(0, ep.duration - (p?.position || 0))
    last = Math.max(last, p?.at || 0)
    added = Math.max(added, ep.added)
    if (inProgress(p) && (!resume || progress[resume.id].at < p.at)) resume = ep
    if (ep.published) {
      if (!first || ep.published < first) first = ep.published
      if (ep.published > end) end = ep.published
    }
  }
  return {
    show,
    episodes,
    total,
    completed,
    left,
    last,
    added,
    first,
    end,
    resume,
    remaining: episodes.length - completed,
    ratio: total ? 1 - left / total : 0,
  }
}
export type Summary = ReturnType<typeof summarize>
export function groupByPodcast(episodes: Episode[]) {
  const grouped = new Map<string, Episode[]>()
  for (const ep of episodes) {
    let group = grouped.get(ep.podcastId)
    if (!group) {
      group = []
      grouped.set(ep.podcastId, group)
    }
    group.push(ep)
  }
  return grouped
}
export function summaries(lib: Library) {
  const groups = groupByPodcast(Object.values(lib.episodes))
  return Object.values(lib.podcasts).map((s) => summarize(s, groups.get(s.id) || [], lib.progress))
}
export const episodeFilters = {
  all: 'Todos',
  unplayed: 'Não ouvidos',
  playing: 'Em andamento',
  done: 'Ouvidos',
  star: 'Favoritos',
  offline: 'Disponíveis offline',
  missing: 'Arquivos ausentes',
}
export type Filter = keyof typeof episodeFilters
export const orders = {
  recent: 'Mais recentes',
  old: 'Mais antigos',
  number: 'Número do episódio',
  duration: 'Duração',
  added: 'Adição recente',
  last: 'Última reprodução',
  az: 'Título',
}
export type Order = keyof typeof orders
export function selectEpisodes(
  episodes: Episode[],
  pg: Library['progress'],
  offline: Set<string>,
  filter: Filter,
  order?: Order,
) {
  const selected = episodes.filter((e) => {
    const p = pg[e.id]
    switch (filter) {
      case 'unplayed':
        return unplayed(p)
      case 'done':
        return p?.completed
      case 'playing':
        return inProgress(p)
      case 'star':
        return e.favorite
      case 'offline':
        return e.file.provider === 'local' || offline.has(fileKey(e.file))
      case 'missing':
        return e.file.missing
      default:
        return true
    }
  })
  if (order)
    selected.sort(
      (
        {
          recent: newest,
          old: chronological,
          number: numbered,
          added: byAdded,
          duration: (a, b) => b.duration - a.duration,
          last: (a, b) => (pg[b.id]?.at || 0) - (pg[a.id]?.at || 0),
          az: (a, b) => alphabetical.compare(a.title, b.title),
        } as Record<Order, (a: Episode, b: Episode) => number>
      )[order],
    )
  return selected
}
export function searchIndex(lib: Pick<Library, 'episodes' | 'podcasts' | 'bookmarks' | 'playlists'>) {
  const make = <T>(items: T[], toText: (item: T) => unknown[]) =>
    items.map((value) => ({ value, text: fold(toText(value).join(' ')) }))
  const shows = make(Object.values(lib.podcasts), (p) => [p.name, p.author, p.category, p.description])
  const episodes = make(Object.values(lib.episodes), (e) => {
    const p = lib.podcasts[e.podcastId]
    return [
      e.title,
      e.number,
      '#' + (e.number || ''),
      e.description,
      e.published,
      e.year,
      p?.name,
      p?.author,
      p?.category,
      e.file.name,
      e.file.artist,
    ]
  })
  const playlists = make(Object.values(lib.playlists), (p) => [p.name])
  const bookmarks = make(Object.values(lib.bookmarks), (p) => [
    p.title,
    p.note,
    lib.episodes[p.episodeId]?.title,
  ])
  return (query: string) => {
    const terms = fold(query).split(/\s+/)
    const match = <T>(index: { value: T; text: string }[]) =>
      index.filter((e) => terms.every((term) => e.text.includes(term))).map((e) => e.value)
    return {
      shows: match(shows),
      episodes: match(episodes),
      playlists: match(playlists),
      bookmarks: match(bookmarks),
    }
  }
}
export function gaps(episodes: Episode[], dismissed: string[] = []) {
  const seasons = new Map<string, Set<number>>()
  for (const ep of episodes) {
    const match = ep.number?.match(/^(\d{1,5})[a-z]?$/i)
    if (!match || !Number(match[1])) continue
    const key = ep.season || '',
      s = seasons.get(key) ?? new Set()
    s.add(+match[1])
    seasons.set(key, s)
  }
  const out: { id: string; season: string; number: string }[] = []
  for (const [season, set] of seasons) {
    const nums = [...set].sort((a, b) => a - b)
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] - nums[i - 1] > 100) continue
      for (let n = nums[i - 1] + 1; n < nums[i]; n++) {
        const id = season + '-' + n
        if (!dismissed.includes(id)) out.push({ id, season, number: String(n).padStart(3, '0') })
      }
    }
  }
  return out
}
export function timeTravel(
  episodes: Episode[],
  lib: Library,
  from: string,
  to: string,
  podcast: string,
  onlyNew: boolean,
) {
  return episodes
    .filter(
      (e) =>
        (e.published
          ? (!from || e.published >= from) && (!to || e.published <= to)
          : !!e.year &&
            (!from || String(e.year) + '-01-01' >= from) &&
            (!to || String(e.year) + '-12-31' <= to)) &&
        (!podcast || e.podcastId === podcast) &&
        (!onlyNew || unplayed(lib.progress[e.id])),
    )
    .sort(chronological)
}
export function uniqueItems(items: string[]) {
  return [...new Set(items)]
}
