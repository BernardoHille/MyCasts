import { it, describe, expect } from 'vitest'
import { dayOffset, activeYears, recordInterval, statistics, streaks } from '@/core/stats'
import { emptyLibrary, type Listening, uuid } from '@/core/model'
import { demoLibrary } from '@/data/demo'
import { validEntity } from '@/core/schema'

const stamp = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()
const start = stamp(2026, 4, 6)
function listening(now = start, from = 0, episodeId = 'ep'): Listening {
  const id = uuid()
  return {
    id,
    session: id,
    episodeId,
    from,
    started: now,
    ended: now,
    elapsed: 0,
    position: from,
    consumed: 0,
  }
}
describe('estatísticas da escuta', () => {
  it('separa o tempo real do áudio consumido e da economia mesmo com mudança de velocidade', () => {
    const lib = emptyLibrary()
    const s = listening()
    recordInterval(s, start + 10000, 10000, 20000)
    recordInterval(s, start + 20000, 10000, 5000)
    recordInterval(s, start + 30000, 0, 45000)
    lib.sessions[s.id] = s
    const stats = statistics(lib, start + 30000)
    expect(stats.elapsed).toBe(20000)
    expect(stats.consumed).toBe(25000)
    expect(stats.saved).toBe(10000)
    expect(stats.average).toBe(20000)
    expect(stats.weekdays[0]).toBe(20000)
    expect(stats.hours[12]).toBe(20000)
  })
  it('divide sessões entre anos e reconhece o primeiro dia da semana local', () => {
    const end = stamp(2027, 1, 1, 0)
    const lib = emptyLibrary()
    const s = listening(end - 6000, 0, uuid())
    recordInterval(s, end + 4000, 10000, 10000)
    s.ended = end + 4000
    lib.sessions[s.id] = s
    expect(validEntity('sessions', s, s.id, false)).toBe(true)
    const stats = statistics(lib, end + 4000)
    expect(stats.todayTime).toBe(4000)
    expect(stats.weekTime).toBe(10000)
    expect(stats.monthTime).toBe(4000)
    expect(stats.yearTime).toBe(4000)
    expect(stats.streak.longest).toBe(2)
    expect(statistics(lib, end + 4000, 2026).elapsed).toBe(6000)
    expect(statistics(lib, end + 4000, 2027).elapsed).toBe(4000)
    expect(activeYears(lib.sessions)).toEqual([2027, 2026])
  })
  it('conta sequências incluindo ano bissexto e dá o dia em curso para manter a marca', () => {
    const now = stamp(2024, 3, 2)
    const days = [-1, -2, -3, -5].map((x) => dayOffset(now, x))
    expect(days[1]).toBe('2024-02-29')
    expect(streaks(days, now)).toEqual({ current: 3, longest: 3 })
    expect(streaks(days, stamp(2024, 3, 3))).toEqual({ current: 0, longest: 3 })
    expect(streaks([], now)).toEqual({ current: 0, longest: 0 })
  })
  it('distingue retomadas de novos inícios, calcula tempo restante, média e conclusão estimada', () => {
    const lib = demoLibrary()
    const ep = Object.values(lib.episodes)[0]
    lib.sessions = {}
    lib.episodes = { [ep.id]: { ...ep, duration: 120000 } }
    lib.progress[ep.id] = { ...lib.progress[ep.id], completed: false, position: 60000 }
    for (const from of [0, 10000, 40000]) {
      const s = listening(start, from, ep.id)
      recordInterval(s, start + 10000, 10000, 10000)
      lib.sessions[s.id] = s
    }
    const first = statistics(lib, start + 20000)
    expect(first.topShows[0].elapsed).toBe(30000)
    expect(first.mostReplayed).toHaveLength(0)
    expect(first.remaining).toBe(60000)
    expect(first.estimate).toBe(2)
    const s = listening(start, 0, ep.id)
    recordInterval(s, start + 10000, 10000, 10000)
    lib.sessions[s.id] = s
    lib.progress[ep.id].completed = true
    const after = statistics(lib, start + 20000)
    expect(after.mostReplayed[0].starts).toBe(2)
    expect(after.completedShows).toBe(1)
    expect(after.completed).toBe(1)
    expect(after.remaining).toBe(0)
  })
  it('não mostra previsão com base apenas em escutas antigas', () => {
    const lib = demoLibrary()
    const now = Date.now() + 60 * 86400000
    expect(statistics(lib, now).estimate).toBeUndefined()
  })
})
