import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  ChevronRight,
  CloudUpload,
  FileAudio,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  Pencil,
  RefreshCw,
  Rss,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react'
import { DEMO } from '@/core/model'
import { accept } from '@/core/metadata'
import { alphabetical } from '@/core/library'
import { count, date, duration, fold, number, size } from '@/core/format'
import { useData, notify } from '@/data/store'
import { pickerReady } from '@/drive/picker'
import {
  type Draft,
  busy,
  useJob,
  job,
  resetJob,
  cancelJob,
  commitImport,
  changeDraft,
  changeSelection,
  chooseDriveFiles,
  loadLocal,
  readSelectedTags,
  scan,
} from '@/import/jobs'
import { ArtworkField, FormActions } from './dialogs'
import {
  Button,
  Cover,
  Empty,
  Field,
  PeriodDate,
  Heading,
  Icon,
  Overlay,
  ProgressBar,
  Section,
} from './base'
import { confirmAction, go, setUI, ui, useUI } from './nav'
import { Setting } from './preferences'
const formValue = (f: FormData, key: string) => String(f.get(key) ?? '').trim()
function abandon() {
  confirmAction(
    'Descartar esta revisão?',
    'As alterações ainda não importadas serão perdidas. Os arquivos originais ficarão como estão.',
    'Descartar',
    resetJob,
  )
}
export function dropped(files: File[], destination?: string) {
  if (busy(job())) {
    notify('Aguarde ou cancele a importação atual.')
    return
  }
  const run = () => {
    resetJob()
    void loadLocal(files, destination)
  }
  if (job().rows.length)
    confirmAction(
      'Substituir a seleção?',
      'A revisão atual será descartada. Arquivos enviados anteriormente serão preservados.',
      'Substituir seleção',
      run,
    )
  else run()
}
function InputFiles({ folder = false, destination }: { folder?: boolean; destination?: string }) {
  const props = folder ? { webkitdirectory: '', directory: '' } : { accept }
  return (
    <label className={'fileControl btn ' + (folder ? '' : 'primary')}>
      {folder ? <FolderOpen size={18} /> : <FileAudio size={18} />}
      {folder ? 'Escolher pasta' : 'Escolher arquivos'}
      <input
        aria-label={folder ? 'Escolher pasta' : 'Escolher arquivos'}
        type="file"
        multiple
        {...props}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length) dropped(files, destination)
          e.target.value = ''
        }}
      />
    </label>
  )
}
function ImportSources({ destination }: { destination?: string }) {
  const account = useData((s) => s.account),
    folder = useData((s) => s.device.folder)
  const show = useData((s) => s.lib.podcasts[destination || ''])
  const canPick = !!account?.drive && pickerReady()
  return (
    <>
      {show && (
        <p className="note">
          Você está adicionando episódios a <strong>{show.name}</strong>.
        </p>
      )}
      <div className="dropzone">
        <CloudUpload size={41} strokeWidth={1.6} />
        <h2>
          <span className="desktopOnly">Arraste seus áudios para cá</span>
          <span className="mobileOnly">Áudios do dispositivo</span>
        </h2>
        <p className="note">MP3, M4A, AAC, OGG, WAV e FLAC</p>
        <div className="flow">
          <InputFiles destination={destination} />
          {'webkitdirectory' in document.createElement('input') && (
            <InputFiles folder destination={destination} />
          )}
        </div>
      </div>
      <p className="note importHint">
        {DEMO
          ? 'Na demonstração, os arquivos ficam apenas neste perfil do navegador e podem ser removidos pelo sistema.'
          : 'A revisão acontece neste aparelho. Só depois de você confirmar, os originais serão enviados ao Google Drive sem recompressão.'}{' '}
        A reprodução de cada formato depende do navegador.
      </p>
      <Section title="Outras origens">
        {canPick ? (
          <>
            <Setting
              title="Escolher arquivos do Drive"
              icon={HardDrive}
              sub="Adicionar sem copiar arquivos que já estão no Drive."
              onClick={() => void chooseDriveFiles(destination)}
            />
            {folder && (
              <Setting
                icon={FolderOpen}
                title={'Sincronizar ' + folder.name}
                sub="Verificar a pasta e as subpastas autorizadas."
                onClick={() => void scan()}
              />
            )}
            <Setting
              title={folder ? 'Configurações do Drive' : 'Selecionar uma pasta do Drive'}
              link="drive"
              icon={FolderOpen}
            />
          </>
        ) : (
          <Setting
            icon={HardDrive}
            title="Google Drive"
            link="drive"
            sub={
              DEMO
                ? 'Conexão disponível no modo privado.'
                : 'Conecte uma conta para enviar e selecionar arquivos.'
            }
          />
        )}
        <Setting
          icon={Rss}
          title="Adicionar feed RSS"
          link="rss"
          sub="Revisar os episódios antes de importar."
        />
      </Section>
    </>
  )
}
function RowEditor({ item, onClose }: { item?: Draft; onClose: () => void }) {
  const [art, set] = useState(item?.artwork)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const podcast = formValue(f, 'podcast'),
      title = formValue(f, 'title'),
      season = formValue(f, 'season'),
      published = formValue(f, 'published')
    const year = published ? +published.slice(0, 4) : Number(formValue(f, 'year')) || undefined
    if (item) {
      if (!podcast || !title) {
        notify('Preencha o título e o nome do podcast.')
        return
      }
      changeDraft(item.id, {
        title,
        podcast,
        number: formValue(f, 'number') || undefined,
        season: season || undefined,
        published: published || undefined,
        year,
        description: formValue(f, 'description'),
        category: formValue(f, 'category'),
        author: formValue(f, 'author'),
        artwork: art,
      })
    } else
      changeSelection((row) =>
        row.selected
          ? {
              ...row,
              title: title ? (title + ' ' + row.title).slice(0, 600) : row.title,
              podcast: podcast || row.podcast,
              season: season || row.season,
              published: published || row.published,
              year: year || row.year,
              artwork: art || row.artwork,
              author: formValue(f, 'author') || row.author,
              category: formValue(f, 'category') || row.category,
            }
          : row,
      )
    onClose()
  }
  return (
    <Overlay className="wide" title={item ? 'Revisar episódio' : 'Editar seleção'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="note">
          {item
            ? item.file.name +
              ' · ' +
              size(item.file.size) +
              ' · ' +
              (item.duration ? duration(item.duration) : 'Duração a conferir')
            : 'Os campos preenchidos serão aplicados aos episódios selecionados. Campos vazios preservam os valores atuais.'}
        </p>
        <ArtworkField name={item?.podcast || 'Podcast'} src={art} onChange={set} />
        <Field label={item ? 'Título do episódio' : 'Adicionar ao início de cada título'}>
          <input name="title" required={!!item} defaultValue={item?.title} maxLength={item ? 600 : 80} />
        </Field>
        <div className="formGrid">
          <Field label="Podcast existente ou novo">
            <input
              name="podcast"
              list="libraryShows"
              autoComplete="off"
              required={!!item}
              defaultValue={item?.podcast}
              maxLength={300}
            />
          </Field>
          {item && (
            <Field label="Número do episódio">
              <input name="number" maxLength={30} defaultValue={item.number} />
            </Field>
          )}
          <Field label="Temporada">
            <input name="season" maxLength={50} defaultValue={item?.season} />
          </Field>
          <Field label="Publicação original">
            <PeriodDate label="Publicação original" name="published" defaultValue={item?.published} />
          </Field>
          {item && (
            <Field label="Ano, se não souber a data">
              <input name="year" type="number" min={1000} max={9999} defaultValue={item.year} />
            </Field>
          )}
          <Field label="Autor ou apresentador">
            <input name="author" maxLength={400} defaultValue={item?.author} />
          </Field>
          <Field label="Categoria">
            <input name="category" maxLength={100} defaultValue={item?.category} />
          </Field>
        </div>
        {item && (
          <Field label="Descrição">
            <textarea name="description" maxLength={50000} defaultValue={item.description} />
          </Field>
        )}
        <FormActions action="Aplicar" cancel={onClose} />
      </form>
    </Overlay>
  )
}
function Review() {
  const { rows, details, error } = useJob(),
    shows = useData((s) => s.lib.podcasts),
    drive = useData((s) => s.account?.drive)
  const [limit, setLimit] = useState(45),
    [editor, setEditor] = useState<string>(),
    [term, search] = useState(''),
    [filter, choose] = useState('all')
  const selected = rows.filter((r) => r.selected && !r.blocked && !r.completed)
  const active = rows.filter((r) => !r.completed && !r.blocked)
  const total = selected.reduce((n, row) => n + row.file.size, 0)
  const names = useMemo(
    () =>
      [...new Set([...Object.values(shows).map((s) => s.name), ...rows.map((r) => r.podcast)])].sort(
        alphabetical.compare,
      ),
    [shows, rows],
  )
  const coverMap = new Map(Object.values(shows).map((s) => [fold(s.name), s]))
  const matched = rows.filter(
    (r) =>
      (filter === 'all' ||
        (filter === 'review' && (r.confidence === 'baixa' || r.warning)) ||
        (filter === 'duplicate' && r.duplicate) ||
        (filter === 'selected' && r.selected)) &&
      (!term || fold([r.title, r.podcast, r.file.name].join(' ')).includes(fold(term))),
  )
  const missingDrive = !DEMO && !drive
  const canRead = selected.some((row) => row.file.provider === 'drive')
  const all = active.length > 0 && selected.length === active.length
  const duplicates = rows.filter((r) => r.duplicate)
  function proceed() {
    if (!selected.length) return
    confirmAction(
      'Confirmar importação?',
      count(selected.length, 'episódio') +
        ' · ' +
        size(total) +
        '. ' +
        (DEMO
          ? 'Os arquivos ficarão apenas neste navegador.'
          : canRead
            ? 'Os arquivos já no Drive serão vinculados sem cópia.'
            : 'Os originais serão enviados ao Google Drive na pasta do MyCasts ou na pasta escolhida.') +
        ' Confira se tem autorização para guardar estes arquivos.',
      'Confirmar importação',
      () => {
        void commitImport()
      },
      false,
    )
  }
  return (
    <>
      <div className="reviewTitle">
        <div>
          <h2>Revisar episódios</h2>
          <p className="note">
            {selected.length} de {count(rows.length, 'arquivo')} · {size(total)}
          </p>
        </div>
        <Button
          className="primary desktopOnly"
          disabled={!selected.length || missingDrive}
          onClick={proceed}
        >
          <Check size={17} />
          Importar seleção
        </Button>
      </div>
      {details && <p className="note blockHint">{details}</p>}
      {error && (
        <p role="alert" className="error blockHint">
          {error}
        </p>
      )}
      {duplicates.length > 0 && (
        <p className="note blockHint">
          {count(duplicates.length, 'possível duplicata', 'possíveis duplicatas')}. Confira os itens
          desmarcados. Os arquivos já incluídos não podem ser importados outra vez.
        </p>
      )}
      {missingDrive && (
        <p className="note blockHint">
          Conecte o Drive antes de enviar. Ao sair para autorizar, será preciso selecionar os arquivos
          novamente.{' '}
          <button className="textAction" onClick={() => go('drive')}>
            Configurar Drive
          </button>
        </p>
      )}
      <datalist id="libraryShows">
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="reviewActions">
        <label className="check">
          <input
            type="checkbox"
            checked={all}
            disabled={!active.length}
            onChange={() => changeSelection((r) => ({ ...r, selected: !all && !r.duplicate }))}
          />
          {all ? 'Desmarcar' : 'Selecionar'} todos
        </label>
        <Button disabled={!selected.length} onClick={() => setEditor('bulk')}>
          <Pencil size={16} />
          Editar em lote
        </Button>
        {canRead && (
          <Button
            onClick={() =>
              confirmAction(
                'Consultar as tags?',
                'Lê até 512 KB por arquivo selecionado e refaz as sugestões a partir das tags. Edições desta revisão podem ser substituídas.',
                'Ler tags',
                () => {
                  void readSelectedTags()
                },
                false,
              )
            }
          >
            Ler tags
          </Button>
        )}
        <button className="textAction push" onClick={abandon}>
          Descartar
        </button>
      </div>
      {rows.length > 4 && (
        <div className="reviewFilter">
          <div className="mainSearch">
            <Search size={17} />
            <input
              aria-label="Filtrar arquivos"
              type="search"
              value={term}
              placeholder="Filtrar arquivos"
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <select aria-label="Itens da revisão" value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="all">Todos</option>
            <option value="review">Para conferir</option>
            <option value="duplicate">Duplicatas</option>
            <option value="selected">Selecionados</option>
          </select>
        </div>
      )}
      <div className="reviewTable">
        {matched.slice(0, limit).map((r) => (
          <div key={r.id} className={'reviewRow ' + (!r.selected ? 'excluded' : '')}>
            <input
              type="checkbox"
              disabled={r.blocked || r.completed}
              aria-label={'Importar ' + r.file.name}
              checked={r.selected}
              onChange={() => changeDraft(r.id, { selected: !r.selected })}
            />
            <Cover small name={r.podcast} show={coverMap.get(fold(r.podcast))} src={r.artwork} />
            <button className="clip" onClick={() => setEditor(r.id)} disabled={r.blocked || r.completed}>
              <strong>{r.title}</strong>
              <small>
                {r.podcast}
                {r.number ? ' · Nº ' + r.number : ''}
                {r.published ? ' · ' + date(r.published) : r.year ? ' · ' + r.year : ''}
              </small>
              <small title={r.file.name}>{r.file.name}</small>
              {(r.duplicate || r.warning || r.completed) && (
                <small className="accent">{r.completed ? 'Importado' : r.duplicate || r.warning}</small>
              )}
            </button>
            <span className="desktopMeta">
              {r.duration ? duration(r.duration) : 'A conferir'}
              <small>{size(r.file.size)}</small>
            </span>
            <span className="desktopMeta">{'Confiança ' + r.confidence}</span>
            <Icon
              label={'Editar ' + r.file.name}
              onClick={() => setEditor(r.id)}
              disabled={r.blocked || r.completed}
            >
              <Pencil size={18} />
            </Icon>
          </div>
        ))}
        {!matched.length && <p className="note">Nenhum item neste filtro.</p>}
      </div>
      {matched.length > limit && (
        <Button className="loadMore" onClick={() => setLimit(limit + 45)}>
          Mostrar mais
        </Button>
      )}
      <div className="reviewEnd">
        <p className="note">
          {count(selected.length, 'episódio')} · {size(total)}
        </p>
        <Button className="primary" disabled={!selected.length || missingDrive} onClick={proceed}>
          Importar seleção
        </Button>
      </div>
      {editor && (
        <RowEditor item={rows.find((r) => r.id === editor)} onClose={() => setEditor(undefined)} />
      )}
    </>
  )
}
export function ImportPage() {
  const state = useJob(),
    files = useUI((s) => s.files),
    destination = useUI((s) => s.id)
  useEffect(() => {
    if (files && files === ui().files) {
      setUI({ files: undefined })
      dropped(files, destination)
    }
  }, [files, destination])
  return (
    <div className="importBody">
      <Heading previous="library" />
      {state.phase === 'idle' && (
        <>
          {state.error && (
            <p role="alert" className="error">
              {state.error}
            </p>
          )}
          <ImportSources destination={destination} />
        </>
      )}
      {busy(state) && (
        <div className="jobProgress">
          <LoaderCircle className="spin accent" size={31} />
          <h2>{state.label}</h2>
          <p className="note">{state.details}</p>
          {state.progress > 0 && (
            <>
              <ProgressBar value={state.progress} />
              <p className="note">{number(state.progress * 100, 0)}%</p>
            </>
          )}
          <Button onClick={cancelJob}>
            <X size={17} />
            Cancelar
          </Button>
        </div>
      )}
      {state.phase === 'review' && <Review />}
      {state.phase === 'failed' && (
        <Empty title="Importação interrompida" icon={<TriangleAlert />} sub={state.error}>
          {state.retry && (
            <Button onClick={state.retry}>
              <RefreshCw size={16} />
              Tentar novamente
            </Button>
          )}
          <Button onClick={resetJob}>Voltar às origens</Button>
        </Empty>
      )}
      {state.phase === 'done' && (
        <Empty title={state.label} icon={<Check />} sub={state.details}>
          <Button
            className="primary"
            onClick={() => {
              resetJob()
              go('episodes')
            }}
          >
            Ver episódios
          </Button>
          <Button onClick={resetJob}>Importar mais</Button>
        </Empty>
      )}
    </div>
  )
}
export function ImportStatus() {
  const s = useJob(),
    page = useUI((s) => s.page)
  if (page === 'import' || s.phase === 'idle') return null
  return (
    <div className="status">
      {busy(s) ? <LoaderCircle className="spin" size={16} /> : null}
      {s.phase === 'failed' ? 'Importação interrompida' : s.label}
      <button onClick={() => go('import')}>
        Ver
        <ChevronRight size={15} />
      </button>
      {!busy(s) && s.phase !== 'review' && (
        <Icon label="Dispensar aviso" onClick={resetJob}>
          <X size={15} />
        </Icon>
      )}
    </div>
  )
}
