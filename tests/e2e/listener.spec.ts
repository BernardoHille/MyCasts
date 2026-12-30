import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const start = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Início', exact: true })).toBeVisible()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
}
const title = 'O trem da Serra do Mar'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const progress = (p: Page) => p.locator('footer input[aria-label="Posição de reprodução"]')
test('player único continua tocando ao buscar e guarda um retrocesso após recarregar', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await start(page)
  await expect(progress(page)).toHaveValue('2557000')
  const mark = Date.now()
  await button(page, 'Reproduzir').click()
  await expect.poll(async () => Number(await progress(page).inputValue())).toBeGreaterThan(2557100)
  console.log('Partida em ms até atualização do controle', Date.now() - mark)
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Pesquisar na biblioteca' })
  await search.fill('FICCAO')
  await expect(page.getByText('Por que lemos ficção?', { exact: true }).first()).toBeVisible()
  await button(page, 'Podcasts').first().click()
  await page.locator('main .podcastTile .tileArt').first().click()
  await expect(page.locator('footer .playError')).toHaveCount(0)
  await expect(button(page, 'Pausar')).toBeVisible()
  await button(page, 'Voltar 15 segundos').click()
  await button(page, 'Pausar').click()
  const saved = Number(await progress(page).inputValue())
  expect(saved).toBeGreaterThan(2541000)
  expect(saved).toBeLessThan(2557000)
  await page.reload()
  await expect.poll(async () => Number(await progress(page).inputValue())).toBeCloseTo(saved, -3)
  await button(page, 'Abrir reprodutor').click()
  await button(page, 'Adicionar marcador').click()
  await page.getByLabel('Título', { exact: true }).fill('Minha parada')
  await button(page, 'Salvar').click()
  await button(page, 'Minimizar reprodutor').click()
  await button(page, 'Biblioteca').click()
  await button(page, 'Marcadores').click()
  await expect(page.getByText('Minha parada')).toBeVisible()
  expect(errors).toEqual([])
})
test('salva cópia interna, exporta os bytes originais e retoma sem rede', async ({ page, context }) => {
  test.setTimeout(110000)
  let requests = 0
  context.on('request', (r) => {
    if (r.url().includes('/api/sample?size=27432000')) requests++
  })
  await start(page)
  const row = page.locator('main .tile').first()
  await row.getByLabel('Mais opções de ' + title).click()
  await button(page, 'Baixar para ouvir offline').click()
  await button(page, 'Baixar').click()
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const r = indexedDB.open('mycasts-demo')
            r.onsuccess = () => resolve(r.result)
            r.onerror = () => reject(r.error)
          })
          const ok = await new Promise<boolean>((resolve) => {
            const r = db.transaction('downloads').objectStore('downloads').getAll()
            r.onsuccess = () =>
              resolve(r.result.some((d) => d.total === 27432000 && d.state === 'ready'))
          })
          db.close()
          return ok
        }),
      { timeout: 60000 },
    )
    .toBe(true)
  const reads = requests
  await row.getByLabel('Mais opções de ' + title).click()
  const exported = page.waitForEvent('download')
  await button(page, 'Salvar MP3 no dispositivo').click()
  const original = await exported
  expect(original.suggestedFilename()).toContain(title + '.mp3')
  const file = await readFile(await original.path()),
    fixture = await readFile('fixtures/audio/serra.mp3')
  expect(file.length).toBe(27432000)
  for (let i = 0; i < file.length; i += fixture.length)
    expect(file.subarray(i, i + fixture.length).equals(fixture.subarray(0, file.length - i))).toBe(true)
  expect(requests).toBe(reads)
  await context.setOffline(true)
  await page.reload()
  await button(page, 'Reproduzir').click()
  await expect.poll(async () => Number(await progress(page).inputValue())).toBeGreaterThan(2557150)
  await button(page, 'Avançar 30 segundos').click()
  await button(page, 'Pausar').click()
  const saved = Number(await progress(page).inputValue())
  expect(saved).toBeGreaterThan(2586900)
  await page.reload()
  await expect.poll(async () => Number(await progress(page).inputValue())).toBeCloseTo(saved, -3)
  await expect(page.locator('.status')).toContainText('Sem internet')
  expect(requests).toBe(reads)
  await context.setOffline(false)
  await expect(page.getByText('Sem internet')).toHaveCount(0)
  console.log('Download, exportação e retomada offline', { reads, bytes: file.length, saved })
})
