import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readRange, rangeHeaders, badRange } from '@/media/range'
import { DEMO } from '@/core/model'
let sample: Promise<Buffer> | undefined
// Quadro MP3 de 24 ms a 48 kbps. A amostra CBR é repetida sem carregar o episódio inteiro.
export async function GET(request: Request) {
  if (!DEMO) return new Response(null, { status: 404 })
  const total = Number(new URL(request.url).searchParams.get('size'))
  if (!Number.isSafeInteger(total) || total <= 0 || total > 200_000_000 || total % 144 !== 0)
    return new Response(null, { status: 400 })
  const header = request.headers.get('Range')
  const range = readRange(header, total)
  if (!range) return badRange(total)
  sample ??= readFile(join(process.cwd(), 'fixtures', 'audio', 'serra.mp3'))
  const data = await sample
  let offset = range.start
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const at = offset % data.length,
        n = Math.min(data.length - at, range.end - offset + 1)
      controller.enqueue(data.subarray(at, at + n))
      offset += n
      if (offset > range.end) controller.close()
    },
  })
  return new Response(body, {
    status: header ? 206 : 200,
    headers: rangeHeaders(total, range, !!header, 'audio/mpeg'),
  })
}
