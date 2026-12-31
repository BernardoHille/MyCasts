import { expect, test, type Page } from '@playwright/test'
import { LocalLibrary } from './simulator'

const play = async (page: Page) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByRole('button', { name: 'Reproduzir', exact: true }).click()
  const progress = page.locator('footer input[aria-label="Posição de reprodução"]')
  await expect.poll(async () => Number(await progress.inputValue())).toBeGreaterThan(500)
  return progress
}

test('sair da conta pausa outra aba, sincroniza e encerra o acesso à mídia já aberta', async ({
  context,
  page,
}) => {
  const lib = new LocalLibrary()
  const errors: string[] = []
  const other = await context.newPage()
  for (const tab of [page, other]) tab.on('pageerror', (e) => errors.push(e.name))
  await lib.start()
  await lib.wire(context)
  let signedOut = false
  let src = ''
  await context.route('**/api/session', (route) =>
    signedOut ? route.fulfill({ status: 204 }) : route.fallback(),
  )
  await context.route('**/api/auth', (route) => {
    if (route.request().postDataJSON().action !== 'logout') return route.fulfill({ status: 400 })
    signedOut = true
    return route.fulfill({ json: { ok: true } })
  })
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/media/')) src = r.url()
  })
  try {
    const progress = await play(page)
    await other.goto('/#settings')
    await other.getByRole('button', { name: 'Sair', exact: true }).click()
    const current = Number(await progress.inputValue())
    expect(src.length).toBeGreaterThan(0)
    await other.getByRole('dialog').getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(other.locator('main.login')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('main.login')).toBeVisible()
    await expect(page.locator('footer.playerBar')).toHaveCount(0)
    expect(signedOut).toBeTruthy()
    expect(await lib.position()).toBeGreaterThanOrEqual(current - 200)
    const after = await page.evaluate(
      async (url) => ({
        status: (await fetch(url, { headers: { Range: 'bytes=0-0' } })).status,
        metadata: navigator.mediaSession.metadata?.title || null,
      }),
      src,
    )
    expect(after).toEqual({ status: 403, metadata: null })
    expect(errors).toEqual([])
    expect(lib.errors).toEqual([])
  } finally {
    await other.close()
    await page.close()
    await lib.db.close()
  }
})

test('sessão vencida em navegador não confiável também fecha a biblioteca sem recarregar', async ({
  context,
  page,
}) => {
  const lib = new LocalLibrary()
  await lib.start()
  await lib.wire(context)
  try {
    await play(page)
    await context.route('**/api/sync', (r) => r.fulfill({ status: 401, json: {} }))
    await page.getByRole('button', { name: 'Pausar', exact: true }).click()
    await expect(page.locator('main.login')).toBeVisible({ timeout: 9000 })
    await expect(page.locator('.playerBar')).toHaveCount(0)
    expect(await page.evaluate(() => navigator.mediaSession.metadata)).toBeNull()
  } finally {
    await page.close()
    await lib.db.close()
  }
})
