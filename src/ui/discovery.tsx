import { useState, useDeferredValue, useEffect, useMemo, useRef } from 'react'
import {
  ArrowUpLeft,
  CalendarClock,
  CalendarDays,
  History,
  ListPlus,
  Search as SearchIcon,
  X,
} from 'lucide-react'
import { count, fold } from '@/core/format'
import {
  publicationYear,
  alphabetical,
  byAdded,
  newest,
  searchIndex,
  summaries,
  timeTravel,
} from '@/core/library'
import { devicePrefs, settings, useData, warn } from '@/data/store'
import { go, modal, setUI, useUI } from './nav'
import { Heading, Icon, Section, Button, Empty, Field, Select } from './base'
import { Playlists, Rows } from './episodes'
import { BookmarkList, PlaySet, ShowList } from './library'
const groups = {
  all: 'Tudo',
  shows: 'Podcasts',
  episodes: 'Episódios',
  lists: 'Playlists',
  marks: 'Marcadores',
}
export function FilterChips({
  value,
  onChange,
  options,
  label,
}: {
  value: string
  onChange: (value: string) => void
  options: Record<string, string>
  label: string
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {Object.entries(options).map(([id, name]) => (
        <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  )
}
export function Search() {
  const value = useUI((s) => s.query),
    query = useDeferredValue(value.trim())
  const [filter, select] = useState('all')
  const { searches } = useData(settings),
    recent = useData((s) => s.device.searches),
    lib = useData((s) => s.lib)
  const { podcasts, episodes, bookmarks, playlists } = lib
  const search = useMemo(
    () => searchIndex({ podcasts, episodes, bookmarks, playlists }),
    [podcasts, episodes, bookmarks, playlists],
  )
  const results = useMemo(() => (query ? search(query) : null), [query, search])
  const summariesById = useMemo(() => new Map(summaries(lib).map((x) => [x.show.id, x])), [lib])
  const input = useRef<HTMLInputElement>(null)
  const look = (s: string) => {
    setUI({ query: s })
    input.current?.focus()
  }
  const record = () => {
    if (!searches || query.length < 2 || query !== value.trim() || recent[0] === query) return
    void devicePrefs({
      searches: [query, ...recent.filter((s) => fold(s) !== fold(query))].slice(0, 12),
    }).catch(warn)
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searches && query.length >= 2 && recent[0] !== query)
        void devicePrefs({
          searches: [query, ...recent.filter((s) => fold(s) !== fold(query))].slice(0, 12),
        }).catch(warn)
    }, 1100)
    return () => clearTimeout(timer)
  }, [query, searches, recent])
  const visible = (g: string) => filter === 'all' || filter === g
  const showList = visible('shows')
    ? (results?.shows?.map((s) => summariesById.get(s.id)!).filter(Boolean) ?? [])
    : []
  const showEps = visible('episodes') ? (results?.episodes ?? []) : []
  const showMarks = visible('marks') ? (results?.bookmarks ?? []) : []
  const showLists = visible('lists') ? (results?.playlists ?? []) : []
  const suggestions = [
    ...new Set(
      Object.values(podcasts)
        .sort(byAdded)
        .flatMap((p) => [p.name, p.category])
        .filter(Boolean),
    ),
  ].slice(0, 10)
  return (
    <>
      <Heading />
      <form
        className="mainSearch"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          record()
          input.current?.blur()
        }}
      >
        <SearchIcon size={21} />
        <input
          ref={input}
          type="text"
          autoComplete="off"
          inputMode="search"
          enterKeyHint="search"
          maxLength={180}
          placeholder="Podcasts, episódios e mais"
          value={value}
          aria-label="Pesquisar na biblioteca"
          onChange={(e) => setUI({ query: e.target.value })}
          onBlur={record}
        />
        {value.length > 0 && (
          <Icon label="Limpar busca" onClick={() => look('')}>
            <X size={19} />
          </Icon>
        )}
      </form>
      <FilterChips label="Tipo de resultado" options={groups} value={filter} onChange={select} />
      {!query ? (
        <>
          {searches && recent.length > 0 && (
            <Section
              title="Buscas recentes"
              extra={
                <button
                  className="textAction"
                  onClick={() => void devicePrefs({ searches: [] }).catch(warn)}
                >
                  Limpar
                </button>
              }
            >
              <div className="list">
                {recent.map((s) => (
                  <button className="listLink" key={s} onClick={() => look(s)}>
                    <History size={18} />
                    <span className="clip">{s}</span>
                    <ArrowUpLeft size={18} />
                  </button>
                ))}
              </div>
            </Section>
          )}
          <Section title="Sugestões">
            {suggestions.length ? (
              <div className="suggestions">
                {suggestions.map((s) => (
                  <button key={s} className="listLink" onClick={() => look(s)}>
                    <SearchIcon size={17} />
                    <span className="clip">{s}</span>
                    <ArrowUpLeft />
                  </button>
                ))}
              </div>
            ) : (
              <p className="note">
                A busca inclui categorias, anos, títulos, descrições e notas pessoais.
              </p>
            )}
          </Section>
        </>
      ) : (
        <>
          <p role="status" className="sr-only">
            {count(showList.length + showEps.length + showMarks.length + showLists.length, 'resultado')}
          </p>
          {showList.length > 0 && (
            <Section title="Podcasts">
              <ShowList items={showList} />
            </Section>
          )}
          {showEps.length > 0 && (
            <Section title="Episódios">
              <Rows episodes={showEps.slice().sort(newest)} />
            </Section>
          )}
          {showLists.length > 0 && (
            <Section title="Playlists">
              <Playlists lists={showLists} />
            </Section>
          )}
          {showMarks.length > 0 && (
            <Section title="Marcadores">
              <BookmarkList items={showMarks} />
            </Section>
          )}
          {!(showList.length + showEps.length + showMarks.length + showLists.length) && (
            <Empty
              title="Nenhum resultado"
              sub="Experimente outro título, autor, número de episódio ou ano."
              icon={<SearchIcon />}
            />
          )}
        </>
      )}
    </>
  )
}
function PeriodDate({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <span className="periodDate">
      <input
        lang="pt-BR"
        aria-label={label}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span aria-hidden="true" className={value ? 'hasDate' : ''}>
        {value ? value.split('-').reverse().join('/') : 'Sem limite'}
        <CalendarDays size={16} />
      </span>
    </span>
  )
}
export function TimeMachine() {
  const id = useUI((s) => s.id),
    lib = useData((s) => s.lib)
  const items = Object.values(lib.episodes)
  const years = [...new Set(items.map(publicationYear).filter(Boolean))].sort().reverse()
  const [start, setStart] = useState(years.includes(id) ? id + '-01-01' : ''),
    [end, setEnd] = useState(years.includes(id) ? id + '-12-31' : '')
  const [show, setShow] = useState(''),
    [onlyNew, setOnly] = useState(false)
  const selected = years.find((y) => start === y + '-01-01' && end === y + '-12-31')
  const podcasts = Object.values(lib.podcasts).sort((a, b) => alphabetical.compare(a.name, b.name))
  const visible = timeTravel(items, lib, start, end, show, onlyNew)
  const ids = visible.map((e) => e.id)
  const invalid = !!end && end < start
  return (
    <>
      <Heading previous="explore" />
      {years.length ? (
        <>
          <div className="years">
            {years.map((year) => (
              <button
                key={year}
                aria-pressed={selected === year}
                ref={(node) => {
                  if (node && id === year && selected === year)
                    node.scrollIntoView({ inline: 'center', block: 'nearest' })
                }}
                onClick={() => {
                  setStart(selected === year ? '' : year + '-01-01')
                  setEnd(selected === year ? '' : year + '-12-31')
                }}
              >
                {year}
              </button>
            ))}
          </div>
          <div className="timeFilter">
            <div className="tools">
              <Field label="De">
                <PeriodDate label="De" value={start} onChange={setStart} />
              </Field>
              <Field label="Até">
                <PeriodDate label="Até" value={end} onChange={setEnd} />
              </Field>
              <Field label="Podcast">
                <Select
                  label="Podcast"
                  value={show}
                  options={{
                    '': 'Todos os podcasts',
                    ...Object.fromEntries(podcasts.map((p) => [p.id, p.name])),
                  }}
                  onChange={setShow}
                />
              </Field>
              <label className="check">
                <input type="checkbox" checked={onlyNew} onChange={(e) => setOnly(e.target.checked)} />
                Só não ouvidos
              </label>
              <button
                className="textAction"
                onClick={() => {
                  setStart('')
                  setEnd('')
                  setOnly(false)
                  setShow('')
                }}
              >
                Limpar filtros
              </button>
            </div>
            <p className={invalid ? 'error' : 'note'}>
              {invalid
                ? 'Escolha uma data final posterior ou igual à inicial.'
                : 'Em ordem de publicação original. Episódios com apenas o ano aparecem no fim de cada ano completo.'}
            </p>
            {ids.length > 0 && (
              <PlaySet ids={ids}>
                <Button onClick={() => modal({ type: 'editPlaylist', items: ids })}>
                  <ListPlus size={18} />
                  Criar playlist
                </Button>
              </PlaySet>
            )}
          </div>
          <Section title={count(ids.length, 'episódio')}>
            <Rows selectable episodes={visible} empty="Mude o período ou selecione outro podcast." />
          </Section>
        </>
      ) : (
        <Empty
          title="Sem datas de publicação"
          sub="Inclua a data original ao importar ou editar os episódios para viajar no tempo."
          icon={<CalendarClock />}
        >
          <Button onClick={() => go('episodes')}>Ver episódios</Button>
        </Empty>
      )}
    </>
  )
}
