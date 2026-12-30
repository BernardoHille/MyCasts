import type { Library, Listening, IntervalLog, Podcast, Episode } from './model'
import { dayKey } from './format'
const hour = 3600000,
  day = 24 * hour
const localHour = (v: number) => {
  const offset = new Date(v).getTimezoneOffset() * 60000
  return Math.floor((v - offset) / hour) * hour + offset
}
// Only intervals confirmed by the media clock enter these buckets, never the gaps between events.
export function recordInterval(session: Listening, end: number, elapsed: number, consumed: number) {
  if (!Number.isFinite(elapsed + consumed) || elapsed <= 0 || consumed <= 0) return
  session.elapsed += elapsed
  session.consumed += consumed
  const bins = (session.bins ??= [])
  let start = end - elapsed
  for (let n = 0; n < 1000 && start < end; n++) {
    const at = localHour(start)
    const stop = Math.min(end, at + hour)
    const ms = stop - start
    if (ms <= 0) break
    const content = consumed * (ms / elapsed)
    if (bins.at(-1)?.at !== at && bins.length < 1000)
      bins.push({ at, elapsed: 0, consumed: 0, saved: 0 })
    const bin = bins.at(-1)!
    bin.elapsed += ms
    bin.consumed += content
    bin.saved += Math.max(0, content - ms)
    start = stop
  }
}
const ordinal = (key: string) => Date.parse(key + 'T00:00:00Z') / day
export function dayOffset(now: number, offset: number) {
  const d = new Date(now)
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return dayKey(d.getTime())
}
export function streaks(keys: string[], now: number) {
  const dates = [...new Set(keys)].sort()
  let longest = 0,
    current = 0,
    previous = -Infinity
  for (const key of dates) {
    const n = ordinal(key)
    current = n === previous + 1 ? current + 1 : 1
    previous = n
    longest = Math.max(current, longest)
  }
  if (previous < ordinal(dayKey(now)) - 1) current = 0
  return { current, longest }
}
export function intervals(s: Listening): IntervalLog[] {
  return s.bins?.length
    ? s.bins
    : [
        {
          at: s.started,
          elapsed: s.elapsed,
          consumed: s.consumed,
          saved: Math.max(0, s.consumed - s.elapsed),
        },
      ]
}
export function activeYears(sessions: Library['sessions']) {
  const years = new Set<number>()
  for (const session of Object.values(sessions))
    for (const b of intervals(session)) if (b.elapsed > 0) years.add(new Date(b.at).getFullYear())
  return [...years].sort((a, b) => b - a)
}
const byTime = (a: { elapsed: number }, b: { elapsed: number }) => b.elapsed - a.elapsed
type ShowResult = { show: Podcast; elapsed: number; episodes: Set<string> }
type EpisodeResult = { episode: Episode; elapsed: number; plays: number; starts: number }
export function statistics(lib: Library, now = Date.now(), year?: number) {
  const days = new Map<string, number>()
  const hours: number[] = Array(24).fill(0),
    weekdays: number[] = Array(7).fill(0),
    months: number[] = Array(12).fill(0)
  const today = dayKey(now)
  const monday = dayOffset(now, -((new Date(now).getDay() + 6) % 7))
  const recent = dayOffset(now, -29)
  const podcasts = new Map<string, ShowResult>(),
    tracks = new Map<string, EpisodeResult>()
  const completed = new Set<string>()
  let elapsed = 0,
    consumed = 0,
    saved = 0,
    sessions = 0,
    todayTime = 0,
    weekTime = 0,
    monthTime = 0,
    yearTime = 0,
    recentConsumed = 0
  for (const s of Object.values(lib.sessions)) {
    let played = 0
    for (const part of intervals(s)) {
      if (part.elapsed <= 0 || part.at > now) continue
      const d = new Date(part.at)
      if (year !== undefined && d.getFullYear() !== year) continue
      const key = dayKey(part.at)
      days.set(key, (days.get(key) || 0) + part.elapsed)
      elapsed += part.elapsed
      consumed += part.consumed
      saved += part.saved
      played += part.elapsed
      if (key === today) todayTime += part.elapsed
      if (key >= monday) weekTime += part.elapsed
      if (key.slice(0, 7) === today.slice(0, 7)) monthTime += part.elapsed
      if (key.slice(0, 4) === today.slice(0, 4)) yearTime += part.elapsed
      if (key >= recent) recentConsumed += part.consumed
      hours[d.getHours()] += part.elapsed
      weekdays[(d.getDay() + 6) % 7] += part.elapsed
      months[d.getMonth()] += part.elapsed
    }
    if (!played) continue
    sessions++
    const episode = lib.episodes[s.episodeId]
    if (!episode) continue
    if (s.completed && (year === undefined || new Date(s.ended).getFullYear() === year))
      completed.add(episode.id)
    const show = lib.podcasts[episode.podcastId]
    if (show) {
      const item = podcasts.get(show.id) ?? { show, elapsed: 0, episodes: new Set<string>() }
      item.elapsed += played
      item.episodes.add(episode.id)
      podcasts.set(show.id, item)
    }
    const track = tracks.get(episode.id) ?? { episode, elapsed: 0, plays: 0, starts: 0 }
    track.elapsed += played
    track.plays++
    if ((s.from ?? Math.max(0, s.position - s.consumed)) < 1000) track.starts++
    tracks.set(episode.id, track)
  }
  let remaining = 0,
    total = 0,
    unknown = 0
  const incomplete = new Set<string>(),
    all = new Set<string>()
  for (const ep of Object.values(lib.episodes)) {
    const p = lib.progress[ep.id]
    all.add(ep.podcastId)
    total += ep.duration
    if (!p?.completed) {
      if (!ep.duration) unknown++
      remaining += Math.max(0, ep.duration - (p?.position || 0))
    } else if (year === undefined || new Date(p.at).getFullYear() === year) completed.add(ep.id)
    // The all-time count reflects current state, including deliberate resets.
    if (year === undefined && !p?.completed) completed.delete(ep.id)
    if (!completed.has(ep.id)) incomplete.add(ep.podcastId)
  }
  const ranking = [...tracks.values()].sort(byTime)
  const playedDays = [...days.keys()].sort()
  const paceDays = playedDays.length
    ? Math.min(30, Math.max(1, ordinal(today) - ordinal(playedDays[0]) + 1))
    : 0
  const estimate =
    remaining === 0 ? 0 : recentConsumed ? Math.ceil((remaining * paceDays) / recentConsumed) : undefined
  return {
    elapsed,
    consumed,
    saved,
    sessions,
    average: sessions ? elapsed / sessions : 0,
    days,
    hours,
    weekdays,
    months,
    todayTime,
    weekTime,
    monthTime,
    yearTime,
    completed: completed.size,
    completedShows: all.size - incomplete.size,
    streak: streaks(playedDays, now),
    remaining,
    unknown,
    total,
    estimate,
    paceDays,
    topShows: [...podcasts.values()].sort(byTime),
    topEpisodes: ranking,
    mostReplayed: ranking
      .filter((t) => t.starts > 1)
      .sort((a, b) => b.starts - a.starts || byTime(a, b)),
    peakDay: [...days.entries()].sort((a, b) => b[1] - a[1])[0],
  }
}
export type Statistics = ReturnType<typeof statistics>
