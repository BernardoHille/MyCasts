import { readTags } from '@/import/tags'
const worker = self as unknown as DedicatedWorkerGlobalScope
worker.onmessage = async ({ data }: { data: { file: Blob; partial: boolean } }) => {
  try {
    worker.postMessage(await readTags(data.file, data.partial))
  } catch {
    worker.postMessage({ warning: 'O arquivo não pôde ser lido. Confira se ainda está disponível.' })
  }
}
