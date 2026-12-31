import {
  useRef,
  useState,
  useEffect,
  type CSSProperties,
  type ReactNode,
  type ComponentProps,
} from 'react'
import {
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Inbox,
  X,
  Check,
  CloudUpload,
  CalendarDays,
} from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import { clamp, type Episode, type Podcast } from '@/core/model'
import { fold } from '@/core/format'
import { useData } from '@/data/store'
import { back, go, names, useUI, type Page } from './nav'
export function Icon({
  label,
  children,
  className = '',
  ...props
}: { label: string; children: ReactNode } & ComponentProps<'button'>) {
  return (
    <button type="button" aria-label={label} title={label} className={'icon ' + className} {...props}>
      {children}
    </button>
  )
}
export function Button({ children, className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" className={'btn ' + className} {...props}>
      {children}
    </button>
  )
}
export function MenuButton({
  children,
  active = false,
  ...props
}: ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button type="button" {...props} className={'menuRow ' + (props.className || '')}>
      {children}
      {active && <Check className="push accent" size={19} />}
    </button>
  )
}
export function Overlay({
  title,
  children,
  onClose,
  className = '',
  hideTitle = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  className?: string
  hideTitle?: boolean
}) {
  const start = useRef(0)
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content aria-describedby={undefined} className={'sheet ' + className}>
          <div
            className={hideTitle ? 'sr-only' : 'sheetHead'}
            onTouchStart={(e) => {
              start.current = e.touches[0].clientY
            }}
            onTouchEnd={(e) => {
              if (e.changedTouches[0].clientY - start.current > 68) onClose()
            }}
          >
            <Dialog.Title>{title}</Dialog.Title>
            {!hideTitle && (
              <Dialog.Close asChild>
                <Icon label="Fechar">
                  <X size={20} />
                </Icon>
              </Dialog.Close>
            )}
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Cover({
  show,
  episode,
  src,
  name,
  small = false,
  large = false,
  priority = false,
  className = '',
}: {
  show?: Podcast
  episode?: Episode
  src?: string
  name?: string
  small?: boolean
  large?: boolean
  priority?: boolean
  className?: string
}) {
  const [failed, setFailed] = useState('')
  const raw = src || episode?.artwork || show?.artwork
  const title = name || show?.name || episode?.title || 'MyCasts'
  const colors = ['#993643', '#185048', '#3a477a', '#965027', '#466035', '#884168', '#294f60', '#5a3d33']
  const color = colors[Array.from(fold(title)).reduce((s, c) => s + c.charCodeAt(0), 0) % colors.length]
  const url = raw?.startsWith('/demo/')
    ? raw.replace('-800.', small ? '-128.' : large ? '-800.' : '-400.')
    : raw
  if (
    url &&
    url !== failed &&
    (/^\/demo\/[a-z]+-\d+.webp$/.test(url) ||
      /^data:image\/(webp|jpeg|png);base64,/.test(url) ||
      url.startsWith('blob:'))
  ) {
    return (
      <img
        className={'cover ' + className}
        src={url}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable="false"
        onError={() => setFailed(url)}
      />
    )
  }
  return (
    <span className={'cover fallback ' + className} style={{ background: color }} aria-hidden="true">
      <span>
        {title
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s.slice(0, 1))
          .join('')
          .toUpperCase()}
      </span>
    </span>
  )
}
export function ProgressBar({ value }: { value: number }) {
  return (
    <span className="progressBar" aria-hidden="true">
      <i style={{ width: clamp(value || 0, 0, 1) * 100 + '%' }} />
    </span>
  )
}
export function Range({
  value,
  max,
  label,
  onChange,
  read,
  step = 1,
}: {
  value: number
  max: number
  label: string
  onChange: (v: number) => void
  read?: (n: number) => string
  step?: number
}) {
  const [scrub, set] = useState<number>()
  const dragging = useRef(false)
  const at = clamp(scrub ?? value, 0, max)
  return (
    <input
      className="slider"
      type="range"
      min="0"
      max={max || 1}
      step={step}
      aria-label={label}
      aria-valuetext={read?.(at)}
      value={at}
      disabled={max <= 0}
      style={{ '--at': (at / (max || 1)) * 100 + '%' } as CSSProperties}
      onPointerDown={() => {
        dragging.current = true
      }}
      onPointerCancel={() => {
        dragging.current = false
        set(undefined)
      }}
      onPointerUp={(e) => {
        dragging.current = false
        set(undefined)
        onChange(+e.currentTarget.value)
      }}
      onChange={(e) => {
        const val = +e.target.value
        if (dragging.current) set(val)
        else onChange(val)
      }}
    />
  )
}
export function Empty({
  title,
  sub,
  icon = <Inbox />,
  children,
}: {
  title: string
  sub?: string
  icon?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="empty">
      {icon}
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      {children}
    </div>
  )
}
export function ImportButton() {
  return (
    <Button className="importButton" aria-label="Importar" onClick={() => go('import')}>
      <CloudUpload size={18} />
      <span>Importar</span>
    </Button>
  )
}
export function Heading({
  children,
  previous,
  title,
}: {
  children?: ReactNode
  previous?: Page
  title?: string
}) {
  const page = useUI((s) => s.page)
  const account = useData((s) => s.account)
  return (
    <header className="heading">
      {previous && (
        <Icon label="Voltar" className="back" onClick={() => back(previous)}>
          <ArrowLeft size={23} />
        </Icon>
      )}
      <h1>{title || names[page]}</h1>
      <div className="headActions">{children}</div>
      {['home', 'library', 'explore'].includes(page) && (
        <button
          className="avatar mobileOnly"
          onClick={() => go('settings')}
          aria-label="Conta e configurações"
        >
          {account?.name?.[0]?.toUpperCase() || 'M'}
        </button>
      )}
    </header>
  )
}
export function Section({
  title,
  onOpen,
  children,
  extra,
}: {
  title: string
  onOpen?: () => void
  children: ReactNode
  extra?: ReactNode
}) {
  return (
    <section className="section">
      <div className="sectionHead">
        <h2>
          {onOpen ? (
            <button onClick={onOpen}>
              {title}
              <ChevronRight size={20} strokeWidth={2.5} />
            </button>
          ) : (
            title
          )}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  )
}
export function Shelf({
  title,
  onOpen,
  children,
  compact = false,
}: {
  title: string
  onOpen?: () => void
  children: ReactNode
  compact?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, set] = useState([true, true])
  const check = () => {
    const el = ref.current
    if (el) set([el.scrollLeft < 2, el.scrollLeft + el.clientWidth >= el.scrollWidth - 2])
  }
  useEffect(() => {
    const observer = new ResizeObserver(check)
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const slide = (dir: number) => {
    const el = ref.current
    if (el)
      el.scrollBy({
        left: dir * (el.clientWidth + 20),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }
  return (
    <Section
      title={title}
      onOpen={onOpen}
      extra={
        !(edges[0] && edges[1]) && (
          <div className="shelfArrows">
            <Icon label={'Anteriores em ' + title} onClick={() => slide(-1)} disabled={edges[0]}>
              <ChevronLeft size={19} />
            </Icon>
            <Icon label={'Próximos em ' + title} onClick={() => slide(1)} disabled={edges[1]}>
              <ChevronRight size={19} />
            </Icon>
          </div>
        )
      }
    >
      <div className={'shelf' + (compact ? ' compact' : '')} ref={ref} onScroll={check}>
        {children}
      </div>
    </Section>
  )
}
export function Select({
  value,
  options,
  onChange,
  label,
  className = '',
}: {
  value: string
  options: Record<string, string>
  onChange: (v: string) => void
  label: string
  className?: string
}) {
  return (
    <select
      className={'select ' + className}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {Object.entries(options).map(([id, title]) => (
        <option key={id} value={id}>
          {title}
        </option>
      ))}
    </select>
  )
}
export function Switch({
  active,
  onChange,
  label,
  disabled = false,
}: {
  active: boolean
  label: string
  onChange: (active: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={active}
      disabled={disabled}
      onClick={() => onChange(!active)}
    >
      <i />
    </button>
  )
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  )
}
export function PeriodDate({
  label,
  name,
  value,
  defaultValue,
  onChange,
}: {
  label: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
}) {
  const [local, set] = useState(defaultValue ?? '')
  const date = value ?? local
  return (
    <span className="periodDate">
      <input
        lang="pt-BR"
        aria-label={label}
        type="date"
        name={name}
        value={date}
        onChange={(e) => {
          const iso = e.target.value
          if (onChange) onChange(iso)
          else set(iso)
        }}
      />
      <span aria-hidden="true" className={date ? 'hasDate' : ''}>
        {date ? date.split('-').reverse().join('/') : name ? 'Sem data' : 'Sem limite'}{' '}
        <CalendarDays size={16} />
      </span>
    </span>
  )
}
