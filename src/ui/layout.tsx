'use client'
import { PullRefresh } from './refresh'
import { ImportStatus } from './import'
import { readDrop } from '@/import/folders'
import { resetJob } from '@/import/jobs'
import { useEffect, useState, type ReactNode, type FormEvent } from 'react'
import {
  House,
  Compass,
  LibraryBig,
  Podcast,
  Heart,
  Download,
  Search,
  Settings,
  History,
  ChartNoAxesColumn,
  Plus,
  PanelLeft,
  PanelLeftOpen,
  ChevronRight,
  Headphones,
  WifiOff,
  RefreshCw,
  CloudOff,
  LoaderCircle,
  AudioLines,
  KeyRound,
  Mail,
  Eye,
  EyeOff,
  CloudUpload,
  Bookmark,
  CalendarClock,
  Archive,
  FolderOpen,
  ListMusic,
  type LucideIcon,
} from 'lucide-react'
import { DEMO } from '@/core/model'
import { errorMessage } from '@/core/format'
import {
  data,
  bootstrap,
  dispose,
  settings,
  syncNow,
  update,
  useData,
  notify,
  flushLocal,
} from '@/data/store'
import { post } from '@/data/api'
import { player, playback, usePlayback } from '@/media/engine'
import { go, names, parseHash, modal, ui, setUI, useUI, find, type Page } from './nav'
import { Icon, Button, Field } from './base'
import { ListArt } from './episodes'
import { PlayerBar, PlayerLayers } from './player'
export const icons: Partial<Record<Page, LucideIcon>> = {
  home: House,
  explore: Compass,
  library: LibraryBig,
  podcasts: Podcast,
  episodes: AudioLines,
  star: Heart,
  downloads: Download,
  history: History,
  stats: ChartNoAxesColumn,
  search: Search,
  settings: Settings,
  bookmarks: Bookmark,
  time: CalendarClock,
  archive: Archive,
  import: CloudUpload,
  preserve: FolderOpen,
  playlist: ListMusic,
}
function Brand() {
  return (
    <button className="brand" onClick={() => go('home')} aria-label="MyCasts, início">
      <img src="/brand/mark.svg" alt="" width="33" height="33" />
      <span>MyCasts</span>
    </button>
  )
}
function NavItem({ page, bottom = false }: { page: Page; bottom?: boolean }) {
  const pageNow = useUI((s) => s.page)
  const active =
    page === pageNow ||
    (bottom &&
      page === 'library' &&
      [
        'podcasts',
        'podcast',
        'episodes',
        'episode',
        'playlist',
        'star',
        'bookmarks',
        'history',
        'archive',
        'preserve',
        'stats',
        'year',
      ].includes(pageNow)) ||
    (bottom && page === 'explore' && ['time', 'collection'].includes(pageNow))
  const Glyph = icons[page] ?? LibraryBig
  return (
    <button
      className={'navLink ' + (active ? 'selected' : '')}
      title={names[page]}
      aria-label={names[page]}
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        if (page === 'search') find(ui().query)
        else go(page)
      }}
    >
      <Glyph
        size={bottom ? 23 : 19}
        fill={active && ['home', 'star', 'explore'].includes(page) ? 'currentColor' : 'none'}
        strokeWidth={active ? 2.2 : 1.8}
        className={'navIcon ' + page}
      />
      <span>{names[page]}</span>
    </button>
  )
}
const bottomPages: Page[] = ['home', 'explore', 'library', 'downloads', 'search']
function Sidebar() {
  const lists = useData((s) => s.lib.playlists),
    account = useData((s) => s.account)
  const collapsed = useUI((s) => s.collapsed),
    page = useUI((s) => s.page),
    id = useUI((s) => s.id)
  return (
    <aside className="sidebar">
      <div className="sideHead">
        <Brand />
        <Icon
          label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          onClick={() => setUI({ collapsed: !collapsed })}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeft size={18} />}
        </Icon>
      </div>
      <button
        className="sideSearch"
        title="Buscar na biblioteca"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={() => find()}
      >
        <Search size={17} />
        <span>Buscar</span>
        <kbd>Ctrl K</kbd>
      </button>
      <nav className="sideScroll" aria-label="Navegação principal">
        <NavItem page="home" />
        <NavItem page="explore" />
        <div className="onlyNarrow">
          <NavItem page="library" />
        </div>
        <div className="sideTitle">
          <button onClick={() => go('library')} aria-current={page === 'library' ? 'page' : undefined}>
            Biblioteca <ChevronRight size={14} />
          </button>
        </div>
        {(['podcasts', 'episodes', 'star', 'downloads', 'history', 'stats'] as Page[]).map((dest) => (
          <NavItem key={dest} page={dest} />
        ))}
        <div className="sideTitle">
          <button onClick={() => go('library')}>Playlists</button>
          <Icon label="Criar playlist" onClick={() => modal({ type: 'editPlaylist' })}>
            <Plus size={18} />
          </Icon>
        </div>
        {Object.values(lists)
          .sort((a, b) => b.added - a.added)
          .slice(0, 20)
          .map((l) => (
            <button
              className={'navLink sideList ' + (page === 'playlist' && id === l.id ? 'selected' : '')}
              key={l.id}
              aria-label={l.name}
              title={l.name}
              onClick={() => go('playlist', l.id)}
            >
              <span className="listImage">
                <ListArt list={l} />
              </span>
              <span>{l.name}</span>
            </button>
          ))}
        {Object.keys(lists).length > 20 && (
          <button className="navLink" onClick={() => go('library')}>
            <ChevronRight size={18} />
            <span>Ver todas as playlists</span>
          </button>
        )}
        {!Object.keys(lists).length && (
          <button className="navLink" onClick={() => modal({ type: 'editPlaylist' })}>
            <Plus size={19} />
            <span>Nova playlist</span>
          </button>
        )}
      </nav>
      <div className="sideFoot">
        <NavItem page="import" />
        <button onClick={() => go('settings')} className="profile" title="Configurações">
          <span className="sr-only">Conta e configurações</span>
          <span className="avatar" aria-hidden>
            {DEMO ? <Headphones size={17} /> : account?.name?.slice(0, 1).toUpperCase()}
          </span>
          <span className="clip">
            <strong>{account?.name}</strong>
            <small>{DEMO ? 'Acervo de exemplo' : 'Minha conta'}</small>
          </span>
          <Settings size={19} />
        </button>
      </div>
    </aside>
  )
}
function Status() {
  const online = useData((s) => s.online),
    sync = useData((s) => s.sync),
    worker = useData((s) => s.worker),
    canPlay = useData((s) => s.canPlay)
  const [busy, setBusy] = useState(false)
  if (!canPlay)
    return (
      <div className="status">
        <CloudOff size={16} />
        Abra em HTTPS ou localhost para ativar a reprodução.
      </div>
    )
  if (!online)
    return (
      <div className="status">
        <WifiOff size={16} />
        Sem internet<button onClick={() => go('downloads')}>Ver downloads</button>
      </div>
    )
  if (sync === 'failed' || sync === 'expired')
    return (
      <div className="status">
        <CloudOff size={16} />
        {sync === 'expired' ? 'Sessão expirada' : 'Sincronização pendente'}
        <button onClick={() => (sync === 'expired' ? location.reload() : syncNow())}>
          <RefreshCw size={15} />
          Tentar de novo
        </button>
      </div>
    )
  if (worker)
    return (
      <div className="status">
        Atualização disponível
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await flushLocal()
            if (playback().playing) {
              setBusy(false)
              notify('Pause a reprodução para atualizar.')
              return
            }
            const waiting = worker.waiting
            if (!waiting) {
              // A versão nova já pode ter sido ativada em outra aba.
              location.reload()
              return
            }
            const controller = new AbortController()
            const timeout = setTimeout(() => {
              controller.abort()
              setBusy(false)
              notify('A atualização ainda não terminou. Tente novamente.')
            }, 15000)
            navigator.serviceWorker.addEventListener(
              'controllerchange',
              async () => {
                clearTimeout(timeout)
                await flushLocal()
                if (playback().playing) {
                  setBusy(false)
                  notify('Pause a reprodução para concluir a atualização.')
                  return
                }
                location.reload()
              },
              { once: true, signal: controller.signal },
            )
            waiting.postMessage({ type: 'activate' })
          }}
        >
          Atualizar agora
        </button>
      </div>
    )
  return null
}
function Login() {
  const error = useData((s) => s.error)
  const [reveal, setReveal] = useState(false)
  const [message, show] = useState(''),
    [loading, set] = useState(false)
  async function login(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault()
    set(true)
    show('')
    try {
      const fields = e ? Object.fromEntries(new FormData(e.currentTarget)) : {}
      const result = await post<{ url?: string }>(
        'auth',
        e ? { action: 'password', ...fields } : { action: 'google' },
      )
      location.assign(result.url || '/')
    } catch (e) {
      set(false)
      show(errorMessage(e))
    }
  }
  return (
    <main className="login">
      <div>
        <Brand />
        <h1>Sua biblioteca</h1>
        <p>Entre com a conta vinculada ao MyCasts.</p>
        {process.env.NEXT_PUBLIC_GOOGLE_LOGIN === 'true' && (
          <>
            <Button disabled={loading} className="google" onClick={() => void login()}>
              <KeyRound size={19} />
              Entrar com Google
            </Button>
            <div className="or">ou use seu e-mail</div>
          </>
        )}
        <form onSubmit={login} className="form">
          <Field label="E-mail">
            <input type="email" required autoComplete="email" name="email" />
          </Field>
          <div className="loginPassword">
            <Field label="Senha">
              <input
                required
                type={reveal ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
              />
            </Field>
            <Icon label={reveal ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setReveal(!reveal)}>
              {reveal ? <EyeOff size={19} /> : <Eye size={19} />}
            </Icon>
          </div>
          <Button className="primary" type="submit" disabled={loading}>
            {loading ? <LoaderCircle size={18} className="spin" /> : <Mail size={18} />}Entrar
          </Button>
        </form>
        {(message || error) && (
          <p role="alert" className="error">
            {message || error}
          </p>
        )}
        {error && <Button onClick={() => location.reload()}>Tentar de novo</Button>}
      </div>
    </main>
  )
}
function keys(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (
    e.defaultPrevented ||
    target.closest('input,textarea,select,[contenteditable=true],[role=textbox]') ||
    ui().dialog ||
    ui().queueOpen
  )
    return
  const key = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && key === 'k') {
    e.preventDefault()
    find()
    return
  }
  if (!playback().id || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
  if (key === ' ' && target.closest('button,a,[role=button]') && target.matches(':focus-visible')) return
  const actions: Record<string, () => unknown> = {
    ' ': () => player.toggle(),
    arrowleft: () => player.skip(-settings().back),
    arrowright: () => player.skip(settings().forward),
    m: () => player.mute(),
    arrowup: () => player.volume(playback().volume + 0.05),
    arrowdown: () => player.volume(playback().volume - 0.05),
  }
  if (actions[key]) {
    e.preventDefault()
    actions[key]()
  }
}
export function Shell({ children, dialogs }: { children: ReactNode; dialogs: ReactNode }) {
  const ready = useData((s) => s.ready),
    account = useData((s) => s.account),
    notice = useData((s) => s.notice),
    theme = useData((s) => settings(s).theme)
  const hasPlayer = usePlayback((s) => !!s.id)
  const collapsed = useUI((s) => s.collapsed),
    page = useUI((s) => s.page),
    id = useUI((s) => s.id)
  const [drop, setDrop] = useState(false)
  useEffect(() => {
    const startup = window.setTimeout(() => {
      parseHash()
      const params = new URLSearchParams(location.search)
      if (params.has('erro') || params.has('drive')) {
        if (params.get('erro') === 'login')
          update({
            error:
              'Não foi possível entrar com o Google. Confira a conta vinculada e a configuração do provedor.',
          })
        else
          notify(
            params.has('drive')
              ? 'Google Drive conectado.'
              : 'Não foi possível autorizar o Drive. Confira a conta e tente de novo.',
          )
        history.replaceState({}, '', location.pathname + location.hash)
      }
      void bootstrap(
        () => player.init(),
        () => {
          player.dispose()
          resetJob()
          setUI({ files: undefined, expanded: false, dialog: undefined, queueOpen: false, query: '' })
        },
      )
    }, 0)
    const keyDown = (e: KeyboardEvent) => {
      if (data().account) keys(e)
    }
    const prompt = (e: Event) => {
      e.preventDefault()
      setUI({ install: e as Event & { prompt: () => Promise<unknown> } })
    }
    const installed = () => {
      setUI({ install: undefined })
      notify('MyCasts instalado.')
    }
    window.addEventListener('appinstalled', installed)
    window.addEventListener('beforeinstallprompt', prompt)
    window.addEventListener('popstate', parseHash)
    window.addEventListener('keydown', keyDown)
    return () => {
      window.removeEventListener('appinstalled', installed)
      window.removeEventListener('beforeinstallprompt', prompt)
      clearTimeout(startup)
      window.removeEventListener('popstate', parseHash)
      window.removeEventListener('keydown', keyDown)
      dispose()
    }
  }, [])
  useEffect(() => {
    if (!account) return
    try {
      localStorage.setItem('mc-theme', theme)
    } catch {}
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
    const color = getComputedStyle(document.documentElement).getPropertyValue('--bg')
    document
      .querySelectorAll('meta[name=theme-color]')
      .forEach((meta) => meta.setAttribute('content', color.trim()))
  }, [theme, account])
  if (!ready)
    return (
      <main className="splash">
        <img alt="MyCasts" src="/brand/mark.svg" width="53" height="53" />
        <span>Carregando biblioteca…</span>
      </main>
    )
  if (!account) return <Login />
  return (
    <div
      className={
        'shell ' +
        (collapsed ? 'collapsed ' : '') +
        (hasPlayer ? 'withPlayer ' : '') +
        (drop ? 'dropping' : '')
      }
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrop(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false)
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrop(false)
          const target = page === 'podcast' ? id : ''
          void readDrop(e.dataTransfer)
            .then((files) => {
              if (data().account) {
                setUI({ files })
                go('import', target)
              }
            })
            .catch(() =>
              notify(
                'Não foi possível abrir a pasta. Tente selecionar os arquivos pelo botão Importar.',
              ),
            )
        }
      }}
    >
      <Sidebar />
      <main className="scroller" tabIndex={-1}>
        {!DEMO &&
          ['home', 'library', 'podcasts', 'episodes', 'star', 'downloads', 'history'].includes(page) && (
            <PullRefresh key={page} />
          )}
        <Status />
        <ImportStatus />
        <div className={'content ' + page + 'Page'} key={page + id}>
          {children}
        </div>
      </main>
      <PlayerBar />
      <nav className="bottom" aria-label="Navegação principal">
        {bottomPages.map((page) => (
          <NavItem bottom page={page} key={page} />
        ))}
      </nav>
      <PlayerLayers />
      {dialogs}
      {drop && (
        <div className="dropHint">
          <CloudUpload size={38} />
          Solte os arquivos para revisar
        </div>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </div>
  )
}
