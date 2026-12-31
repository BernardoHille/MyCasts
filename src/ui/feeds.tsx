import { useEffect, useMemo, useRef, useState } from 'react'
import { Rss, RefreshCw, Link, Trash2, Pencil, Plus, ArrowRight } from 'lucide-react'
import { DEMO, type Feed } from '@/core/model'
import { count, date, duration, errorMessage, size } from '@/core/format'
import { revisitable, unseen } from '@/core/feed'
import { data, mutate, useData } from '@/data/store'
import { inspectFeed, refreshFeeds, stopFeeds, subscribeFeed, useFeedJob } from '@/data/rss'
import { Button, Cover, Empty, Field, Heading, Icon, ProgressBar, Section } from './base'
import { Setting, Toggle } from './preferences'
import { confirmAction, go } from './nav'

export function FeedWatcher() {
  const synced = useData((s) => !!s.lastSync)
  useEffect(() => {
    if (!synced || DEMO) return
    refreshFeeds()
    const timer = window.setInterval(refreshFeeds, 3600000)
    document.addEventListener('visibilitychange', refreshFeeds)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshFeeds)
      stopFeeds()
    }
  }, [synced])
  return null
}
function forget(feed: Feed) {
  confirmAction(
    'Remover o feed?',
    'Os episódios, o histórico e as cópias no Drive continuam na biblioteca. Você poderá adicionar o endereço novamente.',
    'Remover feed',
    async () => {
      const items = Object.values(data().lib.episodes).filter((e) => e.feedId === feed.id)
      await mutate(
        [
          ...items.map((e) => ({ kind: 'episodes' as const, data: { ...e, feedId: undefined } })),
          { kind: 'feeds', id: feed.id, data: null },
        ],
        true,
      )
    },
  )
}
type Preview = Awaited<ReturnType<typeof inspectFeed>>
function Selection({ preview, feed, onClose }: { preview: Preview; feed?: Feed; onClose: () => void }) {
  const episodes = useData((s) => s.lib.episodes)
  const connected = useData((s) => !!s.account?.drive)
  const job = useFeedJob()
  const [chosen, setChosen] = useState<Set<string>>(new Set()),
    [limit, setLimit] = useState(40)
  const [auto, setAuto] = useState(!!feed?.automatic),
    [preserve, setPreserve] = useState(false),
    [recheck, setRecheck] = useState(false)
  const available = useMemo(
    () => unseen(preview.entries, Object.values(episodes), feed?.id),
    [preview, episodes, feed],
  )
  const existing = useMemo(
    () => revisitable(preview.entries, Object.values(episodes), feed?.id),
    [preview, episodes, feed],
  )
  const moved = existing.filter(({ entry, current }) => entry.enclosure !== current.file.key)
  const selected = available.filter((e) => chosen.has(e.guid))
  const all = !!available.length && selected.length === available.length
  const apply = async () => {
    if (
      (await subscribeFeed({ preview, feed, selected, automatic: auto, preserve, recheck })) &&
      !useFeedJob.getState().error
    )
      onClose()
  }
  return (
    <>
      <div className="feedHeading">
        <Cover name={preview.name} src={preview.cover} />
        <div>
          <h2>{preview.name}</h2>
          <p className="note">
            {[preview.author, preview.category, count(preview.entries.length, 'episódio')]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {preview.description && (
        <details className="feedText">
          <summary>Sobre o podcast</summary>
          <p className="note">{preview.description}</p>
        </details>
      )}
      <Section
        title="Disponíveis para importar"
        extra={
          available.length > 0 && (
            <Button
              disabled={!!job.busy}
              onClick={() => setChosen(all ? new Set() : new Set(available.map((e) => e.guid)))}
            >
              {all ? 'Limpar seleção' : 'Selecionar todos'}
            </Button>
          )
        }
      >
        {!!preview.ignored && (
          <p className="note">
            {count(preview.ignored, 'item ignorado', 'itens ignorados')} por duplicação, limite ou
            formato incompatível.
          </p>
        )}
        {!available.length && (
          <p className="note">
            {preview.entries.length
              ? 'Todos os episódios disponíveis já estão na biblioteca.'
              : 'Nenhum endereço de áudio compatível encontrado.'}
          </p>
        )}
        {available.slice(0, limit).map((e) => (
          <label key={e.guid} className="setting feedPick">
            <input
              type="checkbox"
              disabled={!!job.busy}
              checked={chosen.has(e.guid)}
              onChange={() =>
                setChosen((prev) => {
                  const next = new Set(prev)
                  if (next.has(e.guid)) next.delete(e.guid)
                  else next.add(e.guid)
                  return next
                })
              }
            />
            <span className="settingInfo">
              <strong>{e.title}</strong>
              <small>
                {[
                  e.published ? date(e.published) : '',
                  e.duration ? duration(e.duration) : '',
                  e.length ? size(e.length) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </label>
        ))}
        {available.length > limit && (
          <Button onClick={() => setLimit((v) => v + 40)}>Mostrar mais</Button>
        )}
      </Section>
      {existing.length > 0 && (
        <Section title="Arquivos na biblioteca">
          {moved.length > 0 && (
            <p className="note">
              {count(moved.length, 'endereço de áudio mudou', 'endereços de áudio mudaram')} no feed.
            </p>
          )}
          <Toggle
            title="Conferir e atualizar os áudios"
            sub={
              'Verifica ' +
              count(existing.length, 'link') +
              ' e atualiza as versões alteradas. Mantém seus títulos, progresso e cópias no Drive. Versões novas precisam de outro download.'
            }
            value={recheck}
            onChange={setRecheck}
            disabled={!!job.busy}
          />
        </Section>
      )}
      <Section title="Como acompanhar">
        <Toggle
          title="Importar novos episódios"
          sub="Ao abrir o app, verifica o feed a cada 6 horas. Importa os dados e o link de até 20 novidades por vez."
          value={auto}
          onChange={setAuto}
          disabled={!!job.busy}
        />
        <Toggle
          title="Preservar seleção no Drive"
          sub={
            connected
              ? 'Uma cópia de cada áudio selecionado será salva na sua pasta.'
              : 'Conecte o Google Drive para guardar cópias dos áudios.'
          }
          value={preserve}
          onChange={setPreserve}
          disabled={!connected || !!job.busy || !selected.length}
        />
        {!connected && <Setting link="drive" title="Conectar Google Drive" icon={Link} />}
      </Section>
      {process.env.NEXT_PUBLIC_RSS_DIRECT === 'true' && (
        <p className="note">
          O áudio é lido diretamente da origem. A reprodução e a cópia dependem da permissão de acesso do
          servidor do podcast.
        </p>
      )}
      <p className="note">
        Importe apenas conteúdos que você tem permissão para acessar e guardar. O endereço público do
        áudio pode deixar de funcionar se o editor remover o episódio.
      </p>
      <div className="feedActions">
        <Button disabled={!!job.busy} className="primary" onClick={() => void apply()}>
          {selected.length
            ? 'Importar ' + count(selected.length, 'episódio')
            : feed
              ? 'Salvar alterações'
              : 'Adicionar feed'}
        </Button>
        <Button disabled={!!job.busy} onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </>
  )
}
export function Feeds() {
  const feeds = useData((s) => s.lib.feeds),
    shows = useData((s) => s.lib.podcasts)
  const [url, setUrl] = useState(''),
    [editing, setEditing] = useState<Feed>(),
    [error, setError] = useState(''),
    [preview, setPreview] = useState<Preview>(),
    [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const job = useFeedJob()
  const disabled = !!job.busy || reading
  const reset = () => {
    setPreview(undefined)
    setEditing(undefined)
    setUrl('')
    setError('')
  }
  async function inspect(value: string, feed?: Feed) {
    setUrl(value)
    setEditing(feed)
    setReading(true)
    setError('')
    setPreview(undefined)
    useFeedJob.setState({ error: '', result: '' })
    const controller = new AbortController()
    current.current = controller
    try {
      const result = await inspectFeed(value, controller.signal)
      if (!controller.signal.aborted) {
        setPreview(result)
        setEditing(feed ?? Object.values(feeds).find((f) => f.url === result.url))
        document.querySelector('main.scroller')?.scrollTo({ top: 0 })
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          errorMessage(e, 'Não foi possível consultar o feed. Confira o endereço e tente de novo.'),
        )
    } finally {
      if (!controller.signal.aborted) setReading(false)
    }
  }
  return (
    <div className="preferencesBody">
      <Heading previous="settings" />
      {DEMO ? (
        <Empty
          icon={<Rss />}
          title="Feeds disponíveis no modo privado"
          sub="Entre na sua conta para acompanhar um podcast por RSS. A demonstração não consulta fontes externas."
        >
          <Button onClick={() => go('import')}>Importar arquivos locais</Button>
        </Empty>
      ) : (
        <>
          {!preview && (
            <Section title={editing ? 'Alterar endereço do feed' : 'Adicionar podcast'}>
              <form
                className="feedInput"
                onSubmit={(e) => {
                  e.preventDefault()
                  void inspect(url, editing)
                }}
              >
                <Field label="Endereço público do feed">
                  <input
                    type="url"
                    required
                    ref={input}
                    maxLength={4096}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://exemplo.com/feed.xml"
                    disabled={disabled}
                  />
                </Field>
                <Button type="submit" disabled={disabled || !url} className="primary">
                  {reading ? 'Consultando…' : 'Ver prévia'}
                  <ArrowRight size={17} />
                </Button>
              </form>
              <p className="note">
                Use um feed RSS 2.0 público em HTTPS. Evite links privados com senhas ou códigos de
                acesso.
              </p>
              {editing && (
                <Button onClick={reset} disabled={disabled}>
                  Cancelar edição
                </Button>
              )}
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </Section>
          )}
          {preview && <Selection feed={editing} preview={preview} onClose={reset} />}
          {job.busy ? (
            <div className="feedProgress" role="status">
              <p>{job.busy}</p>
              <ProgressBar value={job.total ? job.done / job.total : 0} />
              <Button onClick={stopFeeds}>Cancelar</Button>
            </div>
          ) : (
            <>
              {job.result && (
                <p role="status" className="note">
                  {job.result}
                </p>
              )}
              {job.error && (
                <p className="error" role="alert">
                  {job.error}
                </p>
              )}
            </>
          )}
          {!preview && !editing && (
            <Section title="Seus feeds">
              {!Object.keys(feeds).length && (
                <Empty
                  icon={<Rss />}
                  title="Nenhum feed adicionado"
                  sub="Consulte um endereço para escolher os episódios que vão entrar na biblioteca."
                />
              )}
              {Object.values(feeds).map((f) => (
                <div key={f.id} className="setting savedFeed">
                  <Cover show={shows[f.podcastId]} small />
                  <button className="settingInfo" onClick={() => go('podcast', f.podcastId)}>
                    <strong>{shows[f.podcastId]?.name || 'Ver podcast'}</strong>
                    <small>
                      {f.automatic ? 'Automático' : 'Manual'} · {date(f.refreshed)}
                    </small>
                  </button>
                  <Icon
                    label="Atualizar feed"
                    disabled={disabled}
                    onClick={() => void inspect(f.url, f)}
                  >
                    <RefreshCw size={18} />
                  </Icon>
                  <Icon
                    label="Editar endereço"
                    disabled={disabled}
                    onClick={() => {
                      setEditing(f)
                      setUrl(f.url)
                      input.current?.focus()
                    }}
                  >
                    <Pencil size={18} />
                  </Icon>
                  <Icon label="Remover feed" disabled={disabled} onClick={() => forget(f)}>
                    <Trash2 size={18} />
                  </Icon>
                </div>
              ))}
              {Object.keys(feeds).length > 0 && (
                <Button onClick={() => input.current?.focus()}>
                  <Plus size={17} />
                  Novo feed
                </Button>
              )}
            </Section>
          )}
        </>
      )}
    </div>
  )
}
