import { memo, useRef, useState, type MouseEvent } from 'react'
import {
  Check,
  CircleCheck,
  CloudOff,
  Download,
  Ellipsis,
  Heart,
  ListEnd,
  ListPlus,
  Pause,
  Play,
  SquareCheck,
  Trash2,
  Pencil,
  ChevronRight,
  Clock3,
} from 'lucide-react'
import { fileKey, type Episode, type Playlist } from '@/core/model'
import { count, date, duration } from '@/core/format'
import { inProgress, type Summary } from '@/core/library'
import { useData, put, warn } from '@/data/store'
import { addQueue, completed, favorite, removeEpisodes } from '@/data/actions'
import { player, usePlayback } from '@/media/engine'
import { Button, Cover, Empty, Icon, ProgressBar } from './base'
import { go, modal, confirmAction } from './nav'
export function useOffline(ep: Episode) {
  return useData(
    (s) =>
      ep.file.provider === 'local' ||
      s.downloads.some((x) => x.id === ep.id && x.key === fileKey(ep.file) && x.state === 'ready'),
  )
}
function useLongPress(open: () => void) {
  const start = useRef<ReturnType<typeof setTimeout>>(undefined),
    active = useRef(false)
  const clear = () => clearTimeout(start.current)
  return {
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      open()
    },
    onTouchStart: () => {
      active.current = false
      clear()
      start.current = setTimeout(() => {
        active.current = true
        open()
      }, 540)
    },
    onTouchEnd: clear,
    onTouchMove: clear,
    onTouchCancel: clear,
    onClickCapture: (e: MouseEvent) => {
      if (active.current) {
        active.current = false
        e.stopPropagation()
        e.preventDefault()
      }
    },
  }
}
export function More({ ep }: { ep: Episode }) {
  return (
    <Icon
      label={'Mais opções de ' + ep.title}
      className="more"
      onClick={(e) => {
        e.stopPropagation()
        modal({ type: 'menu', episode: ep })
      }}
    >
      <Ellipsis size={20} />
    </Icon>
  )
}
export function HeartButton({ ep }: { ep: Episode }) {
  return (
    <Icon
      label={ep.favorite ? 'Remover dos favoritos' : 'Favoritar episódio'}
      className={ep.favorite ? 'accent' : ''}
      aria-pressed={!!ep.favorite}
      onClick={() => favorite(ep)}
    >
      <Heart size={20} fill={ep.favorite ? 'currentColor' : 'none'} />
    </Icon>
  )
}
function play(ep: Episode) {
  if (usePlayback.getState().id === ep.id) player.toggle()
  else void player.play(ep.id)
}
export function CoverTile({
  ep,
  resume = false,
  priority = false,
}: {
  ep: Episode
  resume?: boolean
  priority?: boolean
}) {
  const show = useData((s) => s.lib.podcasts[ep.podcastId])
  const p = useData((s) => s.lib.progress[ep.id])
  const playing = usePlayback((s) => s.id === ep.id && s.playing)
  const open = useLongPress(() => modal({ type: 'menu', episode: ep }))
  if (!show) return null
  return (
    <article className="tile" {...open}>
      <button
        className="tileArt"
        aria-label={(playing ? 'Pausar ' : resume ? 'Continuar ' : 'Reproduzir ') + ep.title}
        onClick={() => play(ep)}
      >
        <Cover show={show} episode={ep} priority={priority} />
        <span className={'playDisc ' + (playing ? 'visible' : '')}>
          {playing ? <Pause size={18} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </span>
      </button>
      <div className="tileInfo">
        <div className="clip">
          <button className="tileTitle" title={ep.title} onClick={() => go('episode', ep.id)}>
            {ep.title}
          </button>
          <button className="tileSub" onClick={() => go('podcast', show.id)}>
            {show.name}
          </button>
        </div>
        <More ep={ep} />
      </div>
      {resume && p && (
        <button className="tileProgress" onClick={() => play(ep)}>
          <ProgressBar value={p.position / (ep.duration || p.duration)} />
          <span>Faltam {duration(Math.max(0, (ep.duration || p.duration) - p.position))}</span>
        </button>
      )}
    </article>
  )
}
export function PodcastTile({ item, info = true }: { item: Summary; info?: boolean }) {
  const { show, episodes, remaining } = item
  return (
    <article className="tile podcastTile">
      <button className="tileArt" aria-label={show.name} onClick={() => go('podcast', show.id)}>
        <Cover show={show} />
      </button>
      <div className="tileInfo">
        <div className="clip">
          <button className="tileTitle" onClick={() => go('podcast', show.id)} title={show.name}>
            {show.name}
          </button>
          <span className="tileSub">
            {info
              ? count(episodes.length, 'ep.', 'eps.') +
                ' · ' +
                (remaining ? remaining + ' para ouvir' : 'Tudo ouvido')
              : show.author}
          </span>
        </div>
        {show.favorite && <Heart className="accent" size={15} fill="currentColor" />}
      </div>
    </article>
  )
}
export function ListArt({ list, large = false }: { list: Playlist; large?: boolean }) {
  const entries = useData((s) => s.lib.episodes),
    shows = useData((s) => s.lib.podcasts)
  const items: Episode[] = []
  for (const id of list.items) {
    if (entries[id]) items.push(entries[id])
    if (items.length === 4 || list.artwork) break
  }
  if (items.length < 4 || list.artwork)
    return (
      <Cover
        src={list.artwork}
        name={list.name}
        show={items[0] && shows[items[0].podcastId]}
        small={!large}
        large={large}
      />
    )
  return (
    <span className="collage">
      {items.map((e) => (
        <Cover key={e.id} episode={e} show={shows[e.podcastId]} small={!large} />
      ))}
    </span>
  )
}
export function Playlists({ lists }: { lists: Playlist[] }) {
  const [limit, setLimit] = useState(60)
  return (
    <div className="list">
      {lists.slice(0, limit).map((l) => (
        <button key={l.id} className="listLink" onClick={() => go('playlist', l.id)}>
          <span className="listImage">
            <ListArt list={l} />
          </span>
          <div className="clip">
            <strong>{l.name}</strong>
            <small>{count(l.items.length, 'episódio')}</small>
          </div>
          <ChevronRight size={18} />
        </button>
      ))}
      {lists.length > limit && (
        <Button className="loadMore" onClick={() => setLimit((n) => n + 60)}>
          Mostrar mais playlists
        </Button>
      )}
    </div>
  )
}
export function PodcastRow({ item, compact = false }: { item: Summary; compact?: boolean }) {
  const { show, remaining, episodes, last, ratio } = item
  return (
    <button className={'listLink ' + (compact ? 'dense' : '')} onClick={() => go('podcast', show.id)}>
      <Cover show={show} small />
      <span className="clip">
        <strong>{show.name}</strong>
        <small>{show.author || show.category || 'Sem autor'}</small>
      </span>
      <span className="desktopMeta">{last ? date(last) : 'Ainda não ouvido'}</span>
      <span className="showCount">
        {count(episodes.length, 'episódio')}
        <small>{remaining ? remaining + ' para ouvir' : 'Tudo ouvido'}</small>
      </span>
      <ProgressBar value={ratio} />
      <ChevronRight size={17} />
    </button>
  )
}
export function EpisodeRow({
  ep,
  compact = false,
  selecting = false,
  selected = false,
  onSelect,
  showPodcast = true,
  playlist,
  children,
}: {
  ep: Episode
  compact?: boolean
  selecting?: boolean
  selected?: boolean
  onSelect?: (e: MouseEvent) => void
  showPodcast?: boolean
  playlist?: Playlist
  children?: React.ReactNode
}) {
  const show = useData((s) => s.lib.podcasts[ep.podcastId])
  const pg = useData((s) => s.lib.progress[ep.id])
  const offline = useOffline(ep)
  const current = usePlayback((s) => s.id === ep.id)
  const playing = usePlayback((s) => s.playing && s.id === ep.id)
  const long = useLongPress(() => modal({ type: 'menu', episode: ep }))
  const active = inProgress(pg)
  if (!show) return null
  const metadata = [
    showPodcast ? show.name : '',
    ep.number ? 'Nº ' + ep.number : '',
    ep.published ? date(ep.published) : ep.year ? String(ep.year) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  function click(e: MouseEvent) {
    if (onSelect && (selecting || e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault()
      e.stopPropagation()
      onSelect(e)
      return
    }
  }
  return (
    <article
      className={
        'episodeRow ' +
        (compact ? 'dense ' : '') +
        (selected ? 'selected ' : '') +
        (current ? 'current' : '')
      }
      {...long}
      onClickCapture={(e) => {
        long.onClickCapture(e)
        if (!e.defaultPrevented) click(e)
      }}
    >
      {selecting && (
        <input type="checkbox" aria-label={'Selecionar ' + ep.title} checked={selected} readOnly />
      )}
      <button
        className="rowImage"
        onClick={() => play(ep)}
        aria-label={(playing ? 'Pausar ' : 'Reproduzir ') + ep.title}
      >
        <Cover show={show} episode={ep} small />
        <span className={playing ? 'isPlaying' : ''}>
          {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </span>
      </button>
      <button className="rowName clip" onClick={() => go('episode', ep.id)}>
        <strong title={ep.title}>{ep.title}</strong>
        <small>
          {metadata}
          <span className="miniLength">
            {pg?.completed
              ? ' · Ouvido'
              : active
                ? ' · Faltam ' + duration(Math.max(0, (ep.duration || pg.duration) - pg.position))
                : ep.duration
                  ? ' · ' + duration(ep.duration)
                  : ''}
          </span>
        </small>
        {active && <ProgressBar value={pg.position / (ep.duration || pg.duration)} />}
      </button>
      <span className="rowFlags">
        {children}
        {ep.file.missing && <CloudOff aria-label="Arquivo ausente" size={16} />}
        {ep.favorite && <Heart size={15} className="accent" fill="currentColor" aria-label="Favorito" />}
        {offline && <CircleCheck className="downloaded" size={17} aria-label="Disponível offline" />}
      </span>
      <span className="rowTime">
        {pg?.completed ? (
          <span className="inlineLabel">
            <Check size={15} />
            Ouvido
          </span>
        ) : active ? (
          'Faltam ' + duration(Math.max(0, (ep.duration || pg.duration) - pg.position))
        ) : (
          duration(ep.duration)
        )}
        {active && <ProgressBar value={pg.position / (ep.duration || pg.duration)} />}
      </span>
      {playlist && (
        <Icon
          label="Retirar da playlist"
          onClick={() => {
            void put(
              'playlists',
              { ...playlist, items: playlist.items.filter((id) => id !== ep.id) },
              true,
            ).catch(warn)
          }}
        >
          <XIcon />
        </Icon>
      )}
      {!selecting && <More ep={ep} />}
    </article>
  )
}
function XIcon() {
  return <Trash2 size={17} />
}
export const Rows = memo(function Rows({
  episodes,
  title = 'Nenhum episódio por aqui',
  compact = false,
  showPodcast = true,
  selectable = false,
  playlist,
  empty,
  actions,
}: {
  episodes: Episode[]
  title?: string
  compact?: boolean
  showPodcast?: boolean
  selectable?: boolean
  playlist?: Playlist
  empty?: string
  actions?: (ep: Episode, i: number) => React.ReactNode
}) {
  const [limit, setLimit] = useState(60)
  const [selection, select] = useState<Set<string> | undefined>()
  const anchor = useRef<number>(-1)
  if (!episodes.length) return <Empty title={title} sub={empty} icon={<Clock3 />} />
  const ids = selection ? [...selection] : []
  const flip = (e: MouseEvent, i: number) => {
    const next = new Set(selection || [])
    if (e.shiftKey && anchor.current >= 0)
      for (const ep of episodes.slice(Math.min(anchor.current, i), Math.max(anchor.current, i) + 1))
        next.add(ep.id)
    else {
      const key = episodes[i].id
      if (next.has(key)) next.delete(key)
      else next.add(key)
    }
    anchor.current = i
    select(next)
  }
  const run = (fn: () => void) => {
    fn()
    select(undefined)
  }
  return (
    <div className={'rows ' + (selectable ? 'selectable' : '')}>
      {selectable && (
        <div className="rowTools">
          {selection ? (
            <>
              <button
                onClick={() =>
                  select(new Set(ids.length === episodes.length ? [] : episodes.map((e) => e.id)))
                }
              >
                {ids.length === episodes.length ? 'Desmarcar todos' : 'Selecionar todos'}
              </button>
              <b>{ids.length}</b>
              {ids.length > 0 && (
                <>
                  <Icon label="Adicionar à fila" onClick={() => run(() => addQueue(ids))}>
                    <ListEnd size={19} />
                  </Icon>
                  <Icon
                    label="Adicionar à playlist"
                    onClick={() => run(() => modal({ type: 'addToList', items: ids }))}
                  >
                    <ListPlus size={19} />
                  </Icon>
                  <Icon
                    label="Baixar selecionados"
                    onClick={() => run(() => modal({ type: 'download', items: ids }))}
                  >
                    <Download size={18} />
                  </Icon>
                  <Icon
                    label="Editar em lote"
                    onClick={() => run(() => modal({ type: 'bulk', items: ids }))}
                  >
                    <Pencil size={17} />
                  </Icon>
                  <Icon label="Marcar como ouvidos" onClick={() => run(() => completed(ids, true))}>
                    <Check size={18} />
                  </Icon>
                  <Icon
                    label="Remover da biblioteca"
                    onClick={() =>
                      run(() =>
                        confirmAction(
                          'Remover da biblioteca?',
                          count(ids.length, 'episódio') + '. Os originais no Drive serão preservados.',
                          'Remover',
                          () => removeEpisodes(ids),
                        ),
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </Icon>
                </>
              )}
              <button className="push" onClick={() => select(undefined)}>
                Cancelar
              </button>
            </>
          ) : (
            <button className="push" onClick={() => select(new Set())}>
              <SquareCheck size={16} />
              Selecionar
            </button>
          )}
        </div>
      )}
      {episodes.slice(0, limit).map((ep, i) => (
        <EpisodeRow
          key={ep.id}
          ep={ep}
          selected={selection?.has(ep.id)}
          selecting={!!selection}
          onSelect={selectable ? (e) => flip(e, i) : undefined}
          showPodcast={showPodcast}
          compact={compact}
          playlist={playlist}
        >
          {actions?.(ep, i)}
        </EpisodeRow>
      ))}
      {limit < episodes.length && (
        <Button className="loadMore" onClick={() => setLimit(limit + 60)}>
          Mostrar mais {Math.min(60, episodes.length - limit)}
        </Button>
      )}
    </div>
  )
})
