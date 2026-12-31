import { serveMedia } from './media'
import { clearGrant } from '@/media/cloud'
import { DEMO } from '@/core/model'
declare const __VERSION__: string
declare const __DEV__: boolean
declare const __ART__: string[]
const sw = self as unknown as ServiceWorkerGlobalScope
const SHELL = 'mycasts-shell-' + __VERSION__
const ART = 'mycasts-art-v1'
const paths = [
  '/manifest.webmanifest',
  '/tags.js',
  '/licencas.txt',
  '/brand/mark.svg',
  '/brand/icon-192.png',
  '/brand/icon-512.png',
  '/brand/icon-180.png',
  '/brand/icon-32.png',
  '/brand/maskable-192.png',
  '/brand/maskable-512.png',
]
async function install() {
  if (__DEV__) return
  const cache = await caches.open(SHELL)
  // The shell is always public and contains no account data. Never cache APIs or OAuth responses.
  const res = await fetch('/', { credentials: 'omit', cache: 'no-cache' })
  if (!res.ok) throw Error('Falha ao preparar o aplicativo')
  const html = await res.clone().text()
  const assets = new Set(paths)
  for (const [, path] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g))
    assets.add(path.replaceAll('&amp;', '&'))
  await cache.put('/', res)
  if (DEMO) {
    const art = await caches.open(ART)
    for (let i = 0; i < __ART__.length; i += 6)
      await Promise.all(
        __ART__.slice(i, i + 6).map(async (asset) => {
          if (!(await art.match(asset))) await art.add(asset).catch(() => {})
        }),
      )
  }
  await Promise.all(
    [...assets].map(async (path) => {
      const result = await fetch(path, { credentials: 'omit', cache: 'no-cache' })
      if (!result.ok) throw Error('Falha ao preparar o aplicativo')
      if (path.includes('.css')) {
        const css = await result.clone().text()
        const fonts = new Set(
          Array.from(
            css.matchAll(/url\(["']?([^'")]*?inter-latin-[^'")]*?\.woff2)["']?\)/g),
            (m) => new URL(m[1], result.url).href,
          ),
        )
        await Promise.all([...fonts].map((f) => cache.add(f)))
      }
      await cache.put(path, result)
    }),
  )
}
sw.addEventListener('install', (e) => e.waitUntil(install()))
sw.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('mycasts-shell-') && name !== SHELL) await caches.delete(name)
      await sw.clients.claim()
    })(),
  ),
)
sw.addEventListener('message', (e) => {
  if (e.data?.type === 'activate') e.waitUntil(sw.skipWaiting())
  if (e.data?.type === 'logout') clearGrant()
  if (e.data?.type === 'version') e.ports[0]?.postMessage(__VERSION__)
})
async function asset(req: Request, cacheName: string) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok)
    try {
      await cache.put(req, res.clone())
    } catch {}
  return res
}
sw.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (url.origin !== sw.location.origin || !['GET', 'HEAD'].includes(req.method)) return
  if (url.pathname.startsWith('/media/')) {
    e.respondWith(
      serveMedia(req, (id, status) => {
        if (e.clientId)
          void sw.clients
            .get(e.clientId)
            .then((c) => c?.postMessage({ type: 'audio-error', id, status }))
      }),
    )
    return
  }
  if (__DEV__ || req.method !== 'GET') return
  if (req.mode === 'navigate' && url.pathname === '/') {
    e.respondWith(caches.open(SHELL).then(async (cache) => (await cache.match('/')) ?? fetch(req)))
  } else if (url.pathname.startsWith('/_next/static/') || paths.includes(url.pathname)) {
    e.respondWith(asset(req, SHELL))
  } else if (DEMO && url.pathname.startsWith('/demo/')) {
    e.respondWith(asset(req, ART).catch(() => new Response(null, { status: 204 })))
  }
})
