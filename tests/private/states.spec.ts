import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { LocalLibrary, fakeOwner } from './simulator'
import { readFileSync } from 'node:fs'

for (const [width, height] of [
  [390, 844],
  [1440, 900],
])
  for (const scheme of ['light', 'dark'] as const)
    test('estados da biblioteca privada · ' + width + ' · ' + scheme, async ({ page, context }) => {
      const library = new LocalLibrary()
      await library.start(false)
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      const issues: string[] = []
      page.on('pageerror', (e) => issues.push(e.name))
      const capture = async (name: string, scan = true) => {
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())))
        })
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect(overflow, name).toBeLessThanOrEqual(1)
        if (process.env.CAPTURE_MATRIX === 'true') {
          await page.screenshot({
            path: 'artifacts/screens/' + scheme + '/' + width + 'x' + height + '/' + name + '.png',
            animations: 'disabled',
          })
        }
        if (!scan) return
        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        for (const v of result.violations) {
          for (const n of v.nodes.slice(0, 4))
            issues.push(
              [
                name,
                v.id,
                n.target.join(' '),
                n.failureSummary?.replaceAll('\n', ' ').slice(0, 160),
              ].join(' / '),
            )
        }
      }
      const route = async (name: string) => {
        await page.evaluate((h) => {
          location.hash = h
        }, name)
        await page.locator('.' + name + 'Page').waitFor()
      }
      let release!: () => void
      const session = new Promise<void>((r) => {
        release = r
      })
      await page.route(
        '**/api/session',
        async (r) => {
          await session
          await r.fulfill({ status: 204 })
        },
        { times: 1 },
      )
      try {
        await page.goto('/', { waitUntil: 'domcontentloaded' })
        await page.locator('main.splash').waitFor()
        await capture('loading', false)
        release()
        await page.locator('main.login').waitFor()
        await capture('login')
        await page.getByRole('button', { name: 'Mostrar senha' }).click()
        await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text')
        await page.getByRole('button', { name: 'Ocultar senha' }).click()
        await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'password')
        await page.waitForFunction(() => !!navigator.serviceWorker.controller)
        await context.setOffline(true)
        await page.reload()
        await expect(page.getByText('Conecte-se à internet para entrar neste aparelho.')).toBeVisible()
        await capture('login-offline')
        await context.setOffline(false)
        await library.wire(context)
        await context.route('**/api/session', (r) =>
          r.fulfill({
            json: {
              id: fakeOwner,
              name: 'Conta de exemplo',
              email: 'teste@example.org',
              drive: false,
              driveReady: false,
            },
          }),
        )
        await page.route('**/api/rss/preview', (r) =>
          r.fulfill({
            json: {
              name: 'Cartas de Ontem',
              description: 'Histórias de brasileiros junto ao mar.',
              author: 'Rádio de exemplo',
              category: 'Cultura',
              ignored: 0,
              url: 'https://rss.example.org/cartas.xml',
              coverUrl: 'https://rss.example.org/capa.jpg',
              entries: ['Salvador', 'Florianópolis', 'Ilhéus', 'Santos'].map((city, i) => ({
                guid: 'carta-' + i,
                title: 'Carta de ' + city,
                enclosure: 'https://rss.example.org/' + i + '.mp3',
                number: String(i + 1),
                duration: 1800000,
                description: 'Uma mensagem de casa.',
                published: '2015-05-01',
                mime: 'audio/mpeg',
                length: 10800000,
              })),
            },
          }),
        )
        await page.route('**/api/rss/art', (r) =>
          r.fulfill({ contentType: 'image/webp', body: readFileSync('public/demo/cartas-400.webp') }),
        )
        await page.reload()
        await page.getByText('Sua coleção começa aqui').waitFor()
        await expect.poll(() => library.batches).toBeGreaterThan(0)
        await capture('empty')
        await route('import')
        await capture('import-private')
        await route('drive')
        await expect(page.getByText('Configuração do Google pendente')).toBeVisible()
        await expect(page.getByRole('button', { name: 'Conectar ao Google' })).toBeDisabled()
        await capture('drive-setup')
        await route('downloads')
        await capture('downloads-empty')
        await route('rss')
        await page.getByLabel('Endereço público do feed').fill('https://rss.example.org/cartas.xml')
        await page.getByRole('button', { name: 'Ver prévia' }).click()
        await page.getByRole('checkbox', { name: /Carta de Salvador/ }).check()
        await expect(page.locator('.feedPick')).toHaveCount(4)
        await capture('rss-review')
        expect(issues).toEqual([])
        expect(library.errors).toEqual([])
      } finally {
        release()
        await page.close()
        await library.db.close()
      }
    })
