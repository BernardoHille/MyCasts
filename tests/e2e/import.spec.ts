import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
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
test('MP3 VBR com tags ID3 · importa sem transcodificar, busca, avança e volta offline', async ({
  page,
  context,
}, info) => {
  const output = info.outputPath('Original 013 - Nome antigo.mp3')
  const proc = spawnSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-stream_loop',
    '10',
    '-i',
    'fixtures/audio/serra.mp3',
    '-map_metadata',
    '-1',
    '-c:a',
    'libmp3lame',
    '-q:a',
    '4',
    '-metadata',
    'title=No alto da montanha',
    '-metadata',
    'album=Trilhas sonoras',
    '-metadata',
    'artist=Acervo de campo',
    '-metadata',
    'date=2015-01-20',
    '-y',
    output,
  ])
  test.skip(
    (proc.error as NodeJS.ErrnoException)?.code === 'ENOENT',
    'O teste VBR exige FFmpeg com libmp3lame instalado.',
  )
  expect(proc.status, proc.stderr?.toString()).toBe(0)
  const bytes = await readFile(output)
  expect(bytes.subarray(0, 2048).includes(Buffer.from('Xing'))).toBe(true)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/#import')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByLabel('Escolher arquivos', { exact: true }).setInputFiles(output)
  await expect(page.locator('main').getByText('No alto da montanha', { exact: true })).toBeVisible()
  await button('Importar seleção').first().click()
  await button('Confirmar importação').click()
  await expect(page.locator('main').getByText('Importação concluída')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await page.locator('.importPage').waitFor()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Pesquisar na biblioteca').fill('acervo de campo')
  await page.locator('main').getByText('No alto da montanha', { exact: true }).click()
  await page.locator('main').getByRole('button', { name: 'Reproduzir', exact: true }).click()
  const slider = page.locator('footer .seek input')
  const position = async () => Number(await slider.inputValue())
  await expect.poll(position).toBeGreaterThan(200)
  const duration = Number(await slider.getAttribute('max'))
  expect(duration).toBeGreaterThan(263000)
  expect(duration).toBeLessThan(266000)
  for (const n of [180000, 60000]) {
    await slider.evaluate((e, to) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, String(to))
      e.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
    await expect
      .poll(async () => {
        const p = await position()
        return p > n + 200 && p < n + 5000
      })
      .toBe(true)
  }
  await page.locator('footer').getByRole('button', { name: 'Pausar', exact: true }).click()
  await page.locator('main').getByLabel('Mais opções de No alto da montanha').click()
  const saving = page.waitForEvent('download', { timeout: 7000 })
  await button('Salvar MP3 no dispositivo').first().click()
  const download = await saving
  expect((await readFile(await download.path())).equals(bytes)).toBe(true)
  console.log('VBR · bytes e duração em milissegundos', bytes.length, duration)
})
