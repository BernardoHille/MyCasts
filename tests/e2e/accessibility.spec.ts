import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
const paths = [
  'home',
  'library',
  'podcast/10000000-0000-4000-8000-000000000001',
  'episode/10000000-0000-4000-8000-000000000107',
  'playlist/10000000-0000-4000-8000-000000000500',
  'search',
  'import',
  'downloads',
  'storage',
  'settings',
  'stats',
  'year',
  'preserve',
  'player',
]
for (const scheme of ['light', 'dark'] as const)
  test('acessibilidade das principais telas · ' + scheme, async ({ page }) => {
    test.setTimeout(150000)
    const light = scheme === 'light'
    await page.setViewportSize(light ? { width: 1440, height: 900 } : { width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto('/')
    await page.locator('.homePage').waitFor()
    const issues: string[] = []
    for (const path of paths) {
      const part = path.split('/')[0]
      if (part === 'player') {
        await page.getByLabel('Abrir reprodutor', { exact: true }).click()
        await page.locator('.expanded').waitFor()
      } else {
        await page.evaluate((h) => {
          location.hash = h
        }, path)
        await page.locator('.' + part + 'Page').waitFor()
      }
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      })
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      for (const v of results.violations) {
        for (const n of v.nodes.slice(0, 6))
          issues.push(
            part +
              ' / ' +
              v.id +
              ' / ' +
              v.nodes.length +
              ' / ' +
              n.target.join(' ') +
              ' / ' +
              n.failureSummary?.replaceAll('\n', ' ').slice(0, 155),
          )
      }
    }
    expect(issues).toEqual([])
  })
