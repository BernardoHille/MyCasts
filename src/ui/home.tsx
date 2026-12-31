import { useMemo } from 'react'
import {
  Headphones,
  CloudUpload,
  HardDrive,
  Rss,
  ArrowUpRight,
  TimerReset,
  Shuffle,
  CalendarClock,
} from 'lucide-react'
import { useData, queue } from '@/data/store'
import { DEMO } from '@/core/model'
import { publicationYear, byAdded, inProgress, summaries, unplayed } from '@/core/library'
import { type Library, type Episode } from '@/core/model'
import { player } from '@/media/engine'
import { Heading, Shelf, Section, ImportButton, Button, Empty } from './base'
import { go, useUI } from './nav'
import { CoverTile, PodcastTile, Rows } from './episodes'
import { dayKey } from '@/core/format'
function CollectionArt() {
  return (
    <span className="collectionArt" aria-hidden="true">
      <svg
        viewBox="0 0 130 100"
        fill="none"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="rotate(-13 50 78)">
          <rect x="18" y="22" width="65" height="65" rx="8" fill="var(--bg)" stroke="currentColor" />
          <path d="M26 23v63" stroke="currentColor" />
        </g>
        <g transform="rotate(13 80 78)">
          <rect x="48" y="22" width="64" height="65" rx="8" fill="var(--bg)" stroke="currentColor" />
          <circle cx="82" cy="54" r="21" stroke="currentColor" />
        </g>
        <rect
          x="30"
          y="13"
          width="70"
          height="70"
          rx="9"
          fill="#ee294b"
          stroke="var(--bg)"
          strokeWidth="3"
        />
        <path
          d="M43 54v-5a22 22 0 0 1 44 0v5M43 52a4 4 0 0 1 4-4h4v15h-4a4 4 0 0 1-4-4Zm44 0a4 4 0 0 0-4-4h-4v15h4a4 4 0 0 0 4-4Z"
          stroke="white"
          strokeWidth="3.3"
        />
        <path d="M58 50v5m5-11v17m5-14v10m5-7v4" stroke="white" strokeWidth="2.5" />
      </svg>
    </span>
  )
}
export const collections = {
  ongoing: 'Continuar ouvindo',
  recent: 'Adicionados recentemente',
  next: 'Próximos episódios',
  new: 'Ainda não ouvidos',
  favorites: 'Favoritos',
  forgotten: 'Redescubra',
  old: 'Antigos favoritos',
  short: 'Episódios curtos',
  long: 'Episódios longos',
  today: 'Neste dia em outros anos',
  played: 'Ouvidos recentemente',
}
export type Collection = keyof typeof collections
function useCatalog({ episodes, podcasts }: Library) {
  return useMemo(
    () =>
      Object.values(episodes)
        .filter((e) => podcasts[e.podcastId] && !podcasts[e.podcastId].archived)
        .sort(byAdded),
    [episodes, podcasts],
  )
}
function collect(lib: Library, ids: string[], key: Collection, all: Episode[], now = Date.now()) {
  const pg = lib.progress
  const ordered = (a: Episode, b: Episode) => (pg[b.id]?.at || 0) - (pg[a.id]?.at || 0)
  const last = (x: Episode) => pg[x.id]?.at || x.added
  const today = dayKey(now)
  switch (key) {
    case 'ongoing':
      return all.filter((ep) => inProgress(pg[ep.id])).sort(ordered)
    case 'recent':
      return all
    case 'next':
      return ids.map((id) => lib.episodes[id]).filter(Boolean)
    case 'new':
      return all.filter((ep) => unplayed(pg[ep.id]))
    case 'favorites':
      return all.filter((e) => e.favorite).sort(ordered)
    case 'played':
      return all.filter((e) => pg[e.id]?.at).sort(ordered)
    case 'forgotten':
      return all
        .filter((e) => now - last(e) > 1000 * 60 * 60 * 24 * 28 && !inProgress(pg[e.id]))
        .sort((a, b) => last(a) - last(b))
    case 'old':
      return all
        .filter((e) => e.favorite && e.published)
        .sort((a, b) => a.published!.localeCompare(b.published!))
    case 'short':
      return all.filter((e) => e.duration > 0 && e.duration < 20 * 60000)
    case 'long':
      return all.filter((e) => e.duration >= 60 * 60000)
    case 'today':
      return all.filter(
        (e) => e.published && e.published < today && e.published.slice(5) === today.slice(5),
      )
    default:
      return []
  }
}
function distinctFirst(items: Episode[]) {
  const shows = new Set<string>(),
    rest: Episode[] = [],
    first: Episode[] = []
  for (const item of items) {
    if (shows.has(item.podcastId)) rest.push(item)
    else {
      first.push(item)
      shows.add(item.podcastId)
    }
  }
  return [...first, ...rest]
}
function EpisodeShelf({
  items,
  kind,
  compact = false,
}: {
  items: Episode[]
  kind: Collection
  compact?: boolean
}) {
  if (!items.length) return null
  return (
    <Shelf title={collections[kind]} compact={compact} onOpen={() => go('collection', kind)}>
      {items.slice(0, 20).map((ep, i) => (
        <CoverTile
          key={ep.id}
          ep={ep}
          resume={kind === 'ongoing'}
          priority={i < 6 && kind === 'ongoing'}
        />
      ))}
    </Shelf>
  )
}
export function Home() {
  const lib = useData((s) => s.lib),
    q = useData(queue)
  const shows = useMemo(
    () =>
      summaries(lib)
        .filter((it) => !it.show.archived)
        .sort((a, b) => b.last - a.last || b.added - a.added),
    [lib],
  )
  const catalog = useCatalog(lib)
  const favoritePodcasts = shows.filter((x) => x.show.favorite)
  const get = (key: Collection) => collect(lib, q.items, key, catalog)
  const next = get('next'),
    fav = get('favorites'),
    ongoing = get('ongoing'),
    fresh = get('new')
  if (!shows.length)
    return (
      <>
        <Heading />
        <Empty
          icon={<CollectionArt />}
          title="Sua coleção começa aqui"
          sub={
            DEMO
              ? 'Adicione arquivos deste aparelho para experimentar o reprodutor.'
              : 'Escolha uma pasta do Drive, envie arquivos ou adicione um feed. Os áudios originais ficam preservados.'
          }
        >
          <Button className="primary" onClick={() => go('import')}>
            <CloudUpload size={18} />
            Importar episódios
          </Button>
          {!DEMO && (
            <>
              <Button onClick={() => go('drive')}>
                <HardDrive size={17} />
                Google Drive
              </Button>
              <Button className="clear" onClick={() => go('rss')}>
                <Rss size={17} />
                Adicionar feed RSS
              </Button>
            </>
          )}
        </Empty>
      </>
    )
  return (
    <>
      <Heading>
        <ImportButton />
      </Heading>
      <EpisodeShelf items={ongoing} kind="ongoing" />
      <EpisodeShelf items={get('recent')} kind="recent" compact={!!ongoing.length} />
      <Shelf title="Seus podcasts" onOpen={() => go('podcasts')} compact>
        {shows.slice(0, 24).map((p) => (
          <PodcastTile key={p.show.id} item={p} info={false} />
        ))}
      </Shelf>
      {next.length > 0 && (
        <Section title={collections.next} onOpen={() => go('collection', 'next')}>
          <Rows episodes={next.slice(0, 4)} />
        </Section>
      )}
      {fresh.length > 0 && (
        <Section title={collections.new} onOpen={() => go('collection', 'new')}>
          <Rows episodes={fresh.length >= 10 ? fresh.slice(6, 10) : fresh.slice(0, 4)} />
        </Section>
      )}
      {favoritePodcasts.length > 0 && (
        <Shelf title="Podcasts favoritos" onOpen={() => go('podcasts', 'star')} compact>
          {favoritePodcasts.slice(0, 24).map((p) => (
            <PodcastTile key={p.show.id} item={p} info={false} />
          ))}
        </Shelf>
      )}
      <EpisodeShelf items={distinctFirst(fav)} kind="favorites" compact />
      <EpisodeShelf items={distinctFirst(get('forgotten'))} kind="forgotten" compact />
    </>
  )
}
export function CollectionPage() {
  const key = useUI((s) => s.id) as Collection,
    lib = useData((s) => s.lib),
    q = useData(queue)
  const catalog = useCatalog(lib)
  const episodes = collect(lib, q.items, key, catalog)
  return (
    <>
      <Heading previous="home" title={collections[key] || 'Coleção'}>
        {episodes.length > 0 && (
          <Button className="primary" onClick={() => player.playList(episodes.map((e) => e.id))}>
            Reproduzir
          </Button>
        )}
      </Heading>
      <Rows selectable episodes={episodes} />
    </>
  )
}
export function Explore() {
  const lib = useData((s) => s.lib),
    q = useData(queue)
  const catalog = useCatalog(lib)
  const list = (key: Collection) => collect(lib, q.items, key, catalog)
  const years = [...new Set(catalog.map(publicationYear).filter(Boolean))].sort()
  const all = list('recent')
  return (
    <>
      <Heading>
        <Button
          disabled={!all.length}
          onClick={() =>
            player.playList(
              all.map((ep) => ep.id),
              true,
            )
          }
        >
          <Shuffle size={17} />
          Aleatório
        </Button>
      </Heading>
      <Section title="Máquina do Tempo" onOpen={() => go('time')}>
        <div className="years">
          {years.map((year) => (
            <button key={year} onClick={() => go('time', year)}>
              {year}
            </button>
          ))}
          {!years.length && (
            <Button onClick={() => go('time')}>
              <CalendarClock size={18} />
              Explorar por data
            </Button>
          )}
        </div>
      </Section>
      {(['today', 'forgotten', 'old', 'short', 'long'] as Collection[]).map((k) => (
        <EpisodeShelf key={k} kind={k} compact={k !== 'forgotten'} items={distinctFirst(list(k))} />
      ))}
      <Section title="Mais para explorar">
        <div className="list">
          <button className="listLink" onClick={() => go('podcasts', 'incomplete')}>
            <TimerReset />
            Podcasts incompletos
            <ArrowUpRight className="push" />
          </button>
          <button className="listLink" onClick={() => go('rss')}>
            <Headphones />
            Explorar um feed RSS
            <ArrowUpRight className="push" />
          </button>
        </div>
      </Section>
    </>
  )
}
