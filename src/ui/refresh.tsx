import { useEffect, useRef, useState } from 'react'
import { ArrowDown, RefreshCw } from 'lucide-react'
import { data, notify, syncNow } from '@/data/store'

// Only the library is refreshed. Scanning a remote Drive folder requires an explicit action.
export function PullRefresh() {
  const strip = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'idle' | 'pull' | 'release' | 'busy'>('idle')
  useEffect(() => {
    const bar = strip.current
    const view = bar?.parentElement
    if (!view || !bar || !('ontouchstart' in window || navigator.maxTouchPoints > 0)) return
    const controller = new AbortController()
    const options = { signal: controller.signal, passive: true }
    let start: { x: number; y: number } | undefined,
      busy = false,
      distance = 0
    const reset = () => {
      start = undefined
      distance = 0
      if (!busy) {
        bar.style.height = '0px'
        setPhase('idle')
      }
    }
    view.addEventListener(
      'touchstart',
      (e) => {
        reset()
        if (
          busy ||
          view.scrollTop > 0 ||
          e.touches.length !== 1 ||
          view.clientWidth > 1024 ||
          !data().online
        )
          return
        if (
          e.target instanceof Element &&
          e.target.closest('button, input, textarea, select, a, [draggable="true"], [role="slider"]')
        )
          return
        const first = e.touches[0]
        start = { x: first.clientX, y: first.clientY }
      },
      options,
    )
    view.addEventListener(
      'touchmove',
      (e) => {
        if (!start) return
        if (e.touches.length !== 1 || view.scrollTop > 0) return reset()
        const dx = Math.abs(e.touches[0].clientX - start.x),
          dy = e.touches[0].clientY - start.y
        if (dy < 0 || (dx > 10 && dx > dy * 0.65)) return reset()
        distance = Math.max(0, dy - 8)
        if (!distance) {
          bar.style.height = '0px'
          setPhase('idle')
          return
        }
        bar.style.height = Math.min(56, distance * 0.5) + 'px'
        setPhase(distance >= 88 ? 'release' : 'pull')
      },
      options,
    )
    view.addEventListener('touchcancel', reset, options)
    view.addEventListener(
      'touchend',
      async () => {
        if (!start || distance < 88 || !data().online) return reset()
        start = undefined
        busy = true
        bar.style.height = '44px'
        setPhase('busy')
        try {
          await syncNow()
          if (controller.signal.aborted || !data().account) return
          notify(
            data().sync === 'idle' && data().online
              ? 'Biblioteca sincronizada.'
              : 'Não foi possível sincronizar agora.',
          )
        } finally {
          busy = false
          if (!controller.signal.aborted) reset()
        }
      },
      options,
    )
    return () => controller.abort()
  }, [])
  return (
    <div ref={strip} className={'pullRefresh ' + phase} aria-live="polite">
      {phase === 'busy' ? (
        <>
          <RefreshCw className="spin" size={15} />
          Sincronizando…
        </>
      ) : (
        phase !== 'idle' && (
          <>
            <ArrowDown size={16} />
            {phase === 'pull' ? 'Puxe para sincronizar' : 'Solte para sincronizar'}
          </>
        )
      )}
    </div>
  )
}
