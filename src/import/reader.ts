import type { Tags } from '@/core/metadata'
import { UserError } from '@/core/format'
// One file at a time keeps long episodes off the main thread and bounds peak memory.
export class MetadataReader {
  private worker?: Worker
  async read(file: Blob, partial: boolean, signal: AbortSignal): Promise<Tags> {
    signal.throwIfAborted()
    if (typeof Worker === 'undefined')
      return { warning: 'Leitura de tags indisponível neste navegador.' }
    this.worker ??= new Worker('/tags.js', { name: 'MyCasts · Metadados' })
    const worker = this.worker
    return new Promise((resolve, reject) => {
      const clear = () => {
        clearTimeout(timer)
        worker.onmessage = null
        worker.onerror = null
        signal.removeEventListener('abort', cancel)
      }
      const cancel = () => {
        clear()
        this.stop()
        reject(signal.reason)
      }
      const timer = setTimeout(
        () => {
          clear()
          this.stop()
          resolve({ warning: 'Leitura demorada. Revise os campos antes de importar.' })
        },
        Math.max(35000, Math.ceil(file.size / 1024 ** 2) * 100),
      )
      signal.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }) => {
        clear()
        resolve(data)
      }
      worker.onerror = (e) => {
        e.preventDefault()
        clear()
        this.stop()
        reject(new UserError('Não foi possível iniciar a leitura de metadados. Recarregue a página.'))
      }
      worker.postMessage({ file, partial })
    })
  }
  stop() {
    this.worker?.terminate()
    this.worker = undefined
  }
}
