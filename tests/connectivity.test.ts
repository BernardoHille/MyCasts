// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { watchConnectivity } from '@/data/connectivity'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('detecta a reconexão sem evento depois de abrir offline e não deixa consultas ativas', () => {
  vi.useFakeTimers()
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const change = vi.fn()
  const session = new AbortController()
  watchConnectivity(session.signal, change)
  vi.advanceTimersByTime(5000)
  expect(change).not.toHaveBeenCalled()
  online.mockReturnValue(true)
  vi.advanceTimersByTime(2600)
  window.dispatchEvent(new Event('online'))
  expect(change.mock.calls).toEqual([[true]])
  expect(vi.getTimerCount()).toBe(0)
  session.abort()
})

it('atualiza a conectividade ao voltar à janela e encerra a observação ao sair', () => {
  vi.useFakeTimers()
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  const change = vi.fn()
  const session = new AbortController()
  watchConnectivity(session.signal, change)
  expect(vi.getTimerCount()).toBe(0)
  online.mockReturnValue(false)
  window.dispatchEvent(new Event('offline'))
  online.mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  online.mockReturnValue(false)
  window.dispatchEvent(new Event('pageshow'))
  expect(change.mock.calls).toEqual([[false], [true], [false]])
  session.abort()
  online.mockReturnValue(true)
  window.dispatchEvent(new Event('focus'))
  window.dispatchEvent(new Event('online'))
  vi.advanceTimersByTime(31000)
  expect(change).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
})
