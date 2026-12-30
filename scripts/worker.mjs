import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
await build({
  entryPoints: ['src/worker/index.ts'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  outfile: 'public/sw.js',
  minify: true,
  legalComments: 'inline',
  define: {
    __VERSION__: JSON.stringify(randomUUID()),
    'process.env.NEXT_PUBLIC_DEMO': JSON.stringify(process.env.NEXT_PUBLIC_DEMO ?? 'false'),
  },
})
