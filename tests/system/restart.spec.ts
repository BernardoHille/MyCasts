import { chromium, test, expect, type BrowserContext, type Page } from '@playwright/test'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { resolve, join, dirname, basename } from 'node:path'
import { LocalLibrary, episode, fakeOwner } from '../private/simulator'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page) => page.locator('.expanded input[aria-label="Posição de reprodução"]')
async function position(page: Page) {
  return Number(await slider(page).inputValue())
}
async function seek(page: Page, at: number) {
  await slider(page).evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      element,
      String(value),
    )
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, at)
  await expect(slider(page)).toHaveValue(String(at))
}
async function localPosition(page: Page) {
  return page.evaluate(
    async ({ dbName, key }) => {
      const db = await new Promise<IDBDatabase>((ok, fail) => {
        const req = indexedDB.open(dbName)
        req.onsuccess = () => ok(req.result)
        req.onerror = () => fail(req.error)
      })
      try {
        return await new Promise<{ position: number; pending: number }>((ok, fail) => {
          const req = db.transaction('rows').objectStore('rows').get(key)
          req.onsuccess = () => ok({ position: req.result?.data.position, pending: req.result?.pending })
          req.onerror = () => fail(req.error)
        })
      } finally {
        db.close()
      }
    },
    { dbName: 'mycasts-' + fakeOwner, key: 'progress:' + episode.id },
  )
}
async function openPlayer(page: Page) {
  await button(page, 'Abrir reprodutor').click()
  await expect(page.locator('.listeningInfo')).toContainText(episode.title)
}

test('fecha o navegador por completo, volta offline e respeita a revogação da confiança', async ({
  baseURL,
}, info) => {
  expect(baseURL).toBe('http://127.0.0.1:3480')
  const root = resolve('artifacts', 'test-profiles')
  await mkdir(root, { recursive: true })
  const parent = await realpath(root)
  expect(parent).toBe(join(await realpath(process.cwd()), 'artifacts', 'test-profiles'))
  const profile = await mkdtemp(join(parent, 'mc-'))
  const lib = new LocalLibrary()
  const errors: string[] = []
  let context: BrowserContext | undefined
  async function launch(offline: boolean) {
    if (context) await context.close()
    context = await chromium.launchPersistentContext(profile, {
      headless: true,
      channel: info.project.name,
      baseURL,
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      viewport: { width: 1366, height: 768 },
      offline,
    })
    context.setDefaultTimeout(16000)
    const page = context.pages()[0] ?? (await context.newPage())
    page.on('pageerror', (error) => errors.push(error.name))
    if (!offline) await lib.wire(context)
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    return { page, session: context }
  }
  try {
    await lib.start()
    const first = await launch(false)
    await openPlayer(first.page)
    await button(first.page, 'Baixar para ouvir offline').click()
    await first.page.getByText('Este dispositivo é pessoal e confiável').click()
    await button(first.page, 'Baixar').click()
    await expect(button(first.page, 'Disponível offline')).toBeVisible({ timeout: 60000 })
    await seek(first.page, 2557000)
    await expect.poll(() => lib.position()).toBe(2557000)
    await first.session.setOffline(true)
    await expect(first.page.locator('.status')).toContainText('Sem internet')
    await seek(first.page, 3492000)
    await expect.poll(() => localPosition(first.page)).toEqual({ position: 3492000, pending: 1 })
    expect(lib.successfulRanges).toHaveLength(83)
    const second = await launch(true)
    await expect(second.page.locator('.status')).toContainText('Sem internet')
    await openPlayer(second.page)
    await expect(slider(second.page)).toHaveValue('3492000')
    await expect(button(second.page, 'Disponível offline')).toBeVisible()
    await button(second.page, 'Reproduzir').click()
    await expect.poll(() => position(second.page), { timeout: 10000 }).toBeGreaterThan(3492400)
    await button(second.page, 'Pausar').click()
    await seek(second.page, 182000)
    await expect.poll(() => localPosition(second.page)).toEqual({ position: 182000, pending: 1 })
    expect(await lib.position()).toBe(2557000)
    await lib.wire(second.session)
    await second.session.setOffline(false)
    await expect.poll(() => lib.position(), { timeout: 10000 }).toBe(182000)
    await expect.poll(() => localPosition(second.page)).toEqual({ position: 182000, pending: 0 })
    expect(lib.successfulRanges).toHaveLength(83)
    await button(second.page, 'Minimizar reprodutor').click()
    await second.page.evaluate(() => {
      location.hash = 'storage'
    })
    const trust = second.page.getByRole('switch', { name: 'Confiar neste dispositivo' })
    await expect(trust).toHaveAttribute('aria-checked', 'true')
    await trust.click()
    await expect(trust).toHaveAttribute('aria-checked', 'false')
    await expect
      .poll(() =>
        second.page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((ok, fail) => {
            const req = indexedDB.open('mycasts-access')
            req.onsuccess = () => ok(req.result)
            req.onerror = () => fail(req.error)
          })
          try {
            return await new Promise<boolean>((ok, fail) => {
              const req = db.transaction('active').objectStore('active').get('active')
              req.onsuccess = () => ok(req.result?.trusted)
              req.onerror = () => fail(req.error)
            })
          } finally {
            db.close()
          }
        }),
      )
      .toBe(false)
    const third = await launch(true)
    await expect(third.page.locator('main.login')).toBeVisible()
    await expect(third.page.locator('main.login').getByRole('alert')).toContainText(
      'Conecte-se à internet',
    )
    await expect(third.page.getByText(episode.title, { exact: true })).toHaveCount(0)
    await expect(third.page.locator('.playerBar')).toHaveCount(0)
    expect(errors).toEqual([])
    expect(lib.errors).toEqual([])
    console.log(
      'Reabertura offline em 58min12s, retrocesso sincronizado em 3min02s, acesso sem confiança bloqueado',
    )
  } finally {
    await context?.close()
    await lib.db.close()
    const dir = await realpath(profile)
    if (dir !== profile || dirname(dir) !== parent || !/^mc-[a-zA-Z0-9]{6}$/.test(basename(dir)))
      throw new Error('Perfil fora da pasta de testes')
    await rm(dir, { recursive: true, maxRetries: 5, retryDelay: 400 })
  }
})
