export const pad = (v: number) => String(v).padStart(2, '0')
export function time(ms: number) {
  const s = Math.floor(Math.max(0, Number.isFinite(ms) ? ms : 0) / 1000)
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}
export function duration(ms: number) {
  const m = Math.round(ms / 60000)
  return m >= 60
    ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '')
    : m
      ? m + ' min'
      : ms
        ? Math.max(1, Math.round(ms / 1000)) + ' s'
        : '—'
}
export const number = (n: number, digits = 1) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: digits })
export function size(n: number) {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  const power = Math.max(0, Math.min(4, Math.floor(Math.log(n) / Math.log(1024))))
  return number(n / 1024 ** power) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][power]
}
export const date = (v?: string | number, long = false) =>
  v && !isNaN(new Date(v).valueOf())
    ? new Date(typeof v === 'string' && v.length === 10 ? v + 'T12:00:00' : v)
        .toLocaleDateString('pt-BR', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric' })
        .replace(/\.\sde /, ' de ')
    : 'Sem data'
export const dayKey = (v: number) => {
  const d = new Date(v)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
export const count = (n: number, singular: string, plural = singular + 's') =>
  number(n, 0) + ' ' + (n === 1 ? singular : plural)
export const safeName = (s: string) =>
  s
    .replace(/[<>:"/\\|?*]/gu, '-')
    .trim()
    .slice(0, 200) || 'MyCasts'
export function shuffle<T>(values: T[]) {
  const next = values.slice()
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}
export function move<T>(items: T[], from: number, to: number) {
  if (Math.min(from, to) < 0 || Math.max(from, to) >= items.length) return items
  const a = items.slice()
  a.splice(to, 0, ...a.splice(from, 1))
  return a
}
export function errorMessage(x: unknown, fallback = 'Não foi possível concluir. Tente de novo.') {
  if (x instanceof Error && x.name === 'QuotaExceededError')
    return 'Espaço insuficiente. Libere espaço em Armazenamento e dados.'
  if (x instanceof Error && x.name === 'AbortError') return 'Operação cancelada.'
  return x instanceof UserError ? x.message : fallback
}
export class UserError extends Error {}
