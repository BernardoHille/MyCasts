import { useState, useMemo } from 'react'
import {
  CircleCheck,
  Download,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  Trash2,
  X,
  CloudOff,
} from 'lucide-react'
import { count, size, number } from '@/core/format'
import { fileKey } from '@/core/model'
import { download, downloads, useData, warn, notify, data } from '@/data/store'
import type { Download as Task } from '@/data/db'
import { go, confirmAction } from './nav'
import { confirmRemoveDownload } from './dialogs'
import { Button, Cover, Empty, Heading, Icon, ProgressBar, Section } from './base'
import { FilterChips } from './discovery'
import { Rows } from './episodes'
import { PlaySet } from './library'

export function clearCompleted(then?: () => void) {
  const { lib, downloads: items } = data()
  const completed = items.filter((d) => d.state === 'ready' && lib.progress[d.id]?.completed)
  if (!completed.length) {
    notify('Nenhum download concluído já foi ouvido.')
    return
  }
  confirmAction(
    'Remover episódios já ouvidos?',
    count(completed.length, 'download', 'downloads') +
      ' serão removidos apenas deste aparelho. A biblioteca e o histórico serão preservados.',
    'Remover',
    async () => {
      for (const d of completed) await downloads().remove(d.key)
      then?.()
      notify('Downloads ouvidos removidos.')
    },
  )
}
function TaskRow({ task, old = false }: { task: Task; old?: boolean }) {
  const ep = useData((s) => s.lib.episodes[task.id])
  const show = useData((s) => s.lib.podcasts[ep?.podcastId])
  const speed = useData((s) => s.downloadSpeed)
  const online = useData((s) => s.online)
  const title = ep?.title || 'Episódio removido da biblioteca'
  const running = task.state === 'running',
    queued = task.state === 'queued'
  const progress = task.done / task.total || 0
  const retry = () => void download([ep]).catch(warn)
  return (
    <div className="transfer">
      <Cover episode={ep} show={show} small />
      <div className="transferInfo">
        <strong title={title}>{title}</strong>
        <small>
          {old
            ? 'Esta cópia não corresponde ao arquivo atual.'
            : task.state === 'failed'
              ? task.error
              : !online && queued
                ? 'Aguardando conexão'
                : queued
                  ? 'Na fila'
                  : running
                    ? number(progress * 100, 0) + '%' + (speed ? ' · ' + size(speed) + '/s' : '')
                    : 'Em pausa'}
          {!old &&
            task.state !== 'failed' &&
            ' · ' + size(Math.max(0, task.total - task.done)) + ' restantes'}
        </small>
        {!old && <ProgressBar value={progress} />}
      </div>
      <div className="transferActions">
        {old ? (
          <Icon label="Remover versão anterior" onClick={() => confirmRemoveDownload(task.key, title)}>
            <Trash2 size={18} />
          </Icon>
        ) : (
          <>
            {running || queued ? (
              <Icon label="Pausar download" onClick={() => void downloads().pause(task.key).catch(warn)}>
                <Pause size={18} />
              </Icon>
            ) : (
              <Icon
                label={task.state === 'failed' ? 'Tentar novamente' : 'Retomar download'}
                onClick={retry}
              >
                {task.state === 'failed' ? <RefreshCw size={18} /> : <Play size={18} />}
              </Icon>
            )}
            <Icon
              label="Cancelar download"
              onClick={() =>
                confirmAction(
                  'Cancelar o download?',
                  'Os trechos salvos deste episódio serão removidos. O original não será alterado.',
                  'Cancelar download',
                  () => downloads().remove(task.key),
                )
              }
            >
              <X size={19} />
            </Icon>
          </>
        )}
      </div>
    </div>
  )
}
export function Downloads() {
  const lib = useData((s) => s.lib),
    dl = useData((s) => s.downloads),
    online = useData((s) => s.online)
  const [filter, set] = useState('all')
  const [taskLimit, setTasks] = useState(60)
  const [oldLimit, setOld] = useState(60)
  const stale = (d: Task) => !lib.episodes[d.id] || fileKey(lib.episodes[d.id].file) !== d.key
  const old = dl.filter(stale),
    current = dl.filter((d) => !stale(d))
  const tasks = current.filter((d) => d.state !== 'ready'),
    ready = current.filter((d) => d.state === 'ready').reverse()
  const local = useMemo(
    () => Object.values(lib.episodes).filter((e) => e.file.provider === 'local'),
    [lib.episodes],
  )
  const all = ready.map((d) => lib.episodes[d.id]).concat(local)
  const episodes = all.filter(
    (e) =>
      filter === 'all' ||
      (filter === 'done' ? lib.progress[e.id]?.completed : !lib.progress[e.id]?.completed),
  )
  const completed = ready.filter((t) => lib.progress[t.id]?.completed)
  const remaining = tasks.reduce((n, d) => n + d.total - d.done, 0)
  return (
    <>
      <Heading>
        <Icon label="Armazenamento e dados" onClick={() => go('storage')}>
          <Settings2 size={22} />
        </Icon>
      </Heading>
      {!!tasks.length && (
        <Section
          title="Fila de downloads"
          extra={<span className="note">{size(remaining)} restantes</span>}
        >
          <div className="taskList">
            {tasks.slice(0, taskLimit).map((t) => (
              <TaskRow task={t} key={t.key} />
            ))}
          </div>
          {tasks.length > taskLimit && (
            <Button className="loadMore" onClick={() => setTasks((n) => n + 60)}>
              Mostrar mais downloads
            </Button>
          )}
          <p className="note">
            {online
              ? 'Mantenha o aplicativo aberto para terminar os downloads.'
              : 'A fila será retomada quando houver internet.'}
          </p>
        </Section>
      )}
      {!!all.length && (
        <Section title="Disponíveis offline">
          <div className="downloadOverview">
            <p className="metadata">
              <CircleCheck size={17} className="accent" />
              {count(all.length, 'episódio')} · {size(all.reduce((n, e) => n + e.file.size, 0))} neste
              dispositivo
            </p>
            <PlaySet ids={episodes.map((e) => e.id)} />
          </div>
          <FilterChips
            label="Filtrar downloads"
            value={filter}
            options={{ all: 'Todos', unplayed: 'Para ouvir', done: 'Ouvidos' }}
            onChange={set}
          />
          <Rows
            episodes={episodes}
            title="Nenhum download neste filtro"
            actions={(ep) =>
              ep.file.provider !== 'local' && (
                <Icon
                  label={'Remover download de ' + ep.title}
                  onClick={() => confirmRemoveDownload(fileKey(ep.file), ep.title)}
                >
                  <Trash2 size={17} />
                </Icon>
              )
            }
          />
          {!!completed.length && (
            <Button className="danger" onClick={() => clearCompleted()}>
              <Trash2 size={16} />
              Remover episódios já ouvidos
            </Button>
          )}
          {local.length > 0 && (
            <p className="note">
              Os arquivos importados na demonstração ficam apenas neste dispositivo.
            </p>
          )}
        </Section>
      )}
      {!all.length && !tasks.length && (
        <Empty
          title="Ouça mesmo sem internet"
          icon={online ? <Download /> : <CloudOff />}
          sub="Escolha “Baixar para ouvir offline” no menu de um episódio. Os downloads são exclusivos deste dispositivo."
        >
          <Button onClick={() => go('episodes')}>Escolher episódios</Button>
        </Empty>
      )}
      {!!old.length && (
        <Section title="Versões anteriores">
          <p className="note">
            O arquivo mudou ou saiu da biblioteca. Escolha quais cópias antigas deseja remover.
          </p>
          {old.slice(0, oldLimit).map((t) => (
            <TaskRow key={t.key} task={t} old />
          ))}
          {old.length > oldLimit && (
            <Button className="loadMore" onClick={() => setOld((n) => n + 60)}>
              Mostrar mais versões
            </Button>
          )}
        </Section>
      )}
    </>
  )
}
