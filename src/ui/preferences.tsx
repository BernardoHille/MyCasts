import type { ReactNode } from 'react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Select, Switch } from './base'
import { go, type Page } from './nav'
export function Setting({
  title,
  sub,
  icon: Glyph,
  children,
  onClick,
  link,
  danger = false,
  className = '',
  disabled = false,
}: {
  title: string
  icon?: LucideIcon
  sub?: ReactNode
  children?: ReactNode
  onClick?: () => void
  link?: Page
  danger?: boolean
  className?: string
  disabled?: boolean
}) {
  const trigger = onClick ?? (link ? () => go(link) : undefined)
  const content = (
    <>
      {Glyph && <Glyph size={20} />}
      <span className="settingInfo">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {children}
      {link && <ChevronRight className="nextArrow" size={17} />}
    </>
  )
  const style = 'setting ' + className + (danger ? ' destructive' : '')
  return trigger ? (
    <button type="button" className={style} disabled={disabled} onClick={trigger}>
      {content}
    </button>
  ) : (
    <div className={style}>{content}</div>
  )
}
export function Option({
  title,
  sub,
  options,
  value,
  onChange,
}: {
  title: string
  sub?: string
  options: Record<string, string>
  value: string
  onChange: (s: string) => void
}) {
  return (
    <Setting title={title} sub={sub}>
      <Select label={title} options={options} value={value} onChange={onChange} />
    </Setting>
  )
}
export function Toggle({
  title,
  sub,
  value,
  onChange,
  disabled = false,
}: {
  title: string
  sub?: string
  value: boolean
  onChange: (s: boolean) => void
  disabled?: boolean
}) {
  return (
    <Setting title={title} sub={sub}>
      <Switch disabled={disabled} label={title} active={value} onChange={onChange} />
    </Setting>
  )
}
