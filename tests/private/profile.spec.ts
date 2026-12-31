import { test, expect, type Page } from '@playwright/test'
import { LocalLibrary } from './simulator'

const trust = (p: Page) => p.getByRole('switch', { name: 'Confiar neste dispositivo' })
const cache = (p: Page) => p.getByLabel('Limite do cache temporário', { exact: true })

test('duas abas compartilham preferências confirmadas e respeitam a retirada da confiança', async ({
  page,
  context,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const second = await context.newPage()
  const errors: string[] = []
  for (const p of [page, second]) p.on('pageerror', (e) => errors.push(e.name))
  try {
    await library.wire(context)
    await Promise.all([page.goto('/#storage'), second.goto('/#storage')])
    for (const p of [page, second]) {
      await expect(trust(p)).toHaveAttribute('aria-checked', 'false')
      await p.waitForFunction(() => !!navigator.serviceWorker.controller)
    }
    await trust(page).click()
    await expect(trust(second)).toHaveAttribute('aria-checked', 'true')
    await cache(second).selectOption('250')
    await expect(cache(page)).toHaveValue('250')
    await trust(page).click()
    await expect(trust(second)).toHaveAttribute('aria-checked', 'false')
    const prefetch = second.getByRole('switch', { name: 'Pré-carregar próximo episódio' })
    await prefetch.click()
    await expect(prefetch).toHaveAttribute('aria-checked', 'true')
    await second.reload()
    await expect(trust(second)).toHaveAttribute('aria-checked', 'false')
    await expect(cache(second)).toHaveValue('250')
    await expect(prefetch).toHaveAttribute('aria-checked', 'true')
    await context.setOffline(true)
    await second.reload()
    await expect(second.locator('main.login').getByRole('alert')).toContainText('Conecte-se à internet')
    await expect(second.locator('.playerBar')).toHaveCount(0)
    expect(errors).toEqual([])
    expect(library.errors).toEqual([])
  } finally {
    await second.close()
    await page.close()
    await library.db.close()
  }
})
