import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test('importação local em lote com edição, detecção de duplicata, áudio e pesquisa sem rede', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#import')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const main = page.locator('main')
  const bytes = await readFile('fixtures/audio/serra.mp3')
  const source = { name: 'Conversas 042A - Na montanha.mp3', mimeType: 'audio/mpeg', buffer: bytes }
  await expect(page.getByRole('heading', { level: 1, name: 'Importar' })).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await page
    .getByLabel('Escolher arquivos', { exact: true })
    .setInputFiles([source, { ...source, name: 'segunda cópia.mp3' }])
  await expect(main.getByText('Revisar episódios')).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Importar segunda cópia.mp3')).toBeDisabled()
  await expect(main.getByText('Na montanha', { exact: true })).toBeVisible()
  await button('Editar ' + source.name).click()
  await expect(page.getByLabel('Número do episódio')).toHaveValue('042A')
  await expect(page.getByLabel('Podcast existente ou novo')).toHaveValue('Conversas')
  await page.getByLabel('Título do episódio').fill('Histórias na serra')
  await page.getByLabel('Publicação original').fill('2012-02-18')
  await button('Aplicar').click()
  await button('Importar seleção').first().click()
  await button('Confirmar importação').click()
  await expect(main.getByText('Importação concluída')).toBeVisible()
  await button('Importar mais').click()
  await page.getByLabel('Escolher arquivos', { exact: true }).setInputFiles(source)
  await expect(page.getByLabel('Importar ' + source.name)).toBeDisabled()
  await expect(button('Importar seleção').first()).toBeDisabled()
  await button('Descartar').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar', exact: true }).click()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Importar' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Pesquisar na biblioteca').fill('historias na serra')
  await expect(main.getByText('Histórias na serra', { exact: true })).toHaveCount(1)
  await main.getByText('Histórias na serra', { exact: true }).click()
  await expect(main.getByText(/18 de fevereiro de 2012/)).toBeVisible()
  await main.getByRole('button', { name: 'Reproduzir', exact: true }).click()
  await expect(page.locator('footer .nowName')).toContainText('Histórias na serra')
  await expect
    .poll(async () => Number(await page.locator('footer .seek input').inputValue()))
    .toBeGreaterThan(300)
  expect(errors).toEqual([])
})
