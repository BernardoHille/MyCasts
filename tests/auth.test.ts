import { it, expect, vi, afterEach } from 'vitest'
import { randomBytes } from 'node:crypto'
import { validateRequest, body, identityAllowed, origin } from '@/server/auth'
import { seal, unseal } from '@/server/google'
afterEach(() => vi.unstubAllEnvs())
it('exige autorização do banco e respeita restrição de titular', () => {
  expect(identityAllowed('owner', true, 'owner')).toBe(true)
  expect(identityAllowed('other', true, 'owner')).toBe(false)
  expect(identityAllowed('owner', false, 'owner')).toBe(false)
  expect(identityAllowed('', true, '')).toBe(false)
})
it('bloqueia origens estranhas, formulários forjados e HTTP remoto', async () => {
  vi.stubEnv('APP_ORIGIN', 'https://example.org')
  const req = (o: string, s: string) =>
    new Request('https://example.org/api/auth', {
      method: 'POST',
      headers: { Origin: o, 'X-MyCasts': s },
    })
  expect(() => validateRequest(req('https://example.org', '1'))).not.toThrow()
  expect(() => validateRequest(req('https://example.org', ''))).toThrow()
  expect(() => validateRequest(req('https://example.net', '1'))).toThrow()
  expect(() =>
    validateRequest(
      new Request('https://example.org/api/session', { headers: { 'Sec-Fetch-Site': 'cross-site' } }),
    ),
  ).toThrow()
  await expect(
    body(
      new Request('https://example.org/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '12345',
      }),
      3,
    ),
  ).rejects.toThrow()
  vi.stubEnv('APP_ORIGIN', 'http://example.org')
  expect(() => origin()).toThrow()
})
it('vincula autorização ao titular, ao tipo de cookie e ao prazo', () => {
  vi.stubEnv('DRIVE_COOKIE_SECRET', randomBytes(32).toString('base64url'))
  const clear = { owner: 'a', expires: Date.now() + 50000, refresh: 'confidencial' }
  const cookie = seal(clear, 'drive')
  expect(cookie.includes('confidencial')).toBe(false)
  expect(unseal(cookie, 'drive', 'a')).toEqual(clear)
  expect(unseal(cookie, 'drive', 'b')).toBeUndefined()
  expect(unseal(cookie, 'oauth', 'a')).toBeUndefined()
  expect(unseal(seal({ ...clear, expires: Date.now() - 10 }, 'drive'), 'drive', 'a')).toBeUndefined()
})
