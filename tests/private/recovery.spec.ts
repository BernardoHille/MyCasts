import { test, expect, type Page } from '@playwright/test'
import { LocalLibrary, episode } from './simulator'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function openPlayer(p: Page) {
  await p.goto('/')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await btn(p, 'Abrir reprodutor').click()
  await expect(p.locator('.listeningInfo')).toContainText(episode.title)
}
const position = async (p: Page) => Number(await p.locator('.expanded .seek input').inputValue())
test('interrompe um download de 83 blocos no bloco 42, reabre sem internet e conclui sem repetir transferências válidas', async ({
  page,
  context,
}) => {
  const library = new LocalLibrary()
  await library.start()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  try {
    await library.wire(context)
    library.cutAt = 42
    await openPlayer(page)
    await btn(page, 'Baixar para ouvir offline').click()
    await page.getByText('Este dispositivo é pessoal e confiável').click()
    await btn(page, 'Baixar').click()
    await btn(page, 'Minimizar reprodutor').click()
    await page.evaluate(() => {
      location.hash = 'downloads'
    })
    await expect(page.locator('.transferInfo')).toContainText('Aguardando conexão', { timeout: 25000 })
    expect(library.successfulRanges).toHaveLength(41)
    await page.reload()
    await expect(page.locator('.transferInfo')).toContainText('Aguardando conexão')
    await expect(page.locator('.downloadOverview')).toHaveCount(0)
    library.blocked = false
    await context.setOffline(false)
    await expect(page.locator('.downloadOverview')).toContainText('1 episódio', { timeout: 40000 })
    expect(library.successfulRanges).toHaveLength(83)
    expect(new Set(library.successfulRanges).size).toBe(83)
    await context.setOffline(true)
    await page.reload()
    await btn(page, 'Abrir reprodutor').click()
    await btn(page, 'Reproduzir').click()
    await expect.poll(() => position(page)).toBeGreaterThan(200)
    await btn(page, 'Pausar').click()
    expect(library.successfulRanges).toHaveLength(83)
    expect(errors).toEqual([])
    console.log(
      'Blocos confirmados antes da falha, depois da retomada e total único',
      41,
      42,
      new Set(library.successfulRanges).size,
    )
  } finally {
    await page.close()
    await library.db.close()
  }
})

test('trata revogação, arquivo indisponível, substituição da versão e retomada sem perder a biblioteca', async ({
  context,
  page,
}) => {
  const library = new LocalLibrary()
  await library.start()
  try {
    await library.wire(context)
    await openPlayer(page)
    const message = page.locator('.expanded .playError')
    library.mediaStatus = 401
    await btn(page, 'Reproduzir').click()
    await expect(message).toContainText('Autorização expirada')
    library.mediaStatus = 404
    await message.click()
    await expect(message).toContainText('não está mais disponível')
    library.mediaStatus = 0
    library.changedVersion = true
    await message.click()
    await expect(message).toContainText('original mudou')
    expect(library.requests).toBe(0)
    library.changedVersion = false
    await message.click()
    await expect.poll(() => position(page)).toBeGreaterThan(200)
    await btn(page, 'Pausar').click()
    await expect(message).toHaveCount(0)
    await expect.poll(() => library.position()).toBeGreaterThan(200)
    expect(library.errors).toEqual([])
  } finally {
    await page.close()
    await library.db.close()
  }
})

test('impede o download quando o aparelho não tem espaço livre para a seleção', async ({
  context,
  page,
}) => {
  const library = new LocalLibrary()
  await library.start()
  try {
    await library.wire(context)
    await page.addInitScript(() =>
      Object.defineProperty(navigator.storage, 'estimate', {
        value: async () => ({ usage: 999999, quota: 1000000 }),
      }),
    )
    await openPlayer(page)
    await btn(page, 'Baixar para ouvir offline').click()
    await expect(page.getByText('O espaço estimado é insuficiente.', { exact: false })).toBeVisible()
    await expect(btn(page, 'Baixar')).toBeDisabled()
    expect(library.requests).toBe(0)
  } finally {
    await page.close()
    await library.db.close()
  }
})
