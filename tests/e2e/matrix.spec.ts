import { test, expect, type Page } from '@playwright/test'

const additional = [
  [320, 568],
  [360, 640],
  [384, 854],
  [393, 873],
  [600, 338],
  [640, 360],
  [683, 384],
  [759, 800],
  [760, 800],
  [761, 800],
  [960, 540],
  [1080, 1920],
  [1194, 834],
  [1536, 864],
  [3840, 2160],
]
export const viewports =
  process.env.CHECK_EXTRA_VIEWPORTS === 'true'
    ? additional
    : [
        [360, 800],
        [390, 844],
        [412, 915],
        [430, 932],
        [768, 1024],
        [1024, 768],
        [1280, 720],
        [1366, 768],
        [1440, 900],
        [1920, 1080],
        [2560, 1440],
        [844, 390],
        [915, 412],
        [667, 375],
        [600, 960],
      ]
const screens = [
  'home',
  'explore',
  'library',
  'podcasts',
  'episodes',
  'podcast/10000000-0000-4000-8000-000000000001',
  'episode/10000000-0000-4000-8000-000000000107',
  'playlist/10000000-0000-4000-8000-000000000500',
  'search',
  'time',
  'downloads',
  'storage',
  'import',
  'preserve',
  'history',
  'settings',
  'stats',
  'year',
  'player',
]
async function ready(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    await Promise.all(
      Array.from(document.images)
        .filter((i) => {
          const r = i.getBoundingClientRect()
          return r.width > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0 && r.right > 0
        })
        .map((i) => i.decode().catch(() => {})),
    )
  })
}
async function layout(page: Page, expanded: boolean) {
  return page.evaluate((expanded) => {
    const problems: string[] = []
    const report = (name: string, el: Element) => {
      const r = el.getBoundingClientRect()
      problems.push(
        name +
          ' ' +
          el.tagName +
          '.' +
          el.className +
          ' ' +
          (el.getAttribute('aria-label') || el.textContent || '').slice(0, 48) +
          ' ' +
          [r.left, r.top, r.width, r.height].map(Math.round).join(','),
      )
    }
    const region = expanded ? '.expanded' : '.content, .sidebar, footer.playerBar, nav.bottom'
    for (const el of document.querySelectorAll<HTMLElement>(
      expanded
        ? '.expanded,.fullPlayer,.listen'
        : 'html,body,.shell, main.scroller, .content, .heading, .playerBar,.bottom',
    )) {
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
        report('largura ' + el.scrollWidth, el)
    }
    const inFrame = (r: DOMRect) =>
      r.width > 0 &&
      r.height > 0 &&
      r.top < innerHeight &&
      r.bottom > 0 &&
      r.left < innerWidth &&
      r.right > 0
    for (const area of document.querySelectorAll(region)) {
      for (const item of area.querySelectorAll('img')) {
        const r = item.getBoundingClientRect()
        if (inFrame(r) && item.complete && item.naturalWidth === 0) report('capa', item)
      }
      for (const target of area.querySelectorAll<HTMLElement>('button,select,input,a[href]')) {
        const rect = target.getBoundingClientRect()
        if (
          !inFrame(rect) ||
          target.closest(
            '.shelf,.years,.filterChips,.chips,.sideScroll,.tableWrap,[aria-hidden="true"]',
          ) ||
          getComputedStyle(target).visibility === 'hidden'
        )
          continue
        if (
          (rect.right > innerWidth + 2 || rect.left < -2) &&
          !target.closest('.table,.filters,.scrollX')
        )
          report('fora da tela', target)
        if (
          !target.matches('button,select') ||
          target.matches(':disabled') ||
          target.closest('.sr-only')
        )
          continue
        const x = rect.left + rect.width / 2,
          y = rect.top + rect.height / 2
        const scroll = target
          .closest('.scroller,.sheet,.listenDetails,.queueList')
          ?.getBoundingClientRect()
        if (y < 0 || y >= innerHeight || (scroll && (y >= scroll.bottom || y < scroll.top))) continue
        const hit = document.elementFromPoint(x, y)
        if (
          hit &&
          !target.contains(hit) &&
          !hit.contains(target) &&
          hit.closest('button,input,select,a[href]') &&
          !target.closest('.tileArt')
        )
          report('coberto por ' + hit.tagName + '.' + hit.className, target)
      }
    }
    return problems
  }, expanded)
}
for (const [width, height] of viewports)
  for (const scheme of ['light', 'dark'] as const) {
    test(
      width + '×' + height + ' ' + scheme + ' · navegação, capas e controles',
      async ({ browser, baseURL, browserName }) => {
        test.setTimeout(110000)
        const page = await browser.newPage({
          baseURL,
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          viewport: { width, height },
          colorScheme: scheme,
          hasTouch: width <= 950,
          isMobile: browserName === 'firefox' ? undefined : width < 760 || height <= 420,
          reducedMotion: 'reduce',
        })
        const errors: string[] = []
        page.on('pageerror', (e) => errors.push(e.name + ' ' + e.message.slice(0, 120)))
        page.on('console', (m) => {
          if (m.type() === 'error' || /hydration failed/i.test(m.text()))
            errors.push(m.text().slice(0, 170))
        })
        await page.goto('/')
        await page.locator('.homePage').waitFor()
        await page.waitForFunction(() => !!navigator.serviceWorker.controller)
        for (const route of screens) {
          const name = route.split('/')[0]
          if (route === 'player') {
            await page.getByLabel('Abrir reprodutor', { exact: true }).first().click()
            await page.locator('.expanded').waitFor()
          } else {
            await page.evaluate((hash) => {
              location.hash = hash
            }, route)
            await page.locator('.' + name + 'Page').waitFor()
          }
          await ready(page)
          const problems = await layout(page, route === 'player')
          errors.push(...problems.map((x) => name + ' ' + x))
          if (
            browserName === 'chromium' &&
            process.env.CAPTURE_MATRIX === 'true' &&
            ([1440, 390].includes(width) || ['home', 'player'].includes(name))
          ) {
            await page.screenshot({
              path: 'artifacts/screens/' + scheme + '/' + width + 'x' + height + '/' + name + '.png',
              animations: 'disabled',
            })
          }
        }
        await page.getByRole('button', { name: 'Minimizar reprodutor' }).click()
        await expect(page.locator('.expanded')).toHaveCount(0)
        await page.close()
        expect([...new Set(errors)]).toEqual([])
      },
    )
  }
