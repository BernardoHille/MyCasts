import { useMemo, useRef, useState } from 'react'
import {
  ArchiveRestore,
  CloudUpload,
  Download,
  FileClock,
  FileDown,
  FileSearch,
  HardDrive,
  Headphones,
  Info,
  ListMusic,
  Music2,
  RefreshCw,
} from 'lucide-react'
import { DEMO, type Library } from '@/core/model'
import { errorMessage, count, date, dayKey, number, size, UserError } from '@/core/format'
import {
  parseBackup,
  planRestore,
  restoreOptions,
  type RestoreOptions,
  type Snapshot,
} from '@/core/backup'
import { gaps, groupByPodcast } from '@/core/library'
import { duplicateGroups } from '@/core/metadata'
import { data, localDB, mutate, notify, put, useData, warn, flushLocal } from '@/data/store'
import { backup, saveJSON } from '@/data/actions'
import { apiForAccount } from '@/import/jobs'
import { localSource, uploadFile } from '@/drive/upload'
import { Heading, Section, Button, Overlay } from './base'
import { Setting, Toggle } from './preferences'
import { Rows } from './episodes'
import { confirmAction, go } from './nav'

function Restore({
  snapshot,
  localKeys,
  onClose,
}: {
  snapshot: Snapshot
  localKeys: Set<string>
  onClose: () => void
}) {
  const [options, setOptions] = useState<RestoreOptions>(restoreOptions)
  const current = useData((s) => s.lib)
  const details = useMemo(
    () => planRestore(current, snapshot, options, localKeys),
    [current, snapshot, options, localKeys],
  )
  const confirm = () =>
    confirmAction(
      'Restaurar a biblioteca?',
      count(details.added, 'registro novo', 'registros novos') +
        ' e ' +
        count(details.modified, 'atualização', 'atualizações') +
        '. Nenhum arquivo original será alterado. Os dados serão sincronizados quando houver conexão.',
      'Restaurar',
      async () => {
        await flushLocal()
        const final = planRestore(data().lib, snapshot, options, localKeys)
        if (final.added !== details.added || final.modified !== details.modified)
          throw new UserError('A biblioteca mudou. Revise a prévia atualizada antes de continuar.')
        if (final.changes.length) await mutate(final.changes, true)
        onClose()
        notify('Restauração concluída. Seus áudios permanecem nas fontes originais.')
      },
      true,
    )
  return (
    <Overlay title="Revisar restauração" onClose={onClose}>
      <p className="note">
        Backup de {date(snapshot.created, true)} ·{' '}
        {count(Object.keys(snapshot.lib.podcasts).length, 'podcast')} ·{' '}
        {count(Object.keys(snapshot.lib.episodes).length, 'episódio')}
      </p>
      <Toggle
        title="Atualizar metadados existentes"
        value={options.metadata}
        onChange={(metadata) => setOptions({ ...options, metadata })}
        sub="Aplica títulos, capas, favoritos, playlists e marcadores do backup. Desativado, inclui apenas o que falta."
      />
      <Toggle
        title="Importar progresso"
        sub="Preserva a posição com a data mais recente."
        value={options.progress}
        onChange={(progress) => setOptions({ ...options, progress })}
      />
      <Toggle
        title="Incluir histórico de escuta"
        value={options.history}
        onChange={(history) => setOptions({ ...options, history })}
      />
      <Toggle
        title="Aplicar preferências"
        sub="Temas, reprodução e privacidade. As opções locais deste aparelho são preservadas."
        value={options.preferences}
        onChange={(preferences) => setOptions({ ...options, preferences })}
      />
      <div className="restoreSummary" role="status">
        <strong>
          {count(details.added, 'inclusão', 'inclusões')} ·{' '}
          {count(details.modified, 'alteração', 'alterações')}
        </strong>
        <p className="note">
          {number(details.skipped)} já existentes · {number(details.missing)} sem arquivo ou episódio
          correspondente · {number(details.conflicts)} com origem conflitante.
        </p>
        <p className="note">
          Feeds recuperados ficam com atualização manual. A fila existente é mantida.
        </p>
      </div>
      <div className="formActions">
        <Button onClick={onClose}>Cancelar</Button>
        <Button className="primary" disabled={!details.changes.length} onClick={confirm}>
          Restaurar dados
        </Button>
      </div>
    </Overlay>
  )
}
async function saveToDrive() {
  const api = apiForAccount()
  const signal = AbortSignal.timeout(15 * 60 * 1000)
  const root = data().device.folder ?? (await api.ensureFolder('root', 'MyCasts', signal))
  const destination = await api.ensureFolder(root.id, 'Backups', signal)
  const now = new Date()
  const name =
    'MyCasts - ' +
    dayKey(now.getTime()) +
    ' ' +
    now.toTimeString().slice(0, 8).replaceAll(':', '-') +
    '.json'
  const source = localSource(new Blob([JSON.stringify(backup(data().lib))]), name, 'application/json')
  await uploadFile({ api, signal, parent: destination.id, source, state: {} })
  notify('Backup salvo em ' + root.name + ' / Backups.')
}
function PreservationTools() {
  const [restore, setRestore] = useState<{ snapshot: Snapshot; localKeys: Set<string> }>()
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const canUpload = useData((s) => s.account?.drive)
  const input = useRef<HTMLInputElement>(null)
  async function read(file: File) {
    setBusy(true)
    setError('')
    try {
      if (file.size > 256 * 1024 ** 2)
        throw new UserError(
          'Este navegador aceita backups de até 256 MB. Separe os dados antes de restaurar.',
        )
      const snapshot = parseBackup(await file.text(), DEMO)
      const localKeys = DEMO
        ? new Set(await localDB().local.toCollection().primaryKeys())
        : new Set<string>()
      setRestore({ snapshot, localKeys })
    } catch (e) {
      setError(errorMessage(e, 'Falha ao abrir o arquivo. Escolha um backup JSON do MyCasts.'))
    } finally {
      setBusy(false)
    }
  }
  const exportDrive = () =>
    confirmAction(
      'Guardar uma cópia no Drive?',
      'Um novo JSON com seu acervo, histórico, notas e preferências será criado na subpasta Backups. Confira se a pasta de destino é privada.',
      'Salvar cópia',
      saveToDrive,
      false,
    )
  return (
    <>
      <Section title="Backup e restauração">
        <Setting
          icon={Download}
          title="Baixar backup completo"
          sub="JSON com a biblioteca, capas, listas, marcadores, histórico, progresso e preferências."
          onClick={() => saveJSON('Biblioteca', backup(data().lib))}
        />
        {!DEMO && (
          <Setting
            icon={CloudUpload}
            title="Salvar backup no Google Drive"
            link={canUpload ? undefined : 'drive'}
            onClick={canUpload ? exportDrive : undefined}
            sub={
              canUpload
                ? 'Cria uma cópia nova na pasta Backups.'
                : 'Conecte o Google Drive para salvar uma cópia.'
            }
          />
        )}
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Selecionar backup"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
        <Setting
          icon={ArchiveRestore}
          title={busy ? 'Conferindo dados…' : 'Restaurar de um backup'}
          sub="Escolha um arquivo JSON e revise as alterações antes de confirmar."
          onClick={() => input.current?.click()}
          disabled={busy}
        />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p className="note blockHint">
          Guarde o backup em local privado. Ele inclui os endereços dos arquivos e exclui os áudios,
          downloads e credenciais.
        </p>
      </Section>
      <Section title="Exportar separadamente">
        <Setting
          icon={FileDown}
          title="Metadados da coleção"
          onClick={() => {
            const { podcasts, episodes, feeds } = data().lib
            saveJSON('Metadados', { podcasts, episodes, feeds })
          }}
        />
        <Setting
          icon={FileClock}
          title="Histórico de escuta"
          onClick={() => saveJSON('Histórico', Object.values(data().lib.sessions))}
        />
        <Setting
          icon={Headphones}
          title="Posições de reprodução"
          onClick={() => saveJSON('Progresso', Object.values(data().lib.progress))}
        />
        <Setting
          icon={ListMusic}
          title="Playlists e marcadores"
          onClick={() => {
            const { playlists, bookmarks } = data().lib
            saveJSON('Playlists e marcadores', { playlists, bookmarks })
          }}
        />
      </Section>
      {restore && <Restore {...restore} onClose={() => setRestore(undefined)} />}
    </>
  )
}
function inspect(podcasts: Library['podcasts'], episodes: Library['episodes']) {
  const items = Object.values(episodes),
    groups = groupByPodcast(items)
  const holes = Object.values(podcasts).flatMap((show) =>
    gaps(groups.get(show.id) || [], show.gaps).map((g) => ({ ...g, show })),
  )
  const dismissed = Object.values(podcasts).filter((show) => show.gaps?.length)
  const duplicated = duplicateGroups({ episodes })
  return {
    items,
    holes,
    dismissed,
    duplicated,
    unavailable: items.filter((e) => e.file.missing),
    total: items.reduce((s, e) => s + e.file.size, 0),
    checked: items.filter((e) => e.file.checksum).length,
  }
}
export function Preserve() {
  const podcasts = useData((s) => s.lib.podcasts),
    episodes = useData((s) => s.lib.episodes)
  const { holes, items, dismissed, duplicated, unavailable, total, checked } = useMemo(
    () => inspect(podcasts, episodes),
    [podcasts, episodes],
  )
  const [limit, setLimit] = useState(10),
    [groups, setGroups] = useState(5)
  return (
    <div className="preferencesBody">
      <Heading previous="library" />
      <div className="archiveSummary">
        <Music2 size={24} />
        <div>
          <strong>
            {count(items.length, 'episódio')} · {size(total)}
          </strong>
          <p className="note">
            {checked
              ? count(checked, 'arquivo') + ' com soma de verificação registrada.'
              : 'Nenhuma soma de verificação registrada.'}
          </p>
        </div>
      </div>
      <PreservationTools />
      <Section title="Arquivos de origem">
        <Setting
          icon={HardDrive}
          title="Verificar no Google Drive"
          link="drive"
          sub="Sincronize a pasta para encontrar arquivos movidos, alterados ou sem acesso."
        />
        {unavailable.length ? (
          <Rows episodes={unavailable} selectable />
        ) : (
          <p className="note">Nenhum arquivo marcado como indisponível.</p>
        )}
      </Section>
      <Section title="Possíveis duplicatas">
        {duplicated.length ? (
          <>
            <p className="note">
              Confira as origens. Você pode remover uma entrada pelo menu do episódio sem apagar o áudio
              no Drive.
            </p>
            {duplicated.slice(0, groups).map((group) => (
              <div key={group[0].id} className="duplicate">
                <h3>
                  {group[0].file.checksum ? 'Mesmo conteúdo' : 'Mesmo nome e tamanho'} ·{' '}
                  {size(group[0].file.size)}
                </h3>
                <Rows episodes={group} />
              </div>
            ))}
            {groups < duplicated.length && (
              <Button onClick={() => setGroups((g) => g + 10)}>Ver mais grupos</Button>
            )}
          </>
        ) : (
          <Setting
            icon={FileSearch}
            title="Nenhuma duplicata identificada"
            sub="A comparação usa a soma de verificação disponível ou o nome e o tamanho do arquivo."
          />
        )}
      </Section>
      <Section title="Lacunas na coleção">
        {!holes.length && <p className="note">Nenhuma lacuna identificada nas sequências numeradas.</p>}
        {holes.slice(0, limit).map((h) => (
          <div className="setting savedFeed" key={h.show.id + h.id}>
            <Info size={18} />
            <button className="settingInfo" onClick={() => go('podcast', h.show.id)}>
              <strong>Possível episódio ausente: {h.number}</strong>
              <small>
                {h.show.name}
                {h.season ? ' · Temporada ' + h.season : ''}
              </small>
            </button>
            <Button
              onClick={() =>
                void put('podcasts', { ...h.show, gaps: [...(h.show.gaps ?? []), h.id] }, true).catch(
                  warn,
                )
              }
            >
              Ignorar
            </Button>
          </div>
        ))}
        {holes.length > limit && (
          <Button onClick={() => setLimit((n) => n + 20)}>Ver mais lacunas</Button>
        )}
        {dismissed.map((show) => (
          <Setting
            icon={RefreshCw}
            key={show.id}
            title={'Rever lacunas de ' + show.name}
            sub={count(show.gaps!.length, 'lacuna ignorada', 'lacunas ignoradas')}
            onClick={() => void put('podcasts', { ...show, gaps: [] }, true).catch(warn)}
          />
        ))}
      </Section>
    </div>
  )
}
