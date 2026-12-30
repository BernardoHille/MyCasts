import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEMO } from '@/core/model'

export const dynamic = 'force-static'

export async function GET() {
  const stage = process.env.NODE_ENV === 'development' ? 'dev' : 'build'
  const file = (DEMO ? 'demo' : 'private') + '-' + stage + '.js'
  const source = await readFile(join(process.cwd(), '.generated', file), 'utf8')
  return new Response(source, {
    headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Service-Worker-Allowed': '/' },
  })
}
