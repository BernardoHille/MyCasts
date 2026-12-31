import { useState, useMemo, useEffect, useRef, type ReactNode } from 'react'
import {
  ChevronRight,
  LayoutGrid,
  Rows3,
  TableProperties,
  Plus,
  Heart,
  Play,
  Shuffle,
  ArrowLeft,
  Check,
  Download,
  Archive,
  CloudUpload,
  Pencil,
  Pause,
  BookmarkPlus,
  Trash2,
  FolderHeart,
  ArrowDown,
  ArrowUp,
  ListEnd,
  Clock,
  Ellipsis,
  Info,
} from 'lucide-react'
import {
  alphabetical,
  byAdded,
  episodeFilters,
  gaps,
  inProgress,
  numbered,
  orders,
  selectEpisodes,
  summaries,
  summarize,
  type Summary,
  type Order,
  type Filter,
} from '@/core/library'
import {
  type Episode,
  type Podcast,
  type Bookmark,
  type Listening,
  type Settings,
  suffix,
} from '@/core/model'
import { count, duration, date, move, number, size, time, dayKey } from '@/core/format'
import { useData, settings, preferences, put, erase, warn } from '@/data/store'
import { addQueue, like } from '@/data/actions'
import { player, playback, usePlayback } from '@/media/engine'
import {
  Button,
  Cover,
  Heading,
  Empty,
  Icon,
  ImportButton,
  Section,
  Select,
  Shelf,
  ProgressBar,
} from './base'
import {
  Playlists,
  CoverTile,
  Rows,
  PodcastRow,
  PodcastTile,
  EpisodeRow,
  ListArt,
  HeartButton,
  More,
  useOffline,
} from './episodes'
import { icons } from './layout'
import { go, back, modal, useUI, confirmAction, names, type Page } from './nav'

