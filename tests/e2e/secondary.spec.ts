import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

for (const [width, height] of [
  [1440, 900],
  [390, 844],
])
  for (const scheme of ['light', 'dark'] as const)
    test('detalhes, controles e revisão de arquivos · ' + width + ' · ' + scheme, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.name))
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto('/')
      await page.locator('main .tile').first().waitFor()
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      const snap = async (key: string) => {
        await page.evaluate(async () => {
          await document.fonts.ready
          await Promise.all(
            [...document.images]
              .filter((i) => i.loading !== 'lazy')
              .map((img) => img.decode().catch(() => {})),
          )
          await new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())))
        })
        const overflow = await page.evaluate(() =>
          Array.from(document.querySelectorAll('html,body,main.scroller,[role="dialog"]'))
            .filter((n) => n.scrollWidth - n.clientWidth > 2)
            .map((e) => e.className),
        )
        expect(overflow, key).toEqual([])
        if (process.env.CAPTURE_MATRIX === 'true')
          await page.screenshot({
            path: 'artifacts/screens/' + scheme + '/' + width + 'x' + height + '/' + key + '.png',
            animations: 'disabled',
          })
      }
      const nav = async (key: string) => {
        await page.evaluate((k) => {
          location.hash = k
        }, key)
        await page.locator('.' + key + 'Page').waitFor()
      }
      const dialog = page.getByRole('dialog')
      for (const route of ['star', 'bookmarks', 'archive', 'privacy', 'about']) {
        await nav(route)
        await snap(route)
      }
      await nav('home')
      await page
        .locator('main .tile')
        .first()
        .getByLabel('Mais opções de O trem da Serra do Mar')
        .click()
      await dialog.waitFor()
      await snap('menu')
      await dialog.getByRole('button', { name: 'Editar metadados' }).click()
      await expect(dialog).toContainText('Editar episódio')
      await expect(dialog.locator('.periodDate .hasDate')).toHaveText('03/04/2010')
      await expect(dialog.locator('.artField img')).toHaveAttribute('src', /128\.webp$/)
      await snap('metadata')
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await page.locator('footer').getByRole('button', { name: 'Abrir reprodutor' }).click()
      const player = page.locator('.expanded')
      for (const [key, name] of [
        ['timer', 'Temporizador'],
        ['speed', 'Velocidade de reprodução'],
        ['queue', 'Fila de reprodução'],
        ['new-bookmark', 'Adicionar marcador'],
        ['download', 'Baixar para ouvir offline'],
      ]) {
        await player.getByRole('button', { name }).click()
        await expect(page.locator('[role=dialog]')).toHaveCount(2)
        await snap(key)
        await page.keyboard.press('Escape')
        await expect(player).toBeVisible()
        await expect(page.locator('[role=dialog]')).toHaveCount(1)
      }
      await page.getByLabel('Minimizar reprodutor', { exact: true }).click()
      await nav('import')
      const sample = {
        name: 'Conversas 042A - Na montanha.mp3',
        mimeType: 'audio/mpeg',
        buffer: await readFile('fixtures/audio/serra.mp3'),
      }
      await page
        .getByLabel('Escolher arquivos', { exact: true })
        .setInputFiles([sample, { ...sample, name: 'Na montanha (cópia).mp3' }])
      await expect(page.getByText('Revisar episódios')).toBeVisible()
      await expect(page.getByLabel('Importar Na montanha (cópia).mp3')).toBeDisabled()
      await snap('review')
      expect(errors).toEqual([])
    })
