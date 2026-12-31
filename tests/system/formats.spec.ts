import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { formats } from '../../src/core/metadata'

// FFmpeg só prepara amostras de teste. O aplicativo recebe e devolve os bytes originais.
const codecs: Record<string, string> = {
  mp3: 'copy',
  m4a: 'aac',
  aac: 'aac',
  flac: 'flac',
  wav: 'pcm_s16le',
  ogg: 'libvorbis',
  oga: 'libvorbis',
  opus: 'libopus',
}
for (const ext of Object.keys(formats)) {
  test(
    'importa, exporta sem perdas e busca offline em ' + ext.toUpperCase(),
    async ({ page, context }, info) => {
      const title = 'Som da serra ' + ext.toUpperCase()
      const path = info.outputPath('Caminhos 018 - ' + title + '.' + ext)
      const proc = spawnSync('ffmpeg', [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        'fixtures/audio/serra.mp3',
        '-map_metadata',
        '-1',
        '-c:a',
        codecs[ext],
        '-y',
        path,
      ])
      test.skip(
        (proc.error as NodeJS.ErrnoException)?.code === 'ENOENT',
        'FFmpeg é necessário para preparar a amostra.',
      )
      expect(proc.status, proc.stderr?.toString()).toBe(0)
      const original = await readFile(path)
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const main = page.locator('main')
      await page.goto('/#import')
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      await page.getByLabel('Escolher arquivos', { exact: true }).setInputFiles(path)
      await expect(main.getByText(title, { exact: true })).toBeVisible()
      await button('Importar seleção').first().click()
      await button('Confirmar importação').click()
      await expect(main.getByText('Importação concluída')).toBeVisible()
      await context.setOffline(true)
      await page.reload()
      await page.locator('.importPage').waitFor()
      await page.keyboard.press('Control+k')
      await page.getByLabel('Pesquisar na biblioteca').fill(title)
      await main.getByText(title, { exact: true }).click()
      await main.getByLabel('Mais opções de ' + title).click()
      const file = page.waitForEvent('download', { timeout: 10000 })
      await button('Salvar ' + ext.toUpperCase() + ' no dispositivo')
        .first()
        .click()
      const result = await file
      expect(result.suggestedFilename().toLowerCase()).toMatch(new RegExp('\\.' + ext + '$'))
      expect((await readFile(await result.path())).equals(original)).toBe(true)
      await main.getByRole('button', { name: 'Reproduzir', exact: true }).click()
      const slider = page.locator('footer .seek input')
      const position = async () => Number(await slider.inputValue())
      await expect.poll(position, { timeout: 9000 }).toBeGreaterThan(350)
      const duration = Number(await slider.getAttribute('max'))
      expect(duration).toBeGreaterThan(23000)
      expect(duration).toBeLessThan(25500)
      if (ext === 'aac') expect(duration).toBeGreaterThanOrEqual(24000)
      for (const n of [12000, 3000, 22000]) {
        await slider.evaluate((e, to) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, String(to))
          e.dispatchEvent(new Event('input', { bubbles: true }))
        }, n)
        await expect
          .poll(async () => {
            const value = await position()
            return value > n + 250 && value < n + 3500
          })
          .toBe(true)
      }
      await page.locator('footer').getByRole('button', { name: 'Pausar', exact: true }).click()
      expect(errors).toEqual([])
      console.log(ext, '· bytes e duração em milissegundos', original.length, duration)
    },
  )
}
