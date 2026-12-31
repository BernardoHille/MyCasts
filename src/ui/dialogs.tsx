import { useState, useMemo, useEffect, type ReactNode, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  AudioLines,
  BookmarkPlus,
  CheckCheck,
  CircleCheck,
  Download,
  FileDown,
  Heart,
  ImagePlus,
  ListEnd,
  ListPlus,
  ListStart,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Podcast as ShowIcon,
} from 'lucide-react'
import { fileKey, suffix, uuid, type Episode, type Podcast, type Playlist } from '@/core/model'
import { count, fold, size, time, number, UserError, errorMessage } from '@/core/format'
import { CloudUpload as UploadRss } from 'lucide-react'
import { preserveRSS } from '@/data/rss'
import { resizeArtwork } from '@/core/artwork'
import { alphabetical, newest, uniqueItems } from '@/core/library'
import {
  useData,
  put,
  warn,
  localDB,
  download,
  downloads,
  devicePrefs,
  mutate,
  notify,
  data,
} from '@/data/store'
import { addQueue, addToList, completed, exportPodcast, favorite, removeEpisodes } from '@/data/actions'
import { player, playback, usePlayback } from '@/media/engine'
import { saveOriginal } from '@/media/bridge'
import { space } from '@/media/cache'
import { close, go, modal, useUI, confirmAction, type DialogState } from './nav'
import { Button, Cover, Field, PeriodDate, MenuButton, Overlay, Select } from './base'
import { ListArt, useOffline } from './episodes'
import { PlaybackDialogs } from './player'

