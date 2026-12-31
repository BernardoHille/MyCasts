import './licenses.mjs'
import { build } from 'esbuild'
import { readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import env from '@next/env'
const dev = process.argv.includes('--dev')
env.loadEnvConfig(process.cwd(), dev)
await build({
  entryPoints: ['src/worker/index.ts'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  outfile:
    '.generated/' +
    (process.env.NEXT_PUBLIC_DEMO === 'true' ? 'demo' : 'private') +
    (dev ? '-dev' : '-build') +
    '.js',
  minify: true,
  legalComments: 'inline',
  define: {
    __DEV__: JSON.stringify(dev),
    'process.env.NEXT_PUBLIC_RSS_DIRECT': JSON.stringify(
      String(process.env.VERCEL === '1' || process.env.NEXT_PUBLIC_RSS_DIRECT === 'true'),
    ),
    __ART__: JSON.stringify(
      process.env.NEXT_PUBLIC_DEMO === 'true'
        ? readdirSync('public/demo')
            .filter((name) => name.endsWith('.webp'))
            .map((name) => '/demo/' + name)
        : [],
    ),
    __VERSION__: JSON.stringify(randomUUID()),
    'process.env.NEXT_PUBLIC_DEMO': JSON.stringify(process.env.NEXT_PUBLIC_DEMO ?? 'false'),
  },
})
await build({
  entryPoints: ['src/worker/tags.ts'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  outfile: '.generated/tags.js',
  minify: true,
  legalComments: 'inline',
})
