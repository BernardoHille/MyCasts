import { expect, test } from '@playwright/test'
import { LocalLibrary, episode } from './simulator'

test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
test('puxar no topo sincroniza a biblioteca sem recarregar ou interromper o áudio', async ({
  page,
  context,
}) => {
  const lib = new LocalLibrary()
  await lib.start()
  await lib.wire(context)
  const cdp = await context.newCDPSession(page)
  const drag = async (dx: number, dy: number) => {
    const x = 145,
      y = 39
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 6; i++)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }],
      })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  try {
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await page.locator('footer').getByRole('button', { name: 'Reproduzir', exact: true }).tap()
    await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe('playing')
    await drag(100, 38)
    await expect(page.locator('.pullRefresh')).toHaveClass(/idle/)
    await drag(0, 55)
    await expect(page.locator('.pullRefresh')).toHaveClass(/idle/)
    const loaded = await page.evaluate(() => performance.timeOrigin)
    const baseline = lib.batches
    const title = 'A trilha atualizada'
    const newest = (await lib.exchange([], 0)).rows.find((e) => e.kind === 'episodes')!
    await lib.exchange([{ ...newest, changed: Date.now(), data: { ...episode, title } }], 0)
    await drag(0, 161)
    await expect(page.getByText('Biblioteca sincronizada.')).toBeVisible()
    await expect.poll(() => lib.batches).toBeGreaterThan(baseline)
    await expect(page.locator('footer .nowName')).toContainText(title)
    expect(await page.evaluate(() => navigator.mediaSession.playbackState)).toBe('playing')
    expect(await page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe(title)
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(loaded)
    await expect(page.locator('.pullRefresh')).toHaveClass(/idle/)
    expect(lib.errors).toEqual([])
  } finally {
    await page.close()
    await lib.db.close()
  }
})
