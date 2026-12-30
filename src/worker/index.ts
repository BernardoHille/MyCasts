declare const __VERSION__: string
const sw = self as unknown as ServiceWorkerGlobalScope
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()))
sw.addEventListener('message', (e) => {
  if (e.data?.type === 'version') e.ports[0]?.postMessage(__VERSION__)
})
