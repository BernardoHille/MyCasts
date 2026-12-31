import { fold } from './format'
import type { AudioFile, Episode, Library } from './model'
export const formats: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
}
export const accept = Object.keys(formats)
  .map((x) => '.' + x)
  .join(',')
export const audioMime = (name: string) => formats[name.split('.').pop()?.toLowerCase() || ''] || ''
export type Inference = {
  title: string
  podcast: string
  number?: string
  season?: string
  published?: string
  year?: number
  description: string
  author: string
  category: string
  confidence: 'alta' | 'média' | 'baixa'
}
export interface Tags {
  title?: string
  show?: string
  number?: string
  season?: string
  description?: string
  date?: string
  year?: number
  artist?: string
  album?: string
  genre?: string
  duration?: number
  bitrate?: number
  sampleRate?: number
  adtsSamples?: number
  codec?: string
  cover?: Blob
  checksum?: string
  warning?: string
}
export function isoDate(raw?: string) {
  if (!raw) return
  const match = raw.trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*|\s.*)?$/)
  if (!match) return
  const result = [match[1], match[2].padStart(2, '0'), match[3].padStart(2, '0')].join('-')
  const d = new Date(result + 'T12:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === result ? result : undefined
}
function clean(s: string) {
  return s
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ |.–—:·-]+|[ |.–—:·-]+$/gu, '')
    .trim()
}
export function inferName(filename: string, folder = ''): Inference {
  const base = clean(
    filename
      .split(/[\\/]/)
      .at(-1)!
      .replace(/\.[^.]+$/u, ''),
  )
  let text = base,
    number: string | undefined,
    season: string | undefined,
    published: string | undefined,
    podcast = ''
  const date = text.match(/(?:^|\s)((?:19|20)\d\d)[-.](\d\d)[-.](\d\d)(?=$|[\s-])/)
  if (date) {
    published = isoDate(date.slice(1, 4).join('-'))
    text = clean(text.replace(date[0], ' '))
  }
  const series = text.match(
    /^(.*?)(?:^|[\s-])(?:s|t|temporada\s*)(\d{1,3})\s*[-. ]?\s*(?:ep(?:is[oó]dio)?|e)[. #]*(\d{1,5}[a-z]?)(?=$|[\s.:\-–—])(.*)$/iu,
  )
  const token = text.match(
    /^(.*?)(?:^|[\s-])((?:ep(?:is[oó]dio)?\.?|cap[ií]tulo|n[º°.]?|#)\s*#?\s*)?(\d{1,5}[a-z]?)(?=$|[\s.:\-–—])(.*)$/iu,
  )
  if (series || token) {
    const match = series || token!
    const candidate = match[3].toUpperCase()
    if (series || match[2] || !/^((19|20)\d{2})$/.test(candidate)) {
      podcast = clean(match[1])
      number = candidate
      if (series) season = match[2]
      text = clean(match[4]) || 'Episódio ' + candidate
    }
  }
  if (!podcast && !number && !published && /\s[-–—]\s/.test(text)) {
    const parts = text.split(/\s[-–—]\s/)
    podcast = clean(parts.shift()!)
    text = clean(parts.join(' - '))
  }
  const fallback = folder
    .split(/[\\/]/)
    .filter(Boolean)
    .filter(
      (p) => !['episodes', 'episodios', 'podcasts', 'mycasts', 'audio', 'audios'].includes(fold(p)),
    )
    .at(-1)
  return {
    title: text || base || 'Sem título',
    podcast: podcast || fallback || '',
    published,
    number,
    season,
    year: published ? +published.slice(0, 4) : undefined,
    author: '',
    category: '',
    description: '',
    confidence: number && podcast ? 'alta' : number || published || podcast ? 'média' : 'baixa',
  }
}
export function infer(name: string, folder: string, tags: Tags): Inference {
  const guess = inferName(name, folder)
  const tagged = isoDate(tags.date)
  const year =
    (tags.year && Number.isInteger(tags.year) && tags.year >= 1000 && tags.year <= 9999
      ? tags.year
      : undefined) ||
    (/^(19|20)\d{2}/.test(tags.date || '') ? Number(tags.date?.slice(0, 4)) : undefined)
  const published = tagged || (!year || !guess.year || year === guess.year ? guess.published : undefined)
  const podcast = (tags.show || tags.album || guess.podcast).trim().slice(0, 300)
  return {
    ...guess,
    podcast,
    title: (tags.title || guess.title).trim().slice(0, 600),
    number: tags.number || guess.number,
    season: tags.season || guess.season,
    description: (tags.description || '').trim().slice(0, 50000),
    category: (tags.genre || '').slice(0, 100),
    author: (tags.artist || '').slice(0, 400),
    published,
    year: published ? Number(published.slice(0, 4)) : (year ?? guess.year),
    confidence: tags.title && (tags.show || tags.album) ? 'alta' : guess.confidence,
  }
}
export function duplicateKeys(ep: Pick<Episode, 'file' | 'guid' | 'feedId'>) {
  const f = ep.file
  return [
    f.key ? 'source:' + f.provider + ':' + f.key : '',
    f.checksum ? 'sum:' + f.checksum.toLowerCase() + ':' + f.size : '',
    ep.guid && ep.feedId ? 'guid:' + ep.feedId + ':' + ep.guid : '',
  ].filter(Boolean)
}
export function duplicateIndex(lib: Pick<Library, 'episodes'>) {
  const keys = new Map<string, Episode>(),
    byName = new Map<string, Episode>()
  const add = (episode: Episode) => {
    for (const k of duplicateKeys(episode)) keys.set(k, episode)
    byName.set(fold(episode.file.name) + '|' + episode.file.size, episode)
  }
  for (const entry of Object.values(lib.episodes)) add(entry)
  return {
    add,
    find(file: AudioFile, guid?: string, feedId?: string) {
      for (const k of duplicateKeys({ file, guid, feedId })) {
        const match = keys.get(k)
        if (match) return { match, exact: true }
      }
      const same = byName.get(fold(file.name) + '|' + file.size)
      if (same && (!file.checksum || !same.file.checksum)) return { match: same, exact: false }
    },
  }
}
export function duplicateGroups(library: Pick<Library, 'episodes'>) {
  const keys = new Map<string, Episode[]>()
  for (const ep of Object.values(library.episodes)) {
    const key = ep.file.checksum
      ? 'sum:' + ep.file.checksum.toLowerCase() + '|' + ep.file.size
      : fold(ep.file.name) + '|' + ep.file.size
    const group = keys.get(key) ?? []
    group.push(ep)
    keys.set(key, group)
  }
  return [...keys.values()].filter((g) => g.length > 1)
}
