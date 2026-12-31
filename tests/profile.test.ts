import { afterEach, beforeEach, expect, it } from 'vitest'
import { defaultDevice, type Account } from '@/core/model'
import { access, LibraryDB } from '@/data/db'
import { activateProfile, readProfile, saveProfile } from '@/data/profile'

const account: Account = { id: 'profile-test', name: 'Acervo de teste', email: '' }
const first = new LibraryDB(account.id)
const second = new LibraryDB(account.id)
const signal = new AbortController().signal

beforeEach(async () => {
  await first.open()
  await second.open()
  await first.meta.put({ id: 'device', value: { ...defaultDevice, trusted: true, cacheMB: 5120 } })
})
afterEach(async () => {
  await first.meta.clear()
  await access.active.clear()
  first.close()
  second.close()
})

it('uma preferência antiga não reativa o acesso offline revogado', async () => {
  const initial = await activateProfile(first, account, false, signal)
  expect(initial.trusted).toBe(false)
  await saveProfile(first, { trusted: true }, signal)
  expect((await activateProfile(second, account, true, signal)).trusted).toBe(true)
  await saveProfile(first, { trusted: false }, signal)
  await saveProfile(second, { cacheMB: 250 }, signal)
  await expect(activateProfile(second, account, true, signal)).rejects.toThrow(/Conecte-se/)
  expect(await activateProfile(first, account, false, signal)).toMatchObject({
    cacheMB: 250,
    trusted: false,
  })
})

it('duas abas gravam alterações independentes sem trocar a sessão de mídia', async () => {
  await Promise.all([
    activateProfile(first, account, false, signal),
    activateProfile(second, account, false, signal),
  ])
  const nonce = (await access.active.get('active'))!.nonce
  await Promise.all([
    saveProfile(first, { volume: 0.25 }, signal),
    saveProfile(second, { cacheMB: 250 }, signal),
    saveProfile(first, { trusted: true }, signal),
  ])
  const again = await activateProfile(first, account, false, signal)
  expect(again).toMatchObject({ cacheMB: 250, volume: 0.25, trusted: true })
  expect((await access.active.get('active'))?.nonce).toBe(nonce)
  expect(await readProfile(second)).toEqual(again)
})

it('uma aba antiga não concede confiança à conta que assumiu o perfil', async () => {
  const other = { ...account, id: 'outra' }
  await access.active.put({
    id: 'active',
    account: other,
    nonce: 'outra',
    trusted: false,
    lastVerified: Date.now(),
  })
  await expect(saveProfile(first, { trusted: true }, signal)).rejects.toThrow(/Conecte-se/)
  await expect(activateProfile(first, other, false, signal)).rejects.toThrow(/Conecte-se/)
  expect((await access.active.get('active'))?.trusted).toBe(false)
})
