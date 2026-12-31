import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { format, resolveConfig } from 'prettier'
// Banco efêmero, somente em loopback. Não lê .env.local.
const port = 35468
const db = await PGlite.create()
const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port, maxConnections: 5 })
try {
  await db.exec(await readFile('tests/database/setup.sql', 'utf8'))
  for (const f of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort())
    await db.exec(await readFile('supabase/migrations/' + f, 'utf8'))
  await server.start()
  const { stdout } = await promisify(execFile)(
    'supabase',
    [
      'gen',
      'types',
      '--lang=typescript',
      '--schema=public',
      '--remote=postgresql://postgres@127.0.0.1:' + port + '/postgres?sslmode=disable',
    ],
    { timeout: 80000, windowsHide: true, shell: process.platform === 'win32' },
  )
  if (!stdout.includes('export type Database')) throw Error('Falha ao gerar tipos de banco.')
  await mkdir('src/server', { recursive: true })
  const filepath = 'src/server/database.types.ts'
  const formatted = await format(stdout, { ...(await resolveConfig(filepath)), filepath })
  await writeFile(filepath, formatted)
} finally {
  await server.stop()
  await db.close()
}
