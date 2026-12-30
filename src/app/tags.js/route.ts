import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
export const dynamic = 'force-static'
export async function GET() {
  const source = await readFile(join(process.cwd(), '.generated', 'tags.js'), 'utf8')
  return new Response(source, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'",
    },
  })
}
