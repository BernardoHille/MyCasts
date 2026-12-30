import { test, expect, type Page } from '@playwright/test'
import { build } from 'esbuild'
const harness = async (page: Page) => {
  await page.goto('/manifest.webmanifest')
  await page.goto('/')
  await page.getByRole('heading', { name: 'Início', exact: true }).waitFor()
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const bundle = await build({
    stdin: {
      contents: `
 import {mediaVersion} from './src/media/range'
 import {database,access} from './src/data/db'
 import {fileKey,defaultDevice} from './src/core/model'
 import {verifyFile,usage,evict} from './src/media/cache'
 import {completeDownload} from './src/media/downloads'
 window.prime=async()=>{
 const db=database('demo')
 const active=await access.active.get('active')
 if(!active)await access.active.put({id:'active',nonce:'test',trusted:true,lastVerified:Date.now(),account:{id:'demo',name:'Demo',email:''}})
 const file={key:'arquivo-a',name:'longo.mp3',provider:'demo',version:'1',size:43200000,mime:'audio/mpeg'}
 const key=fileKey(file)
 const id='longo'
 await db.media.put({id,key,file})
 const url='/media/'+id+'?v='+(active?.nonce??'test')+'&r='+mediaVersion(key)
 async function download(){const item={key,id,state:'running',done:0,total:file.size,created:Date.now()}
 await db.downloads.put(item)
 await completeDownload(db,item,url,new AbortController().signal,async()=>{})
 await db.downloads.update(key,{state:'ready'})
 await evict(db,0)
 return verifyFile(db,key,file.size)}
 window.sample={url,download,stats:()=>usage(db)}
 return url
 }
 `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    define: { 'process.env.NEXT_PUBLIC_DEMO': '"true"' },
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  return page.evaluate(() => window.prime())
}
declare global {
  interface Window {
    prime: () => Promise<string>
    sample: {
      url: string
      download: () => Promise<boolean>
      stats: () => Promise<{ cache: number; downloads: number }>
    }
  }
}
test('tráfego parcial, busca, arquivo de duas horas e reinício offline', async ({ page, context }) => {
  test.setTimeout(115000)
  let reads = 0
  context.on('request', (r) => {
    if (r.url().includes('/api/sample?size=43200000')) reads++
  })
  const url = await harness(page)
  const denied = await page.evaluate(async (src) => {
    const old = new URL(src, location.origin)
    old.searchParams.set('r', 'velha')
    const res = await fetch(old)
    old.searchParams.set('v', 'outra-sessao')
    return [res.status, (await fetch(old)).status]
  }, url)
  expect(denied).toEqual([409, 403])
  async function excerpt(start: number, end: number) {
    return page.evaluate(
      async ({ url, start, end }) => {
        const response = await fetch(url, { headers: { Range: 'bytes=' + start + '-' + end } })
        return [
          response.status,
          response.headers.get('Content-Range'),
          (await response.arrayBuffer()).byteLength,
        ]
      },
      { url, start, end },
    )
  }
  expect(await excerpt(0, 3599999)).toEqual([206, 'bytes 0-3599999/43200000', 3600000])
  const first = reads
  expect(first).toBeGreaterThan(0)
  expect(await excerpt(1080000, 1099999)).toEqual([206, 'bytes 1080000-1099999/43200000', 20000])
  expect(reads).toBe(first)
  expect((await page.evaluate(() => window.sample.stats())).cache).toBeLessThan(4300000)
  expect(await page.evaluate(() => window.sample.download())).toBe(true)
  expect((await page.evaluate(() => window.sample.stats())).downloads).toBeGreaterThanOrEqual(43200000)
  await context.setOffline(true)
  await page.reload()
  expect(await excerpt(42000000, 42005499)).toEqual([206, 'bytes 42000000-42005499/43200000', 5500])
  const result = await page.evaluate(async (src) => {
    const audio = new Audio(src)
    const start = performance.now()
    await audio.play()
    const startup = performance.now() - start
    audio.currentTime = 2557
    await new Promise((resolve) => (audio.onseeked = resolve))
    const position = audio.currentTime,
      duration = audio.duration
    audio.pause()
    return { position, duration, startup, seek: performance.now() - start - startup }
  }, url)
  console.log({ reads, first, ...result })
  expect(result.duration).toBeCloseTo(7200, 0)
  expect(result.position).toBeCloseTo(2557, 0)
})
