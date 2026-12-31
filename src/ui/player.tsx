import { useState, useEffect, useMemo, useRef, type CSSProperties } from 'react'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  ListMusic,
  Maximize2,
  Timer,
  ChevronDown,
  Repeat1,
  Shuffle,
  ArrowUp,
  ArrowDown,
  X,
  BookmarkPlus,
  Download,
  CheckCircle2,
  GripVertical,
  RefreshCw,
  ListEnd,
  LoaderCircle,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react'
import { time, number, move, shuffle } from '@/core/format'
import { player, usePlayback } from '@/media/engine'
import { useData, queue, setQueue, settings, warn } from '@/data/store'
import { type Episode } from '@/core/model'
import { Icon, ProgressBar, Range, Cover, Overlay, MenuButton, Button, Empty, Section } from './base'
import { More, HeartButton, useOffline } from './episodes'
import { modal, setUI, useUI, go, close } from './nav'
export function Seek({ large = false }: { large?: boolean }) {
  const value = usePlayback((s) => s.position),
    total = usePlayback((s) => s.duration)
  return (
    <div className={'seek ' + (large ? 'large' : '')}>
      {!large && (
        <span className="miniProgress">
          <ProgressBar value={total ? value / total : 0} />
        </span>
      )}
      <time>{time(value)}</time>
      <Range
        value={value}
        max={total}
        onChange={(v) => player.seek(v)}
        label="Posição de reprodução"
        read={time}
        step={100}
      />
      <time>−{time(Math.max(0, total - value))}</time>
    </div>
  )
}
function Skip({ back = false }: { back?: boolean }) {
  const seconds = useData((s) => (back ? settings(s).back : settings(s).forward))
  const Arrow = back ? RotateCcw : RotateCw
  return (
    <Icon
      className="skip"
      label={(back ? 'Voltar ' : 'Avançar ') + seconds + ' segundos'}
      onClick={() => player.skip((back ? -1 : 1) * seconds)}
    >
      <Arrow size={25} strokeWidth={1.7} />
      <span>{seconds}</span>
    </Icon>
  )
}
function MainPlay() {
  const playing = usePlayback((s) => s.playing),
    loading = usePlayback((s) => ['loading', 'buffering'].includes(s.status))
  return (
    <Icon className="mainPlay" label={playing ? 'Pausar' : 'Reproduzir'} onClick={() => player.toggle()}>
      {loading ? (
        <LoaderCircle className="spin" size={21} />
      ) : playing ? (
        <Pause size={21} strokeWidth={2} fill="currentColor" />
      ) : (
        <Play size={21} strokeWidth={1.25} fill="currentColor" />
      )}
    </Icon>
  )
}
function Controls() {
  const next = useData((s) => queue(s).items.length > 0)
  return (
    <div className="transport">
      <Icon label="Episódio anterior" className="track" onClick={() => player.previous()}>
        <SkipBack size={20} fill="currentColor" />
      </Icon>
      <Skip back />
      <MainPlay />
      <Skip />
      <Icon label="Próximo episódio" disabled={!next} className="track" onClick={() => player.next()}>
        <SkipForward size={20} fill="currentColor" />
      </Icon>
    </div>
  )
}
function Volume() {
  const vol = usePlayback((s) => s.volume),
    muted = usePlayback((s) => s.muted)
  return (
    <div className="volume">
      <Icon label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => player.mute()}>
        {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
      </Icon>
      <Range
        label="Volume"
        value={muted ? 0 : vol}
        max={1}
        step={0.01}
        onChange={(n) => player.volume(n)}
        read={(v) => Math.round(v * 100) + '%'}
      />
    </div>
  )
}
function Speed() {
  const value = usePlayback((s) => s.speed)
  return (
    <Icon
      label={'Velocidade de reprodução · ' + number(value, 2) + '×'}
      className="speed"
      onClick={() => modal({ type: 'speed' })}
    >
      {number(value, 2)}×
    </Icon>
  )
}
function Sleep() {
  const sleep = usePlayback((s) => s.sleep)
  const [now, set] = useState(0)
  useEffect(() => {
    if (typeof sleep === 'number') {
      const handle = setInterval(() => set(Date.now()), 1000)
      return () => clearInterval(handle)
    }
  }, [sleep])
  return (
    <Icon
      label={
        !sleep
          ? 'Temporizador'
          : sleep === 'end'
            ? 'Temporizador · Fim do episódio'
            : 'Temporizador ativo · ' + (now ? time(Math.max(0, sleep - now)) : 'Ativo')
      }
      className={sleep ? 'accent activeTimer' : ''}
      onClick={() => modal({ type: 'sleep' })}
    >
      <Timer size={21} />
      {sleep && <small aria-hidden>{sleep === 'end' ? 'Fim' : now ? time(sleep - now) : 'Ativo'}</small>}
    </Icon>
  )
}
function QueueToggle() {
  return (
    <Icon label="Fila de reprodução" onClick={() => setUI({ queueOpen: true })}>
      <ListMusic size={22} />
    </Icon>
  )
}
export function PlaybackDialogs({ mode }: { mode: 'speed' | 'sleep' }) {
  const speed = usePlayback((s) => s.speed),
    sleep = usePlayback((s) => s.sleep)
  const [value, set] = useState('20')
  const setTimer = (v?: number | 'end') => {
    player.sleep(v)
    close()
  }
  return mode === 'speed' ? (
    <Overlay title="Velocidade de reprodução" onClose={close}>
      <div className="speedChoices">
        {Array.from({ length: 11 }, (_, i) => 0.5 + i * 0.25).map((n) => (
          <button
            className={n === speed ? 'on' : ''}
            aria-pressed={n === speed}
            key={n}
            onClick={() => {
              player.speed(n)
              close()
            }}
          >
            {number(n, 2)}×
          </button>
        ))}
      </div>
      <p className="hint">A velocidade específica deste podcast pode ser alterada em Editar podcast.</p>
    </Overlay>
  ) : (
    <Overlay title="Temporizador" onClose={close}>
      <div className="menu">
        {sleep && (
          <MenuButton className="accent" onClick={() => setTimer()}>
            Desativar temporizador
          </MenuButton>
        )}
        {[5, 10, 15, 30, 45, 60].map((n) => (
          <MenuButton key={n} onClick={() => setTimer(n)}>
            {n} minutos
          </MenuButton>
        ))}
        <MenuButton active={sleep === 'end'} onClick={() => setTimer('end')}>
          Fim do episódio
        </MenuButton>
      </div>
      <form
        className="customTimer"
        onSubmit={(e) => {
          e.preventDefault()
          setTimer(+value)
        }}
      >
        <input
          aria-label="Duração em minutos"
          type="number"
          min={1}
          max={1440}
          required
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        min<Button type="submit">Definir</Button>
      </form>
    </Overlay>
  )
}
function PlayError() {
  const msg = usePlayback((s) => s.error)
  return msg ? (
    <button className="playError" onClick={() => void player.resume()}>
      <RefreshCw size={16} />
      {msg}
    </button>
  ) : null
}
export function PlayerBar() {
  const id = usePlayback((s) => s.id)
  const ep = useData((s) => s.lib.episodes[id || ''])
  const show = useData((s) => s.lib.podcasts[ep?.podcastId])
  const expand = () => setUI({ expanded: true })
  if (!ep || !show) return null
  return (
    <footer className="playerBar">
      <PlayError />
      <div className="barInfo">
        <button className="nowArt" onClick={expand} aria-label="Abrir reprodutor">
          <Cover show={show} episode={ep} small />
        </button>
        <button className="nowName clip" onClick={expand}>
          <strong>{ep.title}</strong>
          <small>{show.name}</small>
        </button>
        <HeartButton ep={ep} />
        <More ep={ep} />
      </div>
      <div className="barCenter">
        <Controls />
        <Seek />
      </div>
      <div className="barOptions">
        <Speed />
        <Sleep />
        <Volume />
        <span className="optionLine" />
        <QueueToggle />
        <Icon label="Expandir reprodutor" onClick={expand}>
          <Maximize2 size={18} />
        </Icon>
      </div>
      <div className="mobileControls">
        <MainPlay />
        <Skip />
      </div>
    </footer>
  )
}
function QueueList({ wide = false }: { wide?: boolean }) {
  const q = useData(queue)
  const [limit, setLimit] = useState(60)
  const entries = useData((s) => s.lib.episodes)
  const shows = useData((s) => s.lib.podcasts)
  const ids = useMemo(() => q.items.filter((id) => !!entries[id]), [entries, q.items])
  const rows = ids.slice(0, limit).map((id) => entries[id])
  const drag = useRef(-1)
  const reorder = (a: number, b: number) => void setQueue({ ...q, items: move(ids, a, b) }).catch(warn)
  return (
    <div className="queueList">
      <div className="queueActions">
        {wide && <h2>A seguir</h2>}
        <Icon
          className={q.repeat ? 'accent' : ''}
          label="Repetir episódio"
          aria-pressed={q.repeat}
          onClick={() => void setQueue({ ...q, repeat: !q.repeat }).catch(warn)}
        >
          <Repeat1 size={21} />
        </Icon>
        <Icon
          label="Embaralhar fila"
          disabled={rows.length < 2}
          onClick={() => void setQueue({ ...q, items: shuffle(ids) }).catch(warn)}
        >
          <Shuffle size={19} />
        </Icon>
        <button
          className="accent"
          disabled={!rows.length}
          onClick={() => void setQueue({ ...q, items: [] }).catch(warn)}
        >
          Limpar
        </button>
      </div>
      {rows.length === 0 && (
        <Empty title="Fila vazia" sub="Adicione episódios pelo menu de opções." icon={<ListEnd />} />
      )}
      {rows.map((ep, i) => (
        <div
          key={ep.id}
          className="qItem"
          draggable
          onDragStart={() => {
            drag.current = i
          }}
          onDragEnd={() => {
            drag.current = -1
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (drag.current >= 0) reorder(drag.current, i)
          }}
        >
          <GripVertical size={16} className="grip" />
          <button className="qTrack" onClick={() => void player.play(ep.id)}>
            <Cover show={shows[ep.podcastId]} episode={ep} small />
            <div className="clip">
              <strong>{ep.title}</strong>
              <small>{shows[ep.podcastId]?.name}</small>
            </div>
          </button>
          <Icon label="Mover para cima" disabled={i === 0} onClick={() => reorder(i, i - 1)}>
            <ArrowUp size={17} />
          </Icon>
          <Icon
            label="Mover para baixo"
            disabled={i === ids.length - 1}
            onClick={() => reorder(i, i + 1)}
          >
            <ArrowDown size={17} />
          </Icon>
          <Icon
            label="Tirar da fila"
            onClick={() => void setQueue({ ...q, items: ids.filter((id) => id !== ep.id) }).catch(warn)}
          >
            <X size={16} />
          </Icon>
        </div>
      ))}
      {ids.length > limit && (
        <Button className="loadMore" onClick={() => setLimit((n) => n + 60)}>
          Mostrar mais da fila
        </Button>
      )}
    </div>
  )
}
function OfflineAction({ ep }: { ep: Episode }) {
  const offline = useOffline(ep)
  return (
    <Icon
      label={offline ? 'Disponível offline' : 'Baixar para ouvir offline'}
      className={offline ? 'accent' : ''}
      onClick={() => {
        if (offline) go('downloads')
        else modal({ type: 'download', items: [ep.id] })
      }}
    >
      {offline ? <CheckCircle2 size={23} /> : <Download size={22} />}
    </Icon>
  )
}
function Expanded({ ep }: { ep: Episode }) {
  const show = useData((s) => s.lib.podcasts[ep.podcastId])
  const [color, setColor] = useState('')
  const drag = useRef(0)
  const [detail, setDetail] = useState(false)
  useEffect(() => {
    if (!show?.artwork && !ep.artwork) return
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(image, 0, 0, 1, 1)
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      setColor('rgb(' + [r, g, b].join(',') + ')')
    }
    image.src = ep.artwork || show.artwork || ''
    return () => {
      image.onload = null
    }
  }, [show, ep.artwork])
  const minimize = () => setUI({ expanded: false })
  return (
    <Overlay title="Reproduzindo agora" hideTitle className="expanded" onClose={minimize}>
      <div className="fullPlayer" style={{ '--tone': color || 'var(--surface)' } as CSSProperties}>
        <div
          className="expandHeader"
          onTouchStart={(e) => {
            drag.current = e.touches[0].clientY
          }}
          onTouchEnd={(e) => {
            if (e.changedTouches[0].clientY - drag.current > 60) minimize()
          }}
        >
          <Icon label="Minimizar reprodutor" onClick={minimize}>
            <ChevronDown size={26} />
          </Icon>
          <span>Reproduzindo agora</span>
          <More ep={ep} />
        </div>
        <div className="fullContent">
          <div className="listen">
            <div className="albumSpace">
              <Cover episode={ep} show={show} large priority />
            </div>
            <div className="listeningInfo">
              <button className="clip" onClick={() => go('episode', ep.id)}>
                <strong title={ep.title}>{ep.title}</strong>
                <small>{show?.name}</small>
              </button>
              <HeartButton ep={ep} />
            </div>
            <Seek large />
            <Controls />
            <div className="listenTools">
              <Speed />
              <Sleep />
              <Icon
                label="Adicionar marcador"
                onClick={() => modal({ type: 'addBookmark', episode: ep })}
              >
                <BookmarkPlus size={22} />
              </Icon>
              <OfflineAction ep={ep} />
              <QueueToggle />
            </div>
            <PlayError />
          </div>
          <div className="listenDetails">
            <Section title="Sobre o episódio" onOpen={() => go('episode', ep.id)}>
              <p>{ep.description || show?.description || 'Sem descrição.'}</p>
            </Section>
            <QueueList wide />
          </div>
        </div>
        <button className="detailMobile" onClick={() => setDetail(true)}>
          Sobre o episódio <ChevronRight size={17} />
        </button>
        {detail && (
          <Overlay title="Sobre o episódio" onClose={() => setDetail(false)}>
            <p className="prose">{ep.description || show?.description || 'Sem descrição.'}</p>
            <Button onClick={() => go('episode', ep.id)}>
              <ChevronLeft size={17} />
              Ver episódio
            </Button>
          </Overlay>
        )}
      </div>
    </Overlay>
  )
}
export function PlayerLayers() {
  const expanded = useUI((s) => s.expanded),
    queueOpen = useUI((s) => s.queueOpen)
  const id = usePlayback((s) => s.id)
  const ep = useData((s) => s.lib.episodes[id || ''])
  return (
    <>
      {expanded && ep && <Expanded key={ep.id} ep={ep} />}
      {queueOpen && (
        <Overlay
          title="Fila de reprodução"
          className="queueSheet"
          onClose={() => setUI({ queueOpen: false })}
        >
          <QueueList />
        </Overlay>
      )}
    </>
  )
}
