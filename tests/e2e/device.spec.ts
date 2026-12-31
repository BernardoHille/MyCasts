import { test, expect } from '@playwright/test'
test('controles de rede, armazenamento e aparência preservam os downloads', async ({
  page,
  context,
}) => {
  await page.goto('/#downloads')
  const main = page.locator('main')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(main.locator('.episodeRow')).toHaveCount(3, { timeout: 20000 })
  await button('Armazenamento e dados').click()
  await expect(page.getByText(/3 episódios verificados/)).toBeVisible()
  await page.getByLabel('Limite do cache temporário', { exact: true }).selectOption('250')
  await page.getByRole('button', { name: /Limpar cache temporário/ }).click()
  await button('Limpar cache').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/3 episódios verificados/)).toBeVisible()
  await button('Voltar').click()
  await expect(main.locator('.episodeRow')).toHaveCount(3)
  await page.getByRole('button', { name: /Conta e configurações/ }).click()
  await page.getByLabel('Tema', { exact: true }).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByLabel('Avançar', { exact: true }).selectOption('45')
  await expect(button('Avançar 45 segundos')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Tema', { exact: true })).toHaveValue('dark')
  await context.setOffline(true)
  await page.goto('/#downloads')
  await expect(main.locator('.episodeRow')).toHaveCount(3)
  await button('Ouvidos').click()
  await expect(main.locator('.episodeRow')).toHaveCount(1)
  await button('Remover episódios já ouvidos').click()
  await button('Remover').click()
  await button('Todos').click()
  await expect(main.locator('.episodeRow')).toHaveCount(2)
})

test('a primeira instalação exibe as quatro capas das playlists e dispensa aviso de atualização', async ({
  page,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await expect(page.getByRole('button', { name: 'Atualizar agora' })).toHaveCount(0)
  const cover = page.locator('.sidebar .listImage .collage').first()
  await expect(cover).toBeVisible()
  await expect(cover.locator('img')).toHaveCount(4)
  await expect
    .poll(() =>
      cover.evaluate((root) => {
        const area = root.getBoundingClientRect()
        return Array.from(root.querySelectorAll('img')).filter((node) => {
          const rect = node.getBoundingClientRect()
          return (
            node.naturalWidth > 0 &&
            rect.width > 0 &&
            rect.height > 0 &&
            rect.left >= area.left - 1 &&
            rect.right <= area.right + 1 &&
            rect.top >= area.top - 1 &&
            rect.bottom <= area.bottom + 1
          )
        }).length
      }),
    )
    .toBe(4)
})
