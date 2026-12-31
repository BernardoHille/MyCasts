import { create } from 'zustand'
import { type Tags, type Inference, infer, duplicateIndex, audioMime } from '@/core/metadata'
import { DEMO, type Podcast, type Episode, type Device, type AudioFile, uuid } from '@/core/model'
import { count, fold, UserError, errorMessage } from '@/core/format'
import { resizeArtwork } from '@/core/artwork'
import { data, devicePrefs, localDB, mutate, notify, syncNow } from '@/data/store'
import { sourceId } from '@/core/identity'
import type { Update } from '@/data/sync'
import { provider, readRemote } from '@/media/cloud'
import { DriveClient } from '@/drive/api'
import { type DriveFile, isAudio, toAudio } from '@/drive/files'
import { scanDrive, type ScanResult } from '@/drive/scan'
import { pick } from '@/drive/picker'
import { type Resume, uploadFile, localSource } from '@/drive/upload'
import { MetadataReader } from './reader'

export type Draft = Inference & {
  id: string
  selected: boolean
  file: AudioFile
  artwork?: string
  duration: number
  local?: File
  duplicate?: string
  blocked?: boolean
  warning?: string
  resume?: Resume
  completed?: boolean
  uploaded?: AudioFile
}
type Job = {
  phase: 'idle' | 'reading' | 'scanning' | 'saving' | 'review' | 'done' | 'failed'
  rows: Draft[]
  label: string
  details: string
  progress: number
  error: string
  lastScan?: ScanResult
  retry?: () => Promise<void>
}
const empty: Job = { phase: 'idle', rows: [], label: '', details: '', progress: 0, error: '' }
export const useJob = create<Job>(() => empty)
export const job = useJob.getState
const update = useJob.setState
export const busy = (s: Job) => ['reading', 'scanning', 'saving'].includes(s.phase)
let controller: AbortController | undefined
export function cancelJob() {
  controller?.abort()
}
export function resetJob() {
  cancelJob()
  controller = undefined
  update(empty, true)
}
export function changeDraft(id: string, patch: Partial<Draft>) {
  if (!busy(job()))
    update((s) => ({ rows: s.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) }))
}
export function changeSelection(operation: (row: Draft, index: number) => Draft) {
  if (!busy(job()))
    update((s) => ({ rows: s.rows.map((r, i) => (r.blocked || r.completed ? r : operation(r, i))) }))
}
export function apiForAccount() {
  if (DEMO) throw new UserError('A demonstração não acessa seu Google Drive.')
  const account = data().account
  if (!account?.drive) throw new UserError('Conecte sua conta do Google Drive primeiro.')
  return new DriveClient(account.id)
}
async function run(
  phase: Job['phase'],
  task: (signal: AbortSignal) => Promise<void>,
  retry?: () => Promise<void>,
) {
  if (busy(job())) return
  const token = new AbortController()
  controller = token
  const signal = token.signal
  if (phase === 'scanning' || (phase === 'reading' && !job().rows.length))
    update({ lastScan: undefined })
  update({ phase, label: 'Preparando…', details: '', progress: 0, error: '', retry: undefined })
  try {
    await task(signal)
  } catch (error) {
    if (controller !== token) return
    const rows = job().rows
    const cancelled = signal.aborted || (error instanceof DOMException && error.name === 'AbortError')
    update({
      phase: rows.length ? 'review' : cancelled ? 'idle' : 'failed',
      error: cancelled
        ? 'Operação interrompida. Os itens já concluídos foram mantidos.'
        : errorMessage(error, 'Falha ao processar os arquivos. Confira a conexão e tente novamente.'),
      retry: cancelled && !rows.length ? undefined : retry,
    })
  } finally {
    if (controller === token) controller = undefined
  }
}
async function fromTags(
  file: AudioFile,
  folder: string,
  tags: Tags,
  destination?: string,
): Promise<Draft> {
  const meta = infer(file.name, folder, tags)
  let artwork: string | undefined
  if (tags.cover)
    try {
      artwork = await resizeArtwork(tags.cover, 520)
    } catch {}
  return {
    ...meta,
    id: uuid(),
    podcast: data().lib.podcasts[destination || '']?.name || meta.podcast || 'Episódios avulsos',
    artwork,
    selected: true,
    warning: tags.warning,
    duration: tags.duration || 0,
    file: {
      ...file,
      artist: tags.artist?.slice(0, 2000),
      album: tags.album?.slice(0, 2000),
      genre: tags.genre?.slice(0, 2000),
      bitrate: tags.bitrate,
      codec: tags.codec?.slice(0, 400),
      sampleRate: tags.sampleRate,
      adtsSamples: tags.adtsSamples,
      checksum: file.checksum ?? tags.checksum,
    },
  }
}
function checkDuplicates(rows: Draft[]) {
  const ix = duplicateIndex(data().lib)
  return rows.map((row) => {
    const same = ix.find(row.file)
    if (same) {
      const blocked =
        (same.match.file.key === row.file.key && same.match.file.provider === row.file.provider) ||
        (same.exact && row.file.provider === 'local')
      return {
        ...row,
        blocked,
        selected: false,
        duplicate:
          (blocked ? 'Já incluído' : same.exact ? 'Conteúdo idêntico' : 'Mesmo nome e tamanho') +
          ' · ' +
          same.match.title,
      }
    }
    ix.add({
      id: row.id,
      podcastId: '',
      title: row.title,
      number: row.number,
      file: row.file,
      added: 0,
      description: '',
      duration: row.duration,
    })
    return row
  })
}
function review(rows: Draft[], extra: Partial<Job> = {}) {
  if (!rows.length) throw new UserError('Nenhum arquivo de áudio compatível foi encontrado.')
  update({
    phase: 'review',
    rows: checkDuplicates(rows),
    label: 'Revisar episódios',
    progress: 0,
    error: '',
    ...extra,
  })
}
export async function loadLocal(files: File[], destination?: string) {
  await run(
    'reading',
    async (signal) => {
      const valid = files.filter((f) => audioMime(f.name) && f.size > 0),
        rows: Draft[] = []
      const reader = new MetadataReader()
      try {
        for (const [i, file] of valid.entries()) {
          signal.throwIfAborted()
          const folder = file.webkitRelativePath?.split('/').slice(0, -1).join('/') || ''
          const mime = audioMime(file.name)
          update({
            label: 'Lendo metadados',
            details: i + 1 + ' de ' + valid.length + ' · ' + file.name,
            progress: i / valid.length,
          })
          const tags = await reader.read(
            file.type ? file : file.slice(0, file.size, mime),
            false,
            signal,
          )
          const audio: AudioFile = {
            key: uuid(),
            provider: 'local',
            size: file.size,
            name: file.name,
            mime,
            version: tags.checksum || String(file.lastModified),
          }
          const draft = await fromTags(audio, folder, tags, destination)
          const unsupported = !document.createElement('audio').canPlayType(mime)
          if (unsupported)
            draft.warning = 'Este navegador pode não reproduzir o formato. O original será preservado.'
          if (!tags.codec && tags.warning) draft.selected = false
          rows.push({ ...draft, local: file })
        }
      } finally {
        reader.stop()
      }
      signal.throwIfAborted()
      review(rows, {
        details:
          files.length > valid.length
            ? count(files.length - valid.length, 'arquivo ignorado', 'arquivos ignorados') +
              ' por formato ou tamanho.'
            : '',
      })
    },
    () => loadLocal(files, destination),
  )
}
async function driveTags(reader: MetadataReader, audio: AudioFile, signal: AbortSignal) {
  try {
    signal.throwIfAborted()
    const owner = data().account!.id
    const partial = audio.size > 512 * 1024
    const head = await readRemote(provider(owner), audio, {
      start: 0,
      end: Math.min(512 * 1024, audio.size) - 1,
    })
    return await reader.read(new Blob([head], { type: audio.mime }), partial, signal)
  } catch (e) {
    signal.throwIfAborted()
    return {
      warning: errorMessage(e, 'Não foi possível ler as tags. Revise o nome do arquivo.'),
    } as Tags
  }
}
export async function chooseDriveFiles(destination?: string) {
  await run(
    'reading',
    async (signal) => {
      const api = apiForAccount()
      update({ label: 'Escolha os arquivos no Google Drive' })
      const ids = await pick(data().account!.id)
      signal.throwIfAborted()
      if (!ids.length) {
        update({ phase: 'idle' })
        return
      }
      const reader = new MetadataReader(),
        rows: Draft[] = []
      try {
        for (const [i, id] of ids.entries()) {
          update({
            label: 'Lendo arquivos do Drive',
            details: i + 1 + ' de ' + ids.length,
            progress: i / ids.length,
          })
          const file = await api.get(id, signal)
          if (!isAudio(file) || file.capabilities?.canDownload === false) continue
          const audio = toAudio(file)
          const tags = await driveTags(reader, audio, signal)
          rows.push(await fromTags(audio, '', tags, destination))
        }
      } finally {
        reader.stop()
      }
      signal.throwIfAborted()
      review(rows, {
        details:
          'Leitura limitada aos primeiros 512 KB por arquivo. A duração será conferida ao reproduzir.',
      })
    },
    () => chooseDriveFiles(destination),
  )
}
export async function readSelectedTags() {
  await run('reading', async (signal) => {
    const rows = job().rows.slice(),
      reader = new MetadataReader()
    const selected = rows.filter((r) => r.selected && r.file.provider === 'drive' && !r.completed)
    const records = new Map<string, Draft>()
    try {
      for (const [i, row] of selected.entries()) {
        update({
          label: 'Consultando tags do Drive',
          details: i + 1 + ' de ' + selected.length + ' · ' + row.file.name,
          progress: i / selected.length,
        })
        const tags = await driveTags(reader, row.file, signal)
        const merged = await fromTags(row.file, row.podcast, tags)
        records.set(row.id, {
          ...row,
          ...merged,
          id: row.id,
          podcast: tags.show || tags.album || row.podcast,
        })
      }
    } finally {
      reader.stop()
    }
    signal.throwIfAborted()
    update({
      phase: 'review',
      rows: rows.map((r) => records.get(r.id) || r),
      label: 'Revisar episódios',
      details: 'Tags lidas. Confira as sugestões antes de importar.',
    })
  })
}
export function describeScan(scan: ScanResult) {
  const n = (key: 'missing' | 'renamed' | 'replaced' | 'moved' | 'restored') =>
    scan.changes.filter((x) => x[key]).length
  return [
    count(scan.discovered.length, 'arquivo novo', 'arquivos novos'),
    n('renamed') + ' renomeados',
    n('moved') + ' movidos',
    n('replaced') + ' alterados',
    n('missing') + ' ausentes',
    n('restored') + ' recuperados',
  ].join(' · ')
}
async function fromDrive(
  files: DriveFile[],
  checkpoint: Partial<Device>,
  root: string,
  signal: AbortSignal,
) {
  const rows: Draft[] = []
  for (const [i, file] of files.entries()) {
    if (i % 200 === 0) {
      signal.throwIfAborted()
      await new Promise<void>((r) => setTimeout(r, 0))
    }
    const folder = checkpoint.folders?.[file.parents?.[0] || ''] || ''
    rows.push(await fromTags(toAudio(file, undefined, root), folder, {}))
  }
  return rows
}
export async function scan(full = false) {
  await run(
    'scanning',
    async (signal) => {
      const api = apiForAccount()
      const { device, lib } = data(),
        folder = device.folder
      if (!folder) throw new UserError('Selecione uma pasta para sincronizar.')
      update({ label: 'Procurando arquivos no Drive' })
      const result = await scanDrive({
        api,
        device,
        folder,
        library: Object.values(lib.episodes),
        signal,
        full,
        progress: (state) =>
          update({
            details:
              count(state.folders, 'pasta') +
              ' · ' +
              count(state.checked, 'arquivo verificado', 'arquivos verificados') +
              ' · ' +
              state.found +
              ' novos',
          }),
      })
      signal.throwIfAborted()
      const changes: Update[] = []
      for (const change of result.changes) {
        const ep = data().lib.episodes[change.id]
        if (ep && ep.file.key === change.file.key)
          changes.push({ kind: 'episodes', data: { ...ep, file: change.file } })
      }
      if (changes.length) await mutate(changes, true)
      const details = describeScan(result)
      if (result.discovered.length) {
        const fresh = await fromDrive(result.discovered, result.checkpoint, folder.id, signal)
        signal.throwIfAborted()
        review(fresh, { lastScan: result, details })
      } else {
        await devicePrefs(result.checkpoint)
        update({ phase: 'done', lastScan: result, label: 'Pasta sincronizada', details, progress: 1 })
      }
    },
    () => scan(full),
  )
}
export async function commitImport() {
  const selected = job().rows.filter((r) => r.selected && !r.blocked && !r.completed)
  if (!selected.length) {
    notify('Selecione pelo menos um episódio.')
    return
  }
  if (selected.some((r) => !r.podcast.trim() || !r.title.trim())) {
    notify('Preencha o nome do podcast e o título de cada episódio selecionado.')
    return
  }
  await run(
    'saving',
    async (signal) => {
      // Resolve changes from other devices before the final duplicate check.
      if (!DEMO) await syncNow()
      signal.throwIfAborted()
      const { account, lib, device } = data()
      if (!account) throw new UserError('Entre novamente.')
      const client = DEMO ? undefined : apiForAccount()
      const shows = new Map<string, Podcast>(Object.values(lib.podcasts).map((p) => [fold(p.name), p]))
      const stored = new Set(Object.keys(lib.podcasts))
      const ix = duplicateIndex(lib)
      let root = device.folder
      let saved = 0,
        skipped = 0
      const pending: Update[] = [],
        done: Draft[] = []
      async function flush() {
        if (!pending.length) return
        await mutate(pending.splice(0), false)
        for (const row of done) {
          row.completed = true
          row.selected = false
          row.local = undefined
          row.resume = undefined
        }
        saved += done.length
        done.length = 0
      }
      for (const [i, row] of selected.entries()) {
        signal.throwIfAborted()
        if (data().account?.id !== account.id) throw new UserError('A sessão mudou. Entre novamente.')
        const progress = (fraction: number) =>
          update({
            progress: (i + fraction) / selected.length,
            details: i + 1 + ' de ' + selected.length + ' · ' + row.file.name,
          })
        progress(0)
        update({ label: row.local && !DEMO ? 'Enviando ao Google Drive' : 'Adicionando à biblioteca' })
        const known = ix.find(row.file)
        if (known?.exact && (row.local || row.file.key === known.match.file.key)) {
          row.selected = false
          row.blocked = true
          row.duplicate = 'Já incluído · ' + known.match.title
          skipped++
          continue
        }
        const name = row.podcast.trim(),
          showKey = fold(name)
        const show = shows.get(showKey) ?? {
          id: uuid(),
          name,
          added: Date.now(),
          category: row.category,
          author: row.author,
          description: '',
          artwork: row.artwork,
        }
        let file = row.uploaded || row.file
        if (row.local && !row.uploaded) {
          if (client) {
            const folders = await client.uploadFolder(root, show.name, signal)
            if (!root) {
              root = folders.root
              await devicePrefs({ folder: root, cursor: undefined, folders: undefined })
            }
            const result = await uploadFile({
              api: client,
              parent: folders.target.id,
              source: localSource(row.local, file.name, file.mime, file.checksum),
              signal,
              progress: (bytes) => progress(bytes / file.size),
              state: (row.resume ??= {}),
            })
            file = toAudio(result, file, root.id)
            if (file.provider !== 'drive' || !file.size || !file.version)
              throw new UserError('O Drive não confirmou o arquivo. Tente novamente.')
            row.uploaded = file
          } else {
            await localDB().local.put(row.local, file.key)
          }
        }
        if (file.provider === 'local' && !DEMO) throw new UserError('Envio ao Google Drive incompleto.')
        signal.throwIfAborted()
        if (!stored.has(show.id)) {
          stored.add(show.id)
          shows.set(showKey, show)
          pending.push({ kind: 'podcasts', data: show })
        }
        const ep: Episode = {
          id: file.provider === 'drive' ? sourceId('drive', file.key) : row.id,
          podcastId: show.id,
          file,
          title: row.title.trim(),
          published: row.published || undefined,
          year: row.published ? +row.published.slice(0, 4) : row.year,
          season: row.season?.trim() || undefined,
          number: row.number?.trim() || undefined,
          duration: row.duration,
          description: row.description,
          added: Date.now(),
          artwork: show.artwork === row.artwork ? undefined : row.artwork,
        }
        pending.push({ kind: 'episodes', data: ep })
        ix.add(ep)
        done.push(row)
        if (row.local || done.length >= 150) {
          await flush()
          signal.throwIfAborted()
        }
      }
      await flush()
      void syncNow()
      const checkpoint = job().lastScan?.checkpoint
      if (checkpoint && root?.id === device.folder?.id) await devicePrefs(checkpoint)
      const details =
        count(saved, 'episódio adicionado', 'episódios adicionados') +
        (skipped ? ' · ' + count(skipped, 'duplicata ignorada', 'duplicatas ignoradas') : '')
      update({
        phase: 'done',
        rows: [],
        label: 'Importação concluída',
        progress: 1,
        details,
        error: '',
        retry: undefined,
      })
      notify(details)
    },
    commitImport,
  )
}
