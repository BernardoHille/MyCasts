// After an offline reload some browsers update navigator.onLine without an online event.
// Recheck that flag locally only while offline. No polling requests or speculative transfers.
export function watchConnectivity(signal: AbortSignal, changed: (online: boolean) => void) {
  if (signal.aborted) return
  let last = navigator.onLine
  let retry: number | undefined
  const stopTimer = () => {
    window.clearTimeout(retry)
    retry = undefined
  }
  const read = () => {
    stopTimer()
    if (signal.aborted) return
    const online = navigator.onLine
    if (last !== online) {
      last = online
      changed(online)
    }
    if (!online && !signal.aborted) retry = window.setTimeout(read, document.hidden ? 30000 : 2500)
  }
  for (const event of ['online', 'offline', 'focus', 'pageshow'])
    window.addEventListener(event, read, { signal })
  document.addEventListener('visibilitychange', read, { signal })
  signal.addEventListener('abort', stopTimer, { once: true })
  read()
}
