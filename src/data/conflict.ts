import type { Change, Progress, Episode, Queue } from '@/core/model'
import { defaultQueue, singleton } from '@/core/model'
export const isExplicit = (p: Progress) => ['seek', 'restart', 'manual', 'play'].includes(p.action)
// Playback position is deliberately never used as an ordering key.
export function newer(incoming: Change, stored?: Change) {
  if (!stored) return true
  if (incoming.kind === 'progress' && incoming.data && stored.data) {
    const a = incoming.data as Progress,
      b = stored.data as Progress
    if (a.session === b.session) return a.sequence > b.sequence
    if (a.started < b.started && !isExplicit(a)) return false
  }
  return (
    incoming.changed > stored.changed ||
    (incoming.changed === stored.changed && incoming.revision > stored.revision)
  )
}
export function done(position: number, duration: number, threshold: number) {
  return duration > 0 && position > 0 && position >= (duration * threshold) / 100
}
// The configured listening threshold counts a play. It does not mean the last seconds were heard.
export function reachedEnd(previous?: Progress) {
  return (
    !!previous?.completed &&
    (previous.action === 'finish' ||
      previous.action === 'manual' ||
      previous.position >= previous.duration)
  )
}
export function startFrom(previous: Progress | undefined, rewind: number) {
  return !previous || reachedEnd(previous) ? 0 : Math.max(0, previous.position - rewind * 1000)
}
export function enqueue(queue: Queue, ids: string[], front = false): Queue {
  const incoming = new Set(ids.filter((id) => id !== queue.current))
  const rest = queue.items.filter((id) => !incoming.has(id))
  return {
    ...queue,
    items: front ? [...incoming, ...rest] : [...new Set([...queue.items, ...incoming])],
  }
}
export function selectEpisode(queue: Queue, id: string, tail?: string[]): Queue {
  if (id === queue.current && tail === undefined) return queue
  return {
    ...queue,
    id: singleton,
    current: id,
    items: [...new Set((tail ?? queue.items).filter((x) => x !== id))],
    past:
      queue.current && queue.current !== id ? [...queue.past, queue.current].slice(-100) : queue.past,
  }
}
export function previousQueue(queue: Queue) {
  const previous = queue.past.at(-1)
  return previous
    ? {
        ...queue,
        current: previous,
        past: queue.past.slice(0, -1),
        items: [...new Set([...(queue.current ? [queue.current] : []), ...queue.items])].filter(
          (id) => id !== previous,
        ),
      }
    : queue
}
export function sanitizeQueue(queue: Queue = defaultQueue, episodes: Record<string, Episode>) {
  const exists = (id: string) => !!episodes[id]
  return {
    ...queue,
    current: queue.current && exists(queue.current) ? queue.current : undefined,
    items: queue.items.filter(exists),
    past: queue.past.filter(exists),
  }
}