export function ArtworkField({
  src,
  inherited,
  name,
  onChange,
}: {
  src?: string
  inherited?: string
  name: string
  onChange: (art?: string) => void
}) {
  const [busy, set] = useState(false)
  return (
    <div className="artField">
      <Cover name={name} src={src || inherited} small />
      <label className="btn">
        <ImagePlus size={17} />
        {busy ? 'Lendo…' : src ? 'Trocar capa' : 'Escolher capa'}
        <input
          type="file"
          accept="image/jpeg,image/webp,image/png"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              set(true)
              void resizeArtwork(file)
                .then(onChange)
                .catch(warn)
                .finally(() => set(false))
            }
            e.target.value = ''
          }}
        />
      </label>
      {src && (
        <button className="textAction" type="button" onClick={() => onChange(undefined)}>
          Tirar
        </button>
      )}
    </div>
  )
}
export function FormActions({
  action = 'Salvar',
  busy = false,
  disabled = false,
  cancel = close,
}: {
  action?: string
  busy?: boolean
  disabled?: boolean
  cancel?: () => void
}) {
  return (
    <div className="formActions">
      <Button type="button" disabled={busy} onClick={cancel}>
        Cancelar
      </Button>
      <Button type="submit" disabled={busy || disabled} className="primary">
        {busy ? 'Aguarde…' : action}
      </Button>
    </div>
  )
}
export function Editor({
  title,
  children,
  save,
  action,
  wide = false,
  disabled = false,
}: {
  title: string
  children: ReactNode
  save: (form: FormData) => unknown
  action?: string
  wide?: boolean
  disabled?: boolean
}) {
  const [busy, set] = useState(false),
    [message, show] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    set(true)
    show('')
    try {
      await save(new FormData(e.currentTarget))
      close()
    } catch (e) {
      show(errorMessage(e))
      set(false)
    }
  }
  return (
    <Overlay title={title} onClose={close} className={wide ? 'wide' : ''}>
      <form className="form" onSubmit={submit}>
        {children}
        {message && (
          <p role="alert" className="error">
            {message}
          </p>
        )}
        <FormActions action={action} disabled={disabled} busy={busy} />
      </form>
    </Overlay>
  )
}
const value = (form: FormData, field: string) => String(form.get(field) ?? '').trim()
function required(form: FormData, field: string) {
  const v = value(form, field)
  if (!v) throw new UserError('Preencha todos os campos obrigatórios.')
  return v
}
function EditPlaylist({ list, items = [] }: { list?: Playlist; items?: string[] }) {
  const [art, set] = useState(list?.artwork)
  return (
    <Editor
      title={list ? 'Editar playlist' : 'Criar playlist'}
      action={list ? 'Salvar' : 'Criar'}
      save={async (form) => {
        const id = list?.id ?? uuid()
        await put(
          'playlists',
          {
            id,
            name: required(form, 'name'),
            artwork: art,
            items: data().lib.playlists[id]?.items ?? uniqueItems(items),
            added: list?.added ?? Date.now(),
          },
          true,
        )
        if (!list) go('playlist', id)
      }}
    >
      <ArtworkField src={art} name={list?.name || 'Playlist'} onChange={set} />
      <Field label="Nome da playlist">
        <input
          required
          autoFocus
          maxLength={200}
          name="name"
          defaultValue={list?.name}
          placeholder="Ex. Para a viagem"
        />
      </Field>
      {items.length > 0 && <p className="note">{count(items.length, 'episódio')} na nova playlist.</p>}
    </Editor>
  )
}
function ChooseEpisodes({ list }: { list: Playlist }) {
  const eps = useData((s) => s.lib.episodes)
  const [query, set] = useState(''),
    [picked, choose] = useState(new Set<string>()),
    [limit, more] = useState(45)
  const lib = useData((s) => s.lib.podcasts)
  const available = useMemo(() => {
    const assigned = new Set(list.items)
    return Object.values(eps)
      .filter((ep) => !assigned.has(ep.id))
      .sort(newest)
  }, [list, eps])
  const visible = available.filter(
    (ep) => !query || fold(ep.title + ' ' + lib[ep.podcastId]?.name).includes(fold(query)),
  )
  return (
    <Editor
      title="Adicionar episódios"
      disabled={!picked.size}
      action={'Adicionar (' + picked.size + ')'}
      save={() => addToList(list, [...picked])}
    >
      <Field label="Pesquisar episódios">
        <input
          value={query}
          type="search"
          placeholder="Título ou podcast"
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      <div className="list">
        {visible.slice(0, limit).map((ep) => (
          <label key={ep.id} className="listLink check">
            <input
              type="checkbox"
              checked={picked.has(ep.id)}
              onChange={() => {
                const next = new Set(picked)
                if (next.has(ep.id)) next.delete(ep.id)
                else next.add(ep.id)
                choose(next)
              }}
            />
            <Cover small show={lib[ep.podcastId]} episode={ep} />
            <span className="clip">
              <strong>{ep.title}</strong>
              <small>{lib[ep.podcastId]?.name}</small>
            </span>
          </label>
        ))}
        {!visible.length && <p className="note">Não há outros episódios para adicionar.</p>}
        {visible.length > limit && <Button onClick={() => more(limit + 45)}>Mostrar mais</Button>}
      </div>
    </Editor>
  )
}
function AddToList({ items }: { items: string[] }) {
  const playlists = useData((s) => s.lib.playlists)
  return (
    <Overlay title="Adicionar à playlist" onClose={close}>
      <MenuButton className="accent" onClick={() => modal({ type: 'editPlaylist', items })}>
        <Plus />
        Criar playlist
      </MenuButton>
      <div className="list">
        {Object.values(playlists).map((l) => (
          <button
            key={l.id}
            className="listLink"
            onClick={() => {
              addToList(l, items)
              close()
            }}
          >
            <ListArt list={l} />
            <span className="clip">
              <strong>{l.name}</strong>
              <small>{count(l.items.length, 'episódio')}</small>
            </span>
          </button>
        ))}
      </div>
    </Overlay>
  )
}
export const speedOptions = Object.fromEntries(
  Array.from({ length: 26 }, (_, i) => (i + 5) / 10)
    .concat([0.75, 1.25, 1.75, 2.25, 2.75])
    .sort((a, b) => a - b)
    .map((n) => [n.toFixed(2), number(n, 2) + '×']),
)
function EditPodcast({ show }: { show: Podcast }) {
  const [art, set] = useState(show.artwork)
  const [speed, choose] = useState(show.speed?.toFixed(2) || '')
  return (
    <Editor
      title="Editar podcast"
      wide
      save={(form) => {
        const next = {
          ...data().lib.podcasts[show.id],
          name: required(form, 'name'),
          artwork: art,
          speed: speed ? +speed : undefined,
          category: value(form, 'category'),
          author: value(form, 'author'),
          description: value(form, 'description'),
        }
        return put('podcasts', next, true)
      }}
    >
      <ArtworkField name={show.name} src={art} onChange={set} />
      <div className="formGrid">
        <Field label="Nome do podcast">
          <input required maxLength={300} name="name" defaultValue={show.name} />
        </Field>
        <Field label="Autor ou apresentador">
          <input name="author" maxLength={400} defaultValue={show.author} />
        </Field>
        <Field label="Categoria">
          <input name="category" maxLength={100} defaultValue={show.category} />
        </Field>
        <Field label="Velocidade de reprodução">
          <Select
            label="Velocidade deste podcast"
            options={{ '': 'Padrão do aplicativo', ...speedOptions }}
            value={speed}
            onChange={choose}
          />
        </Field>
      </div>
      <Field label="Descrição">
        <textarea maxLength={50000} name="description" defaultValue={show.description} />
      </Field>
      <p className="note">As alterações ficam no MyCasts. Os arquivos de áudio são preservados.</p>
    </Editor>
  )
}
export function PodcastChoice({
  id,
  onChange,
  allowEmpty,
  label = 'Podcast',
}: {
  id: string
  onChange: (id: string) => void
  allowEmpty?: string
  label?: string
}) {
  const shows = useData((s) => s.lib.podcasts)
  const options = Object.fromEntries(
    Object.values(shows)
      .sort((a, b) => alphabetical.compare(a.name, b.name))
      .map((x) => [x.id, x.name]),
  )
  return (
    <Field label={label}>
      <Select
        label={label}
        value={id}
        onChange={onChange}
        options={allowEmpty ? { '': allowEmpty, ...options } : options}
      />
    </Field>
  )
}
function EditEpisodes({ items, episode }: { items: string[]; episode?: Episode }) {
  const [art, set] = useState(episode?.artwork),
    [id, select] = useState(episode?.podcastId || '')
  const inherited = useData((s) => s.lib.podcasts[id]?.artwork)
  const n = items.length
  return (
    <Editor
      title={episode ? 'Editar episódio' : 'Editar ' + count(n, 'episódio')}
      wide
      save={(form) => {
        const episodes = items.map((i) => data().lib.episodes[i]).filter(Boolean)
        const updates = episodes.map((ep) => {
          const next = { ...ep, podcastId: id || ep.podcastId }
          if (episode) {
            next.title = required(form, 'title')
            next.description = value(form, 'description')
            next.number = value(form, 'number') || undefined
          } else if (value(form, 'prefix'))
            next.title = (value(form, 'prefix') + ' ' + ep.title).slice(0, 600)
          if (episode || art) next.artwork = art
          if (episode || value(form, 'season')) next.season = value(form, 'season') || undefined
          if (episode || value(form, 'published')) {
            next.published = value(form, 'published') || undefined
            next.year = next.published
              ? Number(next.published.slice(0, 4))
              : Number(value(form, 'year')) || undefined
          }
          return { kind: 'episodes' as const, data: next }
        })
        return mutate(updates, true)
      }}
    >
      {!episode && (
        <p className="note">Só os campos preenchidos serão alterados em todos os itens selecionados.</p>
      )}
      <ArtworkField
        name={episode?.title || 'Episódios'}
        src={art}
        inherited={inherited}
        onChange={set}
      />
      {episode ? (
        <Field label="Título">
          <input name="title" required defaultValue={episode.title} maxLength={600} />
        </Field>
      ) : (
        <Field label="Adicionar ao início dos títulos">
          <input name="prefix" maxLength={80} />
        </Field>
      )}
      <div className="formGrid">
        <PodcastChoice
          id={id}
          onChange={select}
          allowEmpty={episode ? undefined : 'Manter cada podcast'}
        />
        <Field label="Publicação original">
          <PeriodDate label="Publicação original" name="published" defaultValue={episode?.published} />
        </Field>
        {episode && (
          <Field label="Ano, se não souber a data">
            <input name="year" type="number" min={1000} max={9999} defaultValue={episode.year} />
          </Field>
        )}
        {episode && (
          <Field label="Número do episódio">
            <input maxLength={30} name="number" placeholder="Ex. 042A" defaultValue={episode.number} />
          </Field>
        )}
        <Field label="Temporada">
          <input name="season" maxLength={50} defaultValue={episode?.season} />
        </Field>
      </div>
      {episode && (
        <Field label="Descrição">
          <textarea name="description" maxLength={50000} defaultValue={episode.description} />
        </Field>
      )}
      <p className="note">A edição não altera o conteúdo do arquivo original.</p>
    </Editor>
  )
}
export function parseTime(input: string) {
  const nums = input.trim().split(':').map(Number)
  if (!/^\d{1,5}:[0-5]\d(?::[0-5]\d)?$/.test(input.trim()))
    throw new UserError('Use minutos e segundos, como 42:37, ou horas, minutos e segundos.')
  return nums.reduce((s, n) => s * 60 + n, 0) * 1000
}
function Mark({ episode, at }: { episode: Episode; at?: number }) {
  const start =
    at ??
    (playback().id === episode.id ? playback().position : data().lib.progress[episode.id]?.position) ??
    0
  return (
    <Editor
      title="Novo marcador"
      save={(form) => {
        const position =
          value(form, 'at') === time(start) ? Math.round(start) : parseTime(required(form, 'at'))
        if (episode.duration && position > episode.duration)
          throw new UserError('Este ponto está além do fim do episódio.')
        return put(
          'bookmarks',
          {
            id: uuid(),
            episodeId: episode.id,
            position,
            title: required(form, 'title'),
            note: value(form, 'note'),
            added: Date.now(),
          },
          true,
        ).then(() => notify('Marcador salvo.'))
      }}
    >
      <Field label="Título">
        <input autoFocus required name="title" maxLength={200} placeholder="Ex. História da viagem" />
      </Field>
      <Field label="Posição no episódio">
        <input name="at" required defaultValue={time(start)} maxLength={12} />
      </Field>
      <Field label="Nota opcional">
        <textarea name="note" maxLength={6000} />
      </Field>
    </Editor>
  )
}
export function confirmRemoveDownload(key: string, title: string) {
  confirmAction(
    'Remover download?',
    '“' + title + '” continuará na biblioteca. Apenas a cópia offline será removida deste dispositivo.',
    'Remover download',
    () => downloads().remove(key),
  )
}
function DownloadPrompt({ items }: { items: string[] }) {
  const lib = useData((s) => s.lib),
    files = useData((s) => s.downloads),
    trusted = useData((s) => s.device.trusted)
  const [info, update] = useState<{ available: number | null; needed: number }>()
  const [enable, trust] = useState(trusted)
  const eps = useMemo(() => {
    const done = new Set(
      files
        .filter((d) => d.state === 'ready' || d.state === 'running' || d.state === 'queued')
        .map((d) => d.key),
    )
    return items
      .map((id) => lib.episodes[id])
      .filter(
        (e) =>
          e?.file.size && !e.file.missing && e.file.provider !== 'local' && !done.has(fileKey(e.file)),
      )
  }, [lib.episodes, files, items])
  const total = eps.reduce((sum, e) => sum + e.file.size, 0)
  useEffect(() => {
    let cancelled = false
    void Promise.all([space(), localDB().inventory.bulkGet(eps.map((e) => fileKey(e.file)))])
      .then(([storage, list]) => {
        if (!cancelled)
          update({
            available: storage.available,
            needed: Math.max(0, total - list.reduce((s, x) => s + (x?.bytes || 0), 0)),
          })
      })
      .catch(warn)
    return () => {
      cancelled = true
    }
  }, [total, eps])
  if (!eps.length)
    return (
      <Overlay title="Download" onClose={close}>
        <p className="note">
          Os itens selecionados já estão neste aparelho, estão na fila ou estão indisponíveis na origem.
        </p>
        <div className="formActions">
          <Button onClick={() => go('downloads')}>Ver downloads</Button>
        </div>
      </Overlay>
    )
  const insufficient = info && info.available !== null && info.available < info.needed
  return (
    <Editor
      title="Baixar para ouvir offline"
      action="Baixar"
      disabled={!info || insufficient}
      save={async () => {
        if (!trusted && enable) await devicePrefs({ trusted: true })
        await download(eps)
        notify('Download adicionado à fila.')
      }}
    >
      <div className="flow">
        <Download size={19} />
        <strong>
          {count(eps.length, 'episódio')} · {size(total)}
        </strong>
      </div>
      {eps.length !== items.length && (
        <p className="note">
          Itens disponíveis offline, na fila ou sem arquivo foram excluídos da estimativa.
        </p>
      )}
      <p className="note">
        {info
          ? 'Falta transferir cerca de ' +
            size(info.needed) +
            '. ' +
            (info.available === null
              ? 'O navegador não informou o espaço livre.'
              : 'Espaço livre estimado de ' + size(info.available) + '.')
          : 'Verificando o espaço livre…'}
      </p>
      {insufficient && (
        <p className="error">
          O espaço estimado é insuficiente. Libere espaço ou escolha menos episódios.
        </p>
      )}
      {!trusted && (
        <>
          <label className="check">
            <input type="checkbox" checked={enable} onChange={(e) => trust(e.target.checked)} />
            Este dispositivo é pessoal e confiável
          </label>
          <p className="note">
            {enable
              ? 'A biblioteca poderá ser aberta sem internet por quem tiver acesso a este perfil do navegador.'
              : 'Ative para reabrir o aplicativo sem internet. Sem essa opção, o navegador precisa validar sua sessão ao iniciar.'}
          </p>
        </>
      )}
      <p className="note">
        A cópia fica dentro do MyCasts e pode ser removida pelo navegador se faltar espaço. Para guardar
        o arquivo original, use a opção de salvar no dispositivo.
      </p>
    </Editor>
  )
}
function ShowMenu({ show }: { show: Podcast }) {
  const lib = useData((s) => s.lib)
  const eps = Object.values(lib.episodes).filter((e) => e.podcastId === show.id)
  const ids = eps.map((e) => e.id)
  const done = ids.length > 0 && ids.every((i) => lib.progress[i]?.completed)
  return (
    <Overlay title={show.name} onClose={close}>
      <MenuButton
        disabled={!ids.length}
        onClick={() => {
          close()
          addQueue(ids)
        }}
      >
        <ListEnd />
        Adicionar à fila
      </MenuButton>
      <MenuButton disabled={!ids.length} onClick={() => modal({ type: 'addToList', items: ids })}>
        <ListPlus />
        Adicionar à playlist
      </MenuButton>
      <MenuButton
        disabled={!ids.length}
        onClick={() =>
          confirmAction(
            done ? 'Marcar todos como não ouvidos?' : 'Marcar todos como ouvidos?',
            'O progresso de ' +
              count(ids.length, 'episódio') +
              ' será alterado. O histórico de escuta será mantido.',
            'Confirmar',
            () => completed(ids, !done),
            false,
          )
        }
      >
        <CheckCheck />
        {done ? 'Marcar todos como não ouvidos' : 'Marcar todos como ouvidos'}
      </MenuButton>
      <MenuButton
        onClick={() => {
          close()
          exportPodcast(show, eps)
        }}
      >
        <FileDown />
        Exportar metadados
      </MenuButton>
      <MenuButton
        onClick={() => {
          void put('podcasts', { ...show, archived: !show.archived }, true).catch(warn)
          close()
        }}
      >
        {show.archived ? <ArchiveRestore /> : <Archive />}
        {show.archived ? 'Restaurar na biblioteca' : 'Arquivar podcast'}
      </MenuButton>
      {show.gaps?.length ? (
        <MenuButton
          onClick={() => {
            void put('podcasts', { ...show, gaps: [] }, true).catch(warn)
            close()
          }}
        >
          <RotateCcw />
          Rever lacunas ignoradas
        </MenuButton>
      ) : null}
    </Overlay>
  )
}
function EpisodeMenu({ episode: ep }: { episode: Episode }) {
  const id = ep.id,
    key = fileKey(ep.file),
    ready = useOffline(ep)
  const done = useData((s) => s.lib.progress[id]?.completed)
  const running = useData((s) => s.downloads.find((d) => d.key === key))
  const playing = usePlayback((s) => s.playing && s.id === id)
  const finish = (fn: () => unknown) => {
    close()
    void Promise.resolve().then(fn).catch(warn)
  }
  return (
    <Overlay title={ep.title} onClose={close} className="episodeMenu">
      <MenuButton onClick={() => finish(() => (playing ? player.pause() : player.play(id)))}>
        {playing ? <Pause /> : <Play />}
        {playing ? 'Pausar' : 'Reproduzir'}
      </MenuButton>
      <MenuButton onClick={() => finish(() => player.play(id, { at: 0 }))}>
        <RotateCcw />
        Ouvir desde o início
      </MenuButton>
      <MenuButton onClick={() => finish(() => addQueue([id], true))}>
        <ListStart />
        Reproduzir a seguir
      </MenuButton>
      <MenuButton onClick={() => finish(() => addQueue([id]))}>
        <ListEnd />
        Adicionar à fila
      </MenuButton>
      <MenuButton onClick={() => modal({ type: 'addToList', items: [id] })}>
        <ListPlus />
        Adicionar à playlist
      </MenuButton>
      <MenuButton onClick={() => modal({ type: 'addBookmark', episode: ep })}>
        <BookmarkPlus />
        Adicionar marcador
      </MenuButton>
      <MenuButton onClick={() => finish(() => favorite(ep))}>
        <Heart />
        {ep.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
      </MenuButton>
      <MenuButton onClick={() => finish(() => completed([id], !done))}>
        <CircleCheck />
        {done ? 'Marcar como não ouvido' : 'Marcar como ouvido'}
      </MenuButton>
      <hr />
      {ready && ep.file.provider !== 'local' ? (
        <MenuButton onClick={() => confirmRemoveDownload(key, ep.title)}>
          <Trash2 />
          Remover download
        </MenuButton>
      ) : running || ready ? (
        <MenuButton onClick={() => go('downloads')}>
          <Download />
          Gerenciar downloads
        </MenuButton>
      ) : (
        <MenuButton onClick={() => modal({ type: 'download', items: [id] })}>
          <Download />
          Baixar para ouvir offline
        </MenuButton>
      )}
      {ep.file.provider === 'rss' && (
        <MenuButton
          onClick={() =>
            confirmAction(
              'Preservar este episódio?',
              'Uma cópia do áudio será enviada à sua pasta no Google Drive. Prossiga apenas se tiver permissão para guardar o arquivo.',
              'Copiar para o Drive',
              () => {
                go('rss')
                return preserveRSS([ep])
              },
              false,
            )
          }
        >
          <UploadRss />
          Preservar no Google Drive
        </MenuButton>
      )}
      <MenuButton onClick={() => finish(() => saveOriginal(localDB(), ep))}>
        <Save />
        Salvar {suffix(ep.file)} no dispositivo
      </MenuButton>
      <hr />
      <MenuButton onClick={() => go('episode', id)}>
        <AudioLines />
        Ver episódio
      </MenuButton>
      <MenuButton onClick={() => go('podcast', ep.podcastId)}>
        <ShowIcon />
        Ver podcast
      </MenuButton>
      <MenuButton onClick={() => modal({ type: 'editEpisode', episode: ep })}>
        <Pencil />
        Editar metadados
      </MenuButton>
      <MenuButton
        className="accent"
        onClick={() =>
          confirmAction(
            'Remover da biblioteca?',
            '“' +
              ep.title +
              '” será retirado da biblioteca, das playlists e da fila. O arquivo original não será alterado.',
            'Remover',
            async () => {
              await removeEpisodes([id])
              if (useUI.getState().page === 'episode') go('podcast', ep.podcastId)
            },
          )
        }
      >
        <Trash2 />
        Remover da biblioteca
      </MenuButton>
    </Overlay>
  )
}
function Confirm({ spec }: { spec: Extract<DialogState, { type: 'confirm' }> }) {
  const [busy, set] = useState(false),
    [message, show] = useState('')
  return (
    <Overlay
      title={spec.title}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <p className="note">{spec.description}</p>
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
      <div className="formActions">
        <Button disabled={busy} onClick={close}>
          Cancelar
        </Button>
        <Button
          className={spec.danger ? 'danger' : 'primary'}
          disabled={busy}
          onClick={async () => {
            set(true)
            try {
              await spec.run()
              if (useUI.getState().dialog === spec) close()
            } catch (e) {
              show(errorMessage(e))
              set(false)
            }
          }}
        >
          {busy ? 'Aguarde…' : spec.action}
        </Button>
      </div>
    </Overlay>
  )
}
export function Dialogs() {
  const active = useUI((s) => s.dialog)
  if (!active) return null
  switch (active.type) {
    case 'speed':
    case 'sleep':
      return <PlaybackDialogs mode={active.type} />
    case 'confirm':
      return <Confirm spec={active} />
    case 'menu':
      return <EpisodeMenu episode={active.episode} />
    case 'editPlaylist':
      return <EditPlaylist list={active.list} items={active.items} />
    case 'chooseEpisodes':
      return <ChooseEpisodes list={active.list} />
    case 'addToList':
      return <AddToList items={active.items} />
    case 'editPodcast':
      return <EditPodcast show={active.show} />
    case 'showMenu':
      return <ShowMenu show={active.show} />
    case 'editEpisode':
      return <EditEpisodes items={[active.episode.id]} episode={active.episode} />
    case 'bulk':
      return <EditEpisodes items={active.items} />
    case 'addBookmark':
      return <Mark episode={active.episode} at={active.at} />
    case 'download':
      return <DownloadPrompt items={active.items} />
    default:
      return null
  }
}
