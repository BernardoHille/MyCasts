import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('armazenamento sem cota ou persistência mantém o limite e desativa a opção ausente', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'storage')
    Reflect.deleteProperty(Navigator.prototype, 'mediaSession')
    Reflect.deleteProperty(window, 'BroadcastChannel')
  })
  await page.goto('/#storage')
  await page.locator('.storagePage').waitFor()
  await expect(page.getByText('Cota não informada', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Solicitar armazenamento persistente/ })).toBeDisabled()
  await expect(page.getByText('Recurso indisponível neste navegador.', { exact: true })).toBeVisible()
  const budget = page.getByLabel('Limite do cache temporário', { exact: true })
  await budget.selectOption('250')
  await expect(budget).toHaveValue('250')
  await page.reload()
  await expect(budget).toHaveValue('250')
  expect(errors).toEqual([])
})
test('sem service worker a biblioteca abre, avisa da limitação e não inventa cópias offline', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
  })
  await page.goto('/#downloads')
  await expect(page.locator('.status')).toContainText('Abra em HTTPS ou localhost')
  await expect(page.locator('.downloadsPage')).toBeVisible()
  await expect(page.locator('main .episodeRow')).toHaveCount(0)
  await page.getByRole('button', { name: 'Início', exact: true }).first().click()
  await expect(page.locator('.homePage')).toBeVisible()
  await expect(page.locator('main .tile').first()).toBeVisible()
  expect(errors).toEqual([])
})
test('tela de alta densidade mantém o episódio e os controles disponíveis ao girar', async ({
  browser,
  baseURL,
  browserName,
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 780 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: browserName === 'firefox' ? undefined : true,
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  })
  try {
    await page.goto('/')
    await page.locator('.homePage').waitFor()
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(3)
    await page.getByRole('button', { name: 'Abrir reprodutor', exact: true }).tap()
    const slider = page.locator('.expanded input[aria-label="Posição de reprodução"]')
    for (const [width, height] of [
      [360, 780],
      [780, 360],
      [412, 915],
    ]) {
      await page.setViewportSize({ width, height })
      await expect(slider).toHaveValue('2557000')
      const play = page.locator('.expanded .mainPlay')
      await expect(play).toBeInViewport({ ratio: 0.98 })
      await expect(page.locator('.expanded .listeningInfo')).toContainText('O trem da Serra do Mar')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
        true,
      )
    }
    await page.getByRole('button', { name: 'Minimizar reprodutor' }).tap()
    await expect(page.locator('.expanded')).toHaveCount(0)
  } finally {
    await page.close()
  }
})
test('uma recusa do decodificador preserva a posição e permite salvar o arquivo original', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = async function () {
      throw new DOMException('Formato não reconhecido', 'NotSupportedError')
    }
  })
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const position = page.locator('footer input[aria-label="Posição de reprodução"]')
  await expect(position).toHaveValue('2557000')
  await page.locator('footer').getByRole('button', { name: 'Reproduzir', exact: true }).click()
  await expect(page.locator('footer .playError')).toContainText('Confira o formato')
  await expect(position).toHaveValue('2557000')
  await page.locator('main .tile').first().getByLabel('Mais opções de O trem da Serra do Mar').click()
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Salvar MP3 no dispositivo', exact: true }).click()
  const original = await file
  expect(original.suggestedFilename()).toContain('O trem da Serra do Mar.mp3')
  const actual = await readFile(await original.path())
  const sample = await readFile('fixtures/audio/serra.mp3')
  expect(actual.length).toBe(27432000)
  for (let i = 0; i < actual.length; i += sample.length)
    expect(actual.subarray(i, i + sample.length).equals(sample.subarray(0, actual.length - i))).toBe(
      true,
    )
  expect(errors).toEqual([])
})
