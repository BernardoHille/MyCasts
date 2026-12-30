import { fileKey, type Episode } from '@/core/model'
import { type Download, type LibraryDB } from '@/data/db'
import { mediaURL, requestChunk } from './bridge'
import { CHUNK } from './range'
import { removeFile, space, verifyFile, insufficient, reconcileDownload } from './cache'
import { errorMessage, UserError } from '@/core/format'
export async function completeDownload(
  db: LibraryDB,
  item: Download,
  url: string,
  signal: AbortSignal,
  report: (bytes: number) => Promise<void>,
  fetcher = requestChunk,
  checksum?: string,
) {
  const { key, total } = item
  const available = (await space()).available
  const { bytes = 0 } = (await db.inventory.get(key)) ?? {}
  if (available !== null && available < total - bytes) throw insufficient()
  let done = 0
  for (let i = 0; i < Math.ceil(total / CHUNK); i++) {
    signal.throwIfAborted()
    await fetcher(url, total, i, signal)
    done = Math.min(total, done + CHUNK)
    await report(done)
  }
  if (!(await verifyFile(db, key, total, signal, checksum))) {
    if (checksum?.startsWith('sha256:')) {
      await removeFile(db, key, true)
      throw new UserError('A verificação de integridade falhou. Baixe o arquivo de novo.')
    }
    throw new UserError('Arquivo incompleto. Verifique o espaço e retome o download.')
  }
}
export class DownloadManager {
  private busy = false
  private active?: { key: string; control: AbortController }
  private disposed = false
  private channel?: BroadcastChannel
  constructor(
    private db: LibraryDB,
    private episode: (id: string) => Episode | undefined,
    private notify: (items: Download[], speed: number) => void,
  ) {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('mc-download-' + db.owner)
      this.channel.onmessage = (e) => {
        if (e.data.pause === this.active?.key && e.data.pause) this.active?.control.abort()
        void this.refresh()
        if (e.data.start) void this.pump()
      }
    }
  }
  async init() {
    await this.exclusive(async () => {
      const rows = await this.db.downloads.toArray()
      for (const item of rows) {
        if (item.state === 'running') await this.db.downloads.update(item.key, { state: 'queued' })
        if (item.state === 'ready') await reconcileDownload(this.db, item)
      }
    })
    await this.refresh()
    void this.pump()
  }
  private async exclusive(task: () => Promise<void>) {
    if (navigator.locks)
      await navigator.locks.request(
        'mc-download-' + this.db.owner,
        { ifAvailable: true },
        async (lock) => {
          if (lock) await task()
        },
      )
    else await task()
  }
  async add(items: Episode[]) {
    const now = Date.now()
    await this.db.transaction('rw', this.db.downloads, async () => {
      for (const [i, ep] of items.entries()) {
        const key = fileKey(ep.file)
        const prev = await this.db.downloads.get(key)
        if (
          ep.file.provider === 'local' ||
          !ep.file.size ||
          prev?.state === 'ready' ||
          prev?.state === 'running'
        )
          continue
        await this.db.downloads.put({
          key,
          id: ep.id,
          total: ep.file.size,
          done: prev?.done ?? 0,
          created: prev?.created ?? now + i,
          state: 'queued',
        })
      }
    })
    await this.refresh()
    this.channel?.postMessage({ start: true })
    void this.pump()
  }
  private async refresh(speed = 0) {
    if (!this.disposed) this.notify(await this.db.downloads.orderBy('created').toArray(), speed)
  }
  async pause(key: string) {
    if (this.active?.key === key) this.active.control.abort()
    this.channel?.postMessage({ pause: key })
    await this.db.downloads.update(key, { state: 'paused' })
    await this.refresh()
  }
  async remove(key: string) {
    await this.pause(key)
    await removeFile(this.db, key)
    await this.refresh()
    this.channel?.postMessage({})
  }
  async pump() {
    if (this.busy || this.disposed || navigator.onLine === false) return
    this.busy = true
    try {
      await this.exclusive(async () => {
        while (!this.disposed && navigator.onLine !== false) {
          const item = await this.db.downloads
            .orderBy('created')
            .filter((d) => d.state === 'queued')
            .first()
          if (!item) break
          const { key } = item
          const control = new AbortController()
          this.active = { key, control }
          await this.db.downloads.update(key, { state: 'running' })
          await this.refresh()
          try {
            const ep = this.episode(item.id)
            if (!ep || fileKey(ep.file) !== key)
              throw new UserError('A versão mudou. Remova o download antigo e baixe a versão atual.')
            const url = await mediaURL(this.db, ep)
            const begin = performance.now()
            let last = 0
            await completeDownload(
              this.db,
              item,
              url,
              control.signal,
              async (done) => {
                control.signal.throwIfAborted()
                if (performance.now() - last < 200 && done !== item.total) return
                last = performance.now()
                await this.db.downloads.update(key, { done })
                await this.refresh((Math.max(0, done - item.done) * 1000) / Math.max(1, last - begin))
              },
              requestChunk,
              ep.file.checksum,
            )
            control.signal.throwIfAborted()
            await this.db.downloads.update(key, { state: 'ready', done: item.total })
          } catch (e) {
            if (!control.signal.aborted)
              await this.db.downloads.update(
                key,
                navigator.onLine
                  ? {
                      state: 'failed',
                      error: errorMessage(e, 'Falha no download. Retome para tentar de novo.'),
                    }
                  : { state: 'queued' },
              )
          } finally {
            this.active = undefined
            await this.refresh()
            this.channel?.postMessage({})
          }
        }
      })
    } finally {
      this.busy = false
    }
  }
  dispose() {
    this.disposed = true
    this.active?.control.abort()
    this.channel?.close()
  }
}