export function CollectionLinks({ pages }: { pages: Page[] }) {
  return (
    <div className="linkRows">
      {pages.map((dest) => {
        const Glyph = icons[dest] || FolderHeart
        return (
          <button className="listLink" key={dest} onClick={() => go(dest)}>
            <Glyph />
            {names[dest]}
            <ChevronRight />
          </button>
        )
      })}
    </div>
  )
}
export function LibraryPage() {
  const lib = useData((s) => s.lib)
  const shows = useMemo(
    () =>
      summaries(lib)
        .filter((x) => !x.show.archived)
        .sort((a, b) => b.added - a.added),
    [lib],
  )
  const lists = Object.values(lib.playlists).sort(byAdded)
  return (
    <>
      <Heading>
        <ImportButton />
      </Heading>
      <CollectionLinks
        pages={['podcasts', 'episodes', 'star', 'bookmarks', 'history', 'stats', 'archive', 'preserve']}
      />
      {shows.length > 0 ? (
        <Shelf compact title="Podcasts" onOpen={() => go('podcasts')}>
          {shows.slice(0, 18).map((p) => (
            <PodcastTile key={p.show.id} item={p} />
          ))}
        </Shelf>
      ) : (
        <Empty title="Organize sua coleção" sub="Importe arquivos ou conecte seu Google Drive.">
          <ImportButton />
        </Empty>
      )}
      <Section
        title="Playlists"
        extra={
          <Button className="clear" onClick={() => modal({ type: 'editPlaylist' })}>
            <Plus size={17} />
            Criar playlist
          </Button>
        }
      >
        {lists.length ? (
          <Playlists lists={lists} />
        ) : (
          <p className="note">Reúna episódios de vários podcasts na sua primeira playlist.</p>
        )}
      </Section>
    </>
  )
}
const views = {
  grid: ['Grade', LayoutGrid],
  list: ['Lista', Rows3],
  table: ['Tabela compacta', TableProperties],
} as const
export function ViewPicker() {
  const { view } = useData(settings)
  return (
    <div className="segments" role="group" aria-label="Visualização">
      {Object.entries(views).map(([id, [label, Glyph]]) => (
        <Icon
          key={id}
          label={label}
          aria-pressed={view === id}
          onClick={() => void preferences({ view: id as Settings['view'] }).catch(warn)}
        >
          <Glyph />
        </Icon>
      ))}
    </div>
  )
}
export function ShowList({ items }: { items: Summary[] }) {
  const { view } = useData(settings)
  const [limit, set] = useState(60)
  const visible = items.slice(0, limit)
  if (!items.length)
    return (
      <Empty title="Nenhum podcast encontrado" sub="Confira os filtros ou importe novos episódios." />
    )
  return (
    <>
      {view === 'grid' ? (
        <div className="tileGrid">
          {visible.map((item) => (
            <PodcastTile key={item.show.id} item={item} />
          ))}
        </div>
      ) : (
        <>
          {view === 'table' && (
            <div className="showTable desktopOnly">
              <span>Podcast e autoria</span>
              <span>Última reprodução</span>
              <span>Episódios</span>
              <span>Progresso</span>
            </div>
          )}
          <div className="list">
            {visible.map((item) => (
              <PodcastRow key={item.show.id} item={item} compact={view === 'table'} />
            ))}
          </div>
        </>
      )}
      {limit < items.length && (
        <Button className="loadMore" onClick={() => set(limit + 60)}>
          Mostrar mais
        </Button>
      )}
    </>
  )
}
export function Podcasts() {
  const lib = useData((s) => s.lib),
    archive = useUI((s) => s.page === 'archive'),
    id = useUI((s) => s.id)
  const [order, setOrder] = useState('az'),
    [filter, setFilter] = useState(['incomplete', 'star'].includes(id) ? id : 'all'),
    [category, setCategory] = useState('')
  const shows = useMemo(
    () => summaries(lib).filter((p) => !!p.show.archived === archive),
    [lib, archive],
  )
  const categories = [...new Set(shows.map((p) => p.show.category).filter(Boolean))].sort(
    alphabetical.compare,
  )
  const visible = shows.filter(
    (x) =>
      (!category || x.show.category === category) &&
      (filter === 'all' ||
        (filter === 'unfinished' && !x.last) ||
        (filter === 'incomplete' && x.remaining) ||
        (filter === 'done' && x.episodes.length && !x.remaining) ||
        (filter === 'star' && x.show.favorite)),
  )
  visible.sort((a, b) =>
    order === 'progress'
      ? b.ratio - a.ratio
      : order === 'last'
        ? b.last - a.last
        : order === 'added'
          ? b.added - a.added
          : order === 'date'
            ? b.end.localeCompare(a.end)
            : alphabetical.compare(a.show.name, b.show.name),
  )
  return (
    <>
      <Heading previous="library">
        <ImportButton />
      </Heading>
      <div className="tools">
        <Select
          label="Ordenar podcasts"
          options={{
            az: 'Nome',
            last: 'Ouvidos recentemente',
            added: 'Adição recente',
            date: 'Data de publicação',
            progress: 'Progresso',
          }}
          value={order}
          onChange={setOrder}
        />
        <Select
          label="Filtrar podcasts"
          options={{
            all: 'Todos',
            star: 'Favoritos',
            incomplete: 'Incompletos',
            done: 'Concluídos',
            unfinished: 'Não ouvidos',
          }}
          value={filter}
          onChange={setFilter}
        />
        {categories.length > 0 && (
          <Select
            label="Categoria"
            options={{ '': 'Todas as categorias', ...Object.fromEntries(categories.map((c) => [c, c])) }}
            value={category}
            onChange={setCategory}
          />
        )}
        <ViewPicker />
      </div>
      {archive && !shows.length ? (
        <Empty
          title="Nenhum podcast arquivado"
          icon={<Archive />}
          sub="Você pode arquivar um podcast para ocultá-lo do Início sem perder seus episódios."
        />
      ) : (
        <ShowList items={visible} />
      )}
    </>
  )
}
export function EpisodeBrowser({
  items,
  showPodcast = true,
  defaultOrder = 'recent',
  allowGrid = false,
}: {
  items: Episode[]
  showPodcast?: boolean
  defaultOrder?: Order
  allowGrid?: boolean
}) {
  const progress = useData((s) => s.lib.progress),
    dl = useData((s) => s.downloads),
    { view } = useData(settings)
  const [filter, select] = useState<Filter>('all'),
    [order, sort] = useState<Order>(defaultOrder),
    [season, choose] = useState('')
  const visible = useMemo(
    () =>
      selectEpisodes(
        season ? items.filter((x) => x.season === season) : items,
        progress,
        new Set(dl.filter((x) => x.state === 'ready').map((x) => x.key)),
        filter,
        order,
      ),
    [items, progress, dl, season, filter, order],
  )
  const seasons = [...new Set(items.map((ep) => ep.season || '').filter(Boolean))].sort(
    alphabetical.compare,
  )
  return (
    <>
      <div className="tools">
        <Select
          label="Ordenar episódios"
          value={order}
          onChange={(v) => sort(v as Order)}
          options={orders}
        />
        <Select
          label="Filtrar episódios"
          value={filter}
          onChange={(v) => select(v as Filter)}
          options={episodeFilters}
        />
        {!!seasons.length && (
          <Select
            label="Temporada"
            value={season}
            onChange={choose}
            options={{
              '': 'Todas as temporadas',
              ...Object.fromEntries(seasons.map((s) => [s, 'Temporada ' + s])),
            }}
          />
        )}
      </div>
      {allowGrid && view === 'grid' && visible.length > 0 ? (
        <EpisodeGrid items={visible} />
      ) : (
        <Rows
          key={[filter, order, season].join('-')}
          selectable
          episodes={visible}
          showPodcast={showPodcast}
          compact={view === 'table'}
          title="Nenhum episódio encontrado"
          empty="Tente mudar o filtro ou importar mais episódios."
        />
      )}
    </>
  )
}
export function AllEpisodes() {
  const lib = useData((s) => s.lib)
  const items = useMemo(
    () => Object.values(lib.episodes).filter((e) => !lib.podcasts[e.podcastId]?.archived),
    [lib.episodes, lib.podcasts],
  )
  return (
    <>
      <Heading previous="library">
        <ImportButton />
      </Heading>
      <Section title={count(items.length, 'episódio')} extra={<ViewPicker />}>
        <EpisodeBrowser items={items} allowGrid defaultOrder="added" />
      </Section>
    </>
  )
}
function EpisodeGrid({ items }: { items: Episode[] }) {
  const [limit, set] = useState(48)
  return (
    <>
      <div className="tileGrid">
        {items.slice(0, limit).map((ep) => (
          <CoverTile ep={ep} key={ep.id} />
        ))}
      </div>
      {limit < items.length && (
        <Button className="loadMore" onClick={() => set(limit + 48)}>
          Mostrar mais
        </Button>
      )}
    </>
  )
}
export function Stars() {
  const lib = useData((s) => s.lib)
  const shows = summaries(lib).filter((x) => x.show.favorite)
  const eps = Object.values(lib.episodes).filter((e) => e.favorite)
  return (
    <>
      <Heading previous="library" />
      {shows.length > 0 && (
        <Shelf compact title="Podcasts" onOpen={() => go('podcasts', 'star')}>
          {shows.slice(0, 24).map((s) => (
            <PodcastTile key={s.show.id} item={s} />
          ))}
        </Shelf>
      )}
      {eps.length > 0 && (
        <Section title="Episódios">
          <EpisodeBrowser items={eps} />
        </Section>
      )}
      {!shows.length && !eps.length && (
        <Empty
          title="Sem favoritos"
          sub="Toque no coração para guardar um episódio ou podcast aqui."
          icon={<Heart />}
        />
      )}
    </>
  )
}
export function DetailNav({
  children,
  target = 'library',
  label,
}: {
  children?: ReactNode
  target?: Page
  label?: string
}) {
  return (
    <div className="detailNav">
      <button aria-label={'Voltar · ' + (label ?? names[target])} onClick={() => back(target)}>
        <ArrowLeft size={20} />
        {label ?? names[target]}
      </button>
      <div className="flow">{children}</div>
    </div>
  )
}
export function PlaySet({
  ids,
  label = 'Reproduzir',
  children,
}: {
  ids: string[]
  label?: string
  children?: ReactNode
}) {
  return (
    <div className="flow">
      <Button disabled={!ids.length} className="primary" onClick={() => player.playList(ids)}>
        <Play size={16} fill="currentColor" />
        {label}
      </Button>
      <Button disabled={!ids.length} onClick={() => player.playList(ids, true)}>
        <Shuffle size={17} />
        Aleatório
      </Button>
      {children}
    </div>
  )
}
export function Missing() {
  return (
    <>
      <Heading previous="library" title="Item indisponível" />
      <Empty
        title="Este item está fora da biblioteca"
        sub="Confira a sincronização ou volte para a biblioteca."
      >
        <Button onClick={() => go('library')}>Abrir biblioteca</Button>
      </Empty>
    </>
  )
}
function Description({ text }: { text: string }) {
  const [open, set] = useState(false),
    [truncated, show] = useState(false)
  const box = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el || open) return
    const observer = new ResizeObserver(() => show(el.scrollHeight > el.clientHeight + 1))
    observer.observe(el)
    return () => observer.disconnect()
  }, [open, text])
  return text ? (
    <div className="reading">
      <p ref={box} className={'description ' + (open ? 'show' : '')}>
        {text}
      </p>
      {(truncated || open) && (
        <button className="textAction" onClick={() => set(!open)}>
          {open ? 'Mostrar menos' : 'Ler mais'}
        </button>
      )}
    </div>
  ) : null
}
export function GapList({ show, episodes }: { show: Podcast; episodes: Episode[] }) {
  const missing = gaps(episodes, show.gaps),
    [limit, set] = useState(10)
  if (!missing.length) return null
  return (
    <Section title="Lacunas na coleção">
      {missing.slice(0, limit).map((m) => (
        <div className="listLink" key={m.id}>
          <Info size={19} />
          <div className="clip">
            Possível episódio ausente: {m.number}
            <small>
              {show.name}
              {m.season ? ' · Temporada ' + m.season : ''}
            </small>
          </div>
          <button
            className="textAction"
            onClick={() =>
              void put('podcasts', { ...show, gaps: [...(show.gaps || []), m.id] }, true).catch(warn)
            }
          >
            Ignorar
          </button>
        </div>
      ))}
      {limit < missing.length && <Button onClick={() => set(limit + 20)}>Ver mais lacunas</Button>}
    </Section>
  )
}
export function PodcastDetail() {
  const id = useUI((s) => s.id),
    lib = useData((s) => s.lib)
  const show = lib.podcasts[id]
  const eps = useMemo(
    () =>
      Object.values(lib.episodes)
        .filter((e) => e.podcastId === id)
        .sort(numbered),
    [id, lib.episodes],
  )
  if (!show) return <Missing />
  const s = summarize(show, eps, lib.progress)
  const years = [...new Set([s.first.slice(0, 4), s.end.slice(0, 4)].filter(Boolean))].join('–')
  const available = eps.filter((e) => !lib.progress[e.id]?.completed)
  const playIds = (
    s.resume
      ? [s.resume, ...available.filter((e) => e.id !== s.resume?.id)]
      : available.length
        ? available
        : eps
  ).map((e) => e.id)
  const all = eps.map((e) => e.id)
  return (
    <>
      <DetailNav target={show.archived ? 'archive' : 'podcasts'}>
        <Icon
          label={show.favorite ? 'Remover dos favoritos' : 'Favoritar podcast'}
          onClick={() => like(show)}
          className={show.favorite ? 'accent' : ''}
          aria-pressed={!!show.favorite}
        >
          <Heart size={20} fill={show.favorite ? 'currentColor' : 'none'} />
        </Icon>
        <Icon label="Editar podcast" onClick={() => modal({ type: 'editPodcast', show })}>
          <Pencil size={19} />
        </Icon>
        <Icon label="Adicionar episódios" onClick={() => go('import', id)}>
          <CloudUpload size={20} />
        </Icon>
        <Icon
          label="Baixar episódios"
          disabled={!all.length}
          onClick={() => modal({ type: 'download', items: all })}
        >
          <Download size={19} />
        </Icon>
        <Icon label="Mais opções do podcast" onClick={() => modal({ type: 'showMenu', show })}>
          <Ellipsis size={21} />
        </Icon>
      </DetailNav>
      <div className="artHeader">
        <Cover show={show} large priority />
        <div className="artBody">
          <div className="artTitle">
            <h1>{show.name}</h1>
            {show.author && <p className="author">{show.author}</p>}
          </div>
          <div className="metadata">
            {[show.category, years, count(eps.length, 'episódio'), duration(s.total)]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <Description text={show.description} />
          {all.length > 0 && (
            <div className="metaProgress">
              <ProgressBar value={s.ratio} />
              {s.completed} {s.completed === 1 ? 'ouvido' : 'ouvidos'} ·{' '}
              {s.remaining ? s.remaining + ' para ouvir' : 'Tudo ouvido'}
              {s.left > 0 ? ' · ' + duration(s.left) + ' restantes' : ''}
            </div>
          )}
          {all.length ? (
            <PlaySet ids={playIds} label={s.resume ? 'Continuar' : 'Reproduzir'} />
          ) : (
            <Button onClick={() => go('import', id)}>
              <Plus size={17} />
              Adicionar episódios
            </Button>
          )}
        </div>
      </div>
      {s.resume && (
        <Section title="Continuar ouvindo">
          <EpisodeRow ep={s.resume} showPodcast={false} />
        </Section>
      )}
      <Section title="Episódios">
        <EpisodeBrowser items={eps} showPodcast={false} />
      </Section>
      <GapList show={show} episodes={eps} />
    </>
  )
}
export function BookmarkList({ items }: { items: Bookmark[] }) {
  const lib = useData((s) => s.lib),
    [limit, set] = useState(40)
  if (!items.length)
    return (
      <Empty
        title="Nenhum marcador"
        sub="Use o marcador do reprodutor para guardar um trecho e fazer anotações."
        icon={<BookmarkPlus />}
      />
    )
  return (
    <div className="list">
      {items.slice(0, limit).map((m) => {
        const ep = lib.episodes[m.episodeId]
        return ep ? (
          <div key={m.id} className="listLink bookmarkRow">
            <button className="stamp" onClick={() => void player.play(ep.id, { at: m.position })}>
              <Play size={12} fill="currentColor" />
              {time(m.position)}
            </button>
            <button className="clip" onClick={() => void player.play(ep.id, { at: m.position })}>
              <strong>{m.title}</strong>
              <small>
                {ep.title} · {date(m.added)}
              </small>
              {m.note && <p>{m.note}</p>}
            </button>
            <Icon
              label="Remover marcador"
              onClick={() =>
                confirmAction('Remover marcador?', m.title, 'Remover', () => erase('bookmarks', m.id))
              }
            >
              <Trash2 size={16} />
            </Icon>
          </div>
        ) : null
      })}
      {limit < items.length && (
        <Button className="loadMore" onClick={() => set(limit + 40)}>
          Mostrar mais
        </Button>
      )}
    </div>
  )
}
export function Bookmarks() {
  const items = useData((s) => s.lib.bookmarks)
  return (
    <>
      <Heading previous="library" />
      <BookmarkList items={Object.values(items).sort(byAdded)} />
    </>
  )
}
export function SessionList({ items, detail = false }: { items: Listening[]; detail?: boolean }) {
  const lib = useData((s) => s.lib)
  const [limit, set] = useState(60)
  const rows = items
    .filter((m) => lib.episodes[m.episodeId] && m.elapsed > 0)
    .sort((a, b) => b.ended - a.ended)
  if (!rows.length)
    return (
      <Empty
        title="Sem reproduções registradas"
        icon={<Clock />}
        sub="O histórico registra o tempo que você realmente passou ouvindo."
      />
    )
  return (
    <div className="list">
      {rows.slice(0, limit).map((m, i) => {
        const ep = lib.episodes[m.episodeId],
          show = lib.podcasts[ep.podcastId]
        const changed = !i || dayKey(m.ended) !== dayKey(rows[i - 1].ended)
        return (
          <div key={m.id} className="event">
            {changed && !detail && <h3>{date(m.ended, true)}</h3>}
            <div className="listLink">
              {!detail && (
                <button
                  className="rowImage"
                  onClick={() => go('episode', ep.id)}
                  aria-label={'Ver ' + ep.title}
                >
                  <Cover small show={show} episode={ep} />
                </button>
              )}
              <button className="clip" onClick={() => go('episode', ep.id)}>
                <strong>{detail ? date(m.ended, true) : ep.title}</strong>
                <small>
                  {new Date(m.ended).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}{' '}
                  · {duration(m.elapsed)} de escuta{!detail ? ' · ' + show?.name : ''}
                </small>
              </button>
              <button
                className="stamp"
                aria-label={'Ouvir de ' + time(m.position)}
                onClick={() => void player.play(ep.id, { at: m.position })}
              >
                <Play size={13} fill="currentColor" />
                {time(m.position)}
              </button>
              {!detail && <More ep={ep} />}
            </div>
          </div>
        )
      })}
      {rows.length > limit && (
        <Button className="loadMore" onClick={() => set(limit + 60)}>
          Mostrar mais
        </Button>
      )}
    </div>
  )
}
export function HistoryPage() {
  const items = useData((s) => s.lib.sessions)
  return (
    <>
      <Heading previous="library">
        <Button onClick={() => go('stats')}>Estatísticas</Button>
      </Heading>
      <SessionList items={Object.values(items)} />
    </>
  )
}
export function EpisodeDetail() {
  const id = useUI((s) => s.id),
    ep = useData((s) => s.lib.episodes[id])
  return ep ? <EpisodeDetails ep={ep} /> : <Missing />
}
export function FileInfo({ ep }: { ep: Episode }) {
  const f = ep.file
  const details = [
    ['Nome original', f.originalName || f.name],
    ['Nome atual', f.originalName && f.name !== f.originalName ? f.name : ''],
    [
      'Origem',
      {
        demo: 'Acervo de demonstração',
        drive: 'Google Drive',
        local: 'Neste navegador',
        rss: 'Feed RSS',
      }[f.provider],
    ],
    ['Tamanho', f.size ? size(f.size) : 'Desconhecido'],
    ['Formato', f.codec || suffix(f)],
    ['Tipo', f.mime],
    ['Taxa de bits', f.bitrate ? number(f.bitrate / 1000, 0) + ' kbps' : ''],
    ['Amostragem', f.sampleRate ? number(f.sampleRate / 1000) + ' kHz' : ''],
    ['Artista', f.artist],
    ['Álbum', f.album],
    ['Gênero', f.genre],
    ['Identificador do Drive', f.provider === 'drive' ? f.key : ''],
    ['Versão', f.provider === 'drive' ? f.version : ''],
    ['Soma de verificação', f.checksum],
    ['Adicionado em', date(ep.added)],
    ['Duração', ep.duration ? time(ep.duration) : 'Desconhecida'],
  ]
  return (
    <dl className="factGrid">
      {details.map(([key, value]) =>
        value ? (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
function EpisodeDetails({ ep }: { ep: Episode }) {
  const offline = useOffline(ep),
    lib = useData((s) => s.lib),
    pg = lib.progress[ep.id]
  const playing = usePlayback((s) => s.id === ep.id && s.playing)
  const show = lib.podcasts[ep.podcastId]
  const marks = Object.values(lib.bookmarks)
    .filter((b) => b.episodeId === ep.id)
    .sort((a, b) => a.position - b.position)
  const sessions = Object.values(lib.sessions).filter((l) => l.episodeId === ep.id)
  return (
    <>
      <DetailNav target="episodes">
        <HeartButton ep={ep} />
        <Icon label="Editar episódio" onClick={() => modal({ type: 'editEpisode', episode: ep })}>
          <Pencil size={19} />
        </Icon>
        <More ep={ep} />
      </DetailNav>
      <div className="artHeader">
        <Cover episode={ep} show={show} large priority />
        <div className="artBody">
          <div className="artTitle">
            <h1>{ep.title}</h1>
            <button className="author" onClick={() => go('podcast', show.id)}>
              {show?.name}
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="metadata">
            {[
              ep.season ? 'Temporada ' + ep.season : '',
              ep.number ? 'Episódio ' + ep.number : '',
              ep.published ? date(ep.published, true) : ep.year ? String(ep.year) : 'Sem data',
              duration(ep.duration),
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
          {ep.file.missing && (
            <p className="error">Arquivo original indisponível. Os dados do episódio foram mantidos.</p>
          )}
          {pg && (
            <div className="metaProgress">
              <ProgressBar value={pg.completed ? 1 : pg.position / (ep.duration || pg.duration)} />
              {pg.completed
                ? 'Ouvido'
                : time(pg.position) +
                  ' · Faltam ' +
                  duration(Math.max(0, (ep.duration || pg.duration) - pg.position))}
            </div>
          )}
          <div className="flow">
            <Button
              className="primary"
              onClick={() => (playing ? player.pause() : void player.play(ep.id))}
            >
              {playing ? (
                <Pause size={17} fill="currentColor" />
              ) : (
                <Play size={17} fill="currentColor" />
              )}
              {playing
                ? 'Pausar'
                : inProgress(pg)
                  ? 'Continuar'
                  : pg?.completed
                    ? 'Ouvir de novo'
                    : 'Reproduzir'}
            </Button>
            <Button
              onClick={() => (offline ? go('downloads') : modal({ type: 'download', items: [ep.id] }))}
            >
              {offline ? <Check size={17} /> : <Download size={17} />}
              {offline ? 'Disponível offline' : 'Baixar'}
            </Button>
            <Icon label="Reproduzir a seguir" onClick={() => addQueue([ep.id], true)}>
              <ListEnd size={20} />
            </Icon>
          </div>
        </div>
      </div>
      <Section title="Sobre o episódio">
        <p className="reading">{ep.description || 'Este episódio ainda não tem descrição.'}</p>
      </Section>
      <Section
        title="Marcadores"
        extra={
          <button
            className="textAction"
            onClick={() =>
              modal({
                type: 'addBookmark',
                episode: ep,
                at: playback().id === ep.id ? playback().position : pg?.position || 0,
              })
            }
          >
            <BookmarkPlus size={17} />
            Adicionar
          </button>
        }
      >
        {marks.length ? (
          <BookmarkList items={marks} />
        ) : (
          <p className="note">Guarde um momento para ouvir de novo.</p>
        )}
      </Section>
      <Section title="Arquivo original">
        <FileInfo ep={ep} />
      </Section>
      <Section title="Histórico">
        <SessionList detail items={sessions} />
      </Section>
    </>
  )
}
export function PlaylistPage() {
  const id = useUI((s) => s.id),
    lib = useData((s) => s.lib)
  const list = lib.playlists[id]
  if (!list) return <Missing />
  const items = list.items.map((i) => lib.episodes[i]).filter(Boolean)
  const ids = items.map((e) => e.id)
  const reorder = (i: number, d: number) =>
    void put('playlists', { ...list, items: move(ids, i, i + d) }, true).catch(warn)
  return (
    <>
      <DetailNav>
        <Icon label="Editar playlist" onClick={() => modal({ type: 'editPlaylist', list })}>
          <Pencil size={19} />
        </Icon>
        <Icon
          label="Adicionar episódios à playlist"
          onClick={() => modal({ type: 'chooseEpisodes', list })}
        >
          <Plus size={20} />
        </Icon>
        <Icon
          label="Excluir playlist"
          onClick={() =>
            confirmAction(
              'Excluir playlist?',
              'Os episódios de “' + list.name + '” continuarão na biblioteca.',
              'Excluir',
              async () => {
                await erase('playlists', list.id)
                go('library')
              },
            )
          }
        >
          <Trash2 size={19} />
        </Icon>
      </DetailNav>
      <div className="artHeader">
        <ListArt list={list} large />
        <div className="artBody">
          <div className="metadata">
            Playlist · {count(items.length, 'episódio')} ·{' '}
            {duration(items.reduce((n, e) => n + e.duration, 0))}
          </div>
          <h1>{list.name}</h1>
          <PlaySet ids={ids}>
            <Icon disabled={!ids.length} label="Adicionar playlist à fila" onClick={() => addQueue(ids)}>
              <ListEnd size={20} />
            </Icon>
            <Icon
              label="Baixar playlist"
              disabled={!ids.length}
              onClick={() => modal({ type: 'download', items: ids })}
            >
              <Download size={19} />
            </Icon>
          </PlaySet>
        </div>
      </div>
      <Section
        title="Episódios"
        extra={
          <Button className="clear" onClick={() => modal({ type: 'chooseEpisodes', list })}>
            <Plus size={17} />
            Adicionar
          </Button>
        }
      >
        <Rows
          episodes={items}
          playlist={list}
          actions={(_, i) => (
            <span className="reorder">
              <Icon label="Mover para cima" disabled={!i} onClick={() => reorder(i, -1)}>
                <ArrowUp size={16} />
              </Icon>
              <Icon
                label="Mover para baixo"
                disabled={i + 1 === items.length}
                onClick={() => reorder(i, 1)}
              >
                <ArrowDown size={16} />
              </Icon>
            </span>
          )}
        />
      </Section>
    </>
  )
}
