import { test, expect } from '@playwright/test'

test('a versão privada exige login e protege o Drive, RSS, dados pessoais e a amostra de teste', async ({
  page,
  request,
  baseURL,
}) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 70))
  })
  page.on('pageerror', (e) => errors.push(e.name))
  const url = baseURL!
  const headers = { 'X-MyCasts': '1', Origin: url }
  expect((await request.get('/api/session')).status()).toBe(204)
  expect((await request.get('/api/sample?size=144')).status()).toBe(404)
  for (const path of [
    'sync',
    'rss/preview',
    'rss/audio',
    'drive/authorize',
    'drive/token',
    'drive/disconnect',
  ]) {
    const r = await request.post('/api/' + path, { data: {}, headers })
    expect(r.status(), path).toBe(401)
    expect(r.headers()['cache-control']).toContain('no-store')
  }
  expect((await request.post('/api/sync', { data: {} })).status()).toBe(403)
  expect(
    (
      await request.post('/api/auth', {
        headers: { ...headers, Origin: 'https://example.org' },
        data: { action: 'google' },
      })
    ).status(),
  ).toBe(403)
  expect((await request.post('/api/auth', { data: { action: 'password' }, headers })).status()).toBe(400)
  await page.goto('/#library')
  await expect(page.getByRole('heading', { name: 'Sua biblioteca' })).toBeVisible()
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'password')
  await expect(page.locator('main.scroller')).toHaveCount(0)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.filter((i: { purpose: string }) => i.purpose === 'maskable')).toHaveLength(2)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.enable')
  const state = await cdp.send('Page.getInstallabilityErrors')
  console.log(
    'Instalação Chromium',
    state.installabilityErrors.map((e) => e.errorId),
  )
  expect(state.installabilityErrors).toEqual([])
  expect(errors).toEqual([])
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText('Conecte-se à internet para entrar neste aparelho.')).toBeVisible()
  await expect(page.locator('footer.playerBar')).toHaveCount(0)
})
