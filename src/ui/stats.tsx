import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Headphones,
  History,
  ListPlus,
  Play,
  CalendarDays,
} from 'lucide-react'
import { activeYears, statistics, type Statistics } from '@/core/stats'
import { count, date, dayKey, duration, pad, number } from '@/core/format'
import { useData, settings } from '@/data/store'
import { player } from '@/media/engine'
import { go, modal } from './nav'
import { Heading, Button, Cover, Icon, Section, Select, Empty, ProgressBar } from './base'
import { Rows } from './episodes'
const showTime = (n: number) => (n ? duration(n) : '0 min')
const week = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
const monthNames = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
function Bars({ labels, values, title }: { labels: string[]; values: number[]; title: string }) {
  const [selected, set] = useState<number>()
  const max = Math.max(...values, 1)
  const active = selected ?? values.indexOf(Math.max(...values))
  const name = (i: number) => labels[i] + ' · ' + showTime(values[i])
  return (
    <figure className="distribution">
      <figcaption>
        <strong>{title}</strong>
        <span aria-live="polite">{name(active)}</span>
      </figcaption>
      <div
        className={values.length === 24 ? 'chartBars hours' : 'chartBars'}
        role="group"
        aria-label={title}
      >
        {values.map((value, i) => (
          <button
            key={i}
            type="button"
            onClick={() => set(i)}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') set(i)
            }}
            onFocus={() => set(i)}
            title={name(i)}
            aria-label={name(i)}
            aria-pressed={active === i}
          >
            <i style={{ height: Math.max(2, (value / max) * 86) }} data-value={!!value} />
            <small aria-hidden>
              {labels.length > 12 ? (i % 3 === 0 ? labels[i] : '') : labels[i].slice(0, 3)}
            </small>
          </button>
        ))}
      </div>
    </figure>
  )
}
function Activity({ stats }: { stats: Statistics }) {
  const today = new Date()
  const [visible, setVisible] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1, 12))
  const [selected, setSelected] = useState(dayKey(+today))
  const month = visible.getMonth(),
    year = visible.getFullYear(),
    start = (visible.getDay() + 6) % 7
  const end = new Date(year, month + 1, 0).getDate(),
    prefix = year + '-' + pad(month + 1) + '-'
  const range = Array.from({ length: end }, (_, i) => prefix + pad(i + 1))
  const peak = Math.max(...range.map((k) => stats.days.get(k) || 0), 1)
  const first = [...stats.days.keys()].sort()[0] || dayKey(+today)
  const move = (i: number) => {
    const v = new Date(year, month + i, 1, 12)
    setVisible(v)
    setSelected(dayKey(+v))
  }
  const accessible = (key: string) => date(key, true) + ' · ' + showTime(stats.days.get(key) ?? 0)
  return (
    <div className="activity">
      <div className="calendarNav">
        <h3>
          {monthNames[month]} de {year}
        </h3>
        <Icon
          label="Mês anterior"
          disabled={first.slice(0, 7) >= prefix.slice(0, 7)}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={19} />
        </Icon>
        <Icon
          label="Próximo mês"
          disabled={dayKey(+today).slice(0, 7) <= prefix.slice(0, 7)}
          onClick={() => move(1)}
        >
          <ChevronRight size={19} />
        </Icon>
      </div>
      <div className="calendarGrid" role="group" aria-label="Calendário de escuta">
        {week.map((w) => (
          <small key={w}>{w.slice(0, 3)}</small>
        ))}
        {range.map((key, i) => (
          <button
            aria-pressed={selected === key}
            key={key}
            disabled={key > dayKey(+today)}
            style={i === 0 ? { gridColumnStart: start + 1 } : {}}
            aria-label={accessible(key)}
            title={accessible(key)}
            onClick={() => setSelected(key)}
          >
            <span data-level={Math.ceil((4 * (stats.days.get(key) || 0)) / peak)}>{i + 1}</span>
          </button>
        ))}
      </div>
      <p className="note calendarLabel" aria-live="polite">
        {accessible(selected)}
      </p>
    </div>
  )
}
function MostPlayed({ stats, n = 5 }: { stats: Statistics; n?: number }) {
  return (
    <div className="list mostPlayed">
      {stats.topShows.slice(0, n).map(({ show, elapsed, episodes }, i) => (
        <button key={show.id} className="listLink" onClick={() => go('podcast', show.id)}>
          <span className="rank">{i + 1}</span>
          <Cover small show={show} />
          <span className="clip">
            <strong>{show.name}</strong>
            <small>{count(episodes.size, 'episódio')}</small>
          </span>
          <span className="rankingTime">{duration(elapsed)}</span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  )
}
function NoListening() {
  const prefs = useData(settings)
  return (
    <Empty
      icon={<Headphones />}
      title={
        prefs.history ? 'Seu histórico começa com a primeira escuta' : 'O histórico está desativado'
      }
      sub={
        prefs.history
          ? 'Ouça um episódio para descobrir os seus programas mais ouvidos.'
          : 'Ative o histórico para registrar suas próximas reproduções.'
      }
    >
      <Button onClick={() => go(prefs.history ? 'library' : 'privacy')}>
        {prefs.history ? 'Abrir biblioteca' : 'Ver privacidade'}
      </Button>
    </Empty>
  )
}
function EpisodesRanking({ stats }: { stats: Statistics }) {
  const hasReplays = !!stats.mostReplayed.length
  const tracks = (hasReplays ? stats.mostReplayed : stats.topEpisodes).slice(0, 5)
  if (!tracks.length) return null
  return (
    <Section title={hasReplays ? 'Mais repetidos' : 'Episódios mais ouvidos'}>
      <Rows
        episodes={tracks.map((t) => t.episode)}
        actions={(_, i) => (
          <span className="rankingTime">
            {hasReplays ? count(tracks[i].starts, 'início') : duration(tracks[i].elapsed)}
          </span>
        )}
      />
      {hasReplays && (
        <p className="note">
          Contamos as escutas que começaram no início do episódio. Retomadas a partir de um ponto salvo
          ficam de fora.
        </p>
      )}
    </Section>
  )
}
function Accomplishments({ stats }: { stats: Statistics }) {
  const s = stats
  return (
    <Section title="Progresso da coleção">
      <div className="statsPair">
        <dl className="numbers">
          <div>
            <dt>Episódios concluídos</dt>
            <dd>{number(s.completed)}</dd>
          </div>
          <div>
            <dt>Podcasts concluídos</dt>
            <dd>{number(s.completedShows)}</dd>
          </div>
          <div>
            <dt>Falta ouvir</dt>
            <dd>{showTime(s.remaining)}</dd>
          </div>
        </dl>
        <div className="completion">
          {s.total > 0 && <ProgressBar value={(s.total - s.remaining) / s.total} />}
          <p>
            {s.remaining > 0
              ? s.estimate
                ? 'Cerca de ' + count(s.estimate, 'dia') + ' para terminar o acervo.'
                : 'Sem escutas recentes para estimar a conclusão.'
              : s.unknown
                ? 'Há episódios com duração desconhecida.'
                : s.total
                  ? 'Você chegou ao fim da coleção.'
                  : 'Importe episódios para acompanhar seu progresso.'}
          </p>
          {s.remaining > 0 && !!s.estimate && (
            <p className="note">
              Estimativa pelo áudio consumido{' '}
              {s.paceDays === 1 ? 'hoje' : 'nos últimos ' + count(s.paceDays, 'dia')}, incluindo
              repetições.
            </p>
          )}
          {!!s.unknown && <p className="note">{count(s.unknown, 'episódio')} sem duração no cálculo.</p>}
        </div>
      </div>
    </Section>
  )
}
export function Stats() {
  const lib = useData((s) => s.lib)
  const s = useMemo(() => statistics(lib), [lib])
  return (
    <div className="statsBody">
      <Heading previous="library">
        <Button onClick={() => go('year')}>
          <CalendarDays size={17} />
          Meu ano
          <ArrowUpRight size={16} />
        </Button>
      </Heading>
      {!s.elapsed ? (
        <NoListening />
      ) : (
        <>
          <div className="listenSummary">
            <div>
              <div className="statEyebrow">Tempo de escuta</div>
              <strong className="totalHeard">{duration(s.elapsed)}</strong>
              <p className="note">
                {duration(s.consumed)} de áudio · Economia de {showTime(s.saved)}
              </p>
            </div>
            <dl className="numbers">
              {['Hoje', 'Nesta semana', 'Neste mês', 'Neste ano'].map((k, i) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{showTime([s.todayTime, s.weekTime, s.monthTime, s.yearTime][i])}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="statTop">
            {!!s.topShows.length && (
              <Section title="Podcasts mais ouvidos">
                <MostPlayed stats={s} />
              </Section>
            )}
            <Section title="Dias de escuta">
              <Activity stats={s} />
            </Section>
          </div>
          <div className="streakRow">
            <p>
              <strong>{count(s.streak.current, 'dia')}</strong>Sequência atual
            </p>
            <p>
              <strong>{count(s.streak.longest, 'dia')}</strong>Maior sequência
            </p>
            <p>
              <strong>{showTime(s.average)}</strong>Média por sessão
            </p>
            <p>
              <strong>{number(s.sessions)}</strong>Sessões de escuta
            </p>
          </div>
          <Section title="Quando você ouve">
            <div className="statsPair">
              <Bars title="Hora do dia" values={s.hours} labels={s.hours.map((_, i) => pad(i) + 'h')} />
              <Bars title="Dia da semana" values={s.weekdays} labels={week} />
            </div>
          </Section>
          <EpisodesRanking stats={s} />
        </>
      )}
      <Accomplishments stats={s} />
      <div className="statsFoot">
        <p className="note">
          O MyCasts registra o tempo com o áudio em reprodução. Pausas, espera e saltos ficam fora da
          contagem. Os horários seguem o fuso deste aparelho.
        </p>
        <Button onClick={() => go('history')}>
          <History size={16} />
          Histórico
        </Button>
      </div>
    </div>
  )
}
export function Year() {
  const lib = useData((s) => s.lib)
  const years = useMemo(() => activeYears(lib.sessions), [lib.sessions])
  const [choice, choose] = useState<number>()
  const year = choice ?? years[0] ?? new Date().getFullYear()
  const s = useMemo(() => statistics(lib, Date.now(), year), [lib, year])
  const leader = s.topShows[0],
    top = s.topEpisodes.slice(0, 10).map((t) => t.episode)
  const covers = s.topShows.slice(0, s.topShows.length >= 4 ? 4 : 1)
  const peak = monthNames[s.months.indexOf(Math.max(...s.months))]
  return (
    <div className="statsBody yearBody">
      <Heading previous="stats">
        {years.length > 1 && (
          <Select
            label="Ano da retrospectiva"
            options={Object.fromEntries(years.map((y) => [y, String(y)]))}
            value={String(year)}
            onChange={(v) => choose(+v)}
          />
        )}
      </Heading>
      {s.elapsed ? (
        <>
          <section className="retrospective">
            <div className={'albumArt ' + (covers.length > 1 ? 'multiple' : '')}>
              {covers.map(({ show }) => (
                <button
                  key={show.id}
                  aria-label={'Ver ' + show.name}
                  onClick={() => go('podcast', show.id)}
                >
                  <Cover show={show} large priority />
                </button>
              ))}
            </div>
            <div className="yearCopy">
              <strong className="yearNumber">{year}</strong>
              <h2>{duration(s.elapsed)} de escuta</h2>
              <p>
                {count(s.days.size, 'dia')} com podcasts, {count(s.topEpisodes.length, 'episódio')} e{' '}
                {count(s.topShows.length, 'programa')} na sua história.
              </p>
              {!!top.length && (
                <Button className="primary" onClick={() => player.playList(top.map((e) => e.id))}>
                  <Play fill="currentColor" size={16} />
                  Ouvir de novo
                </Button>
              )}
            </div>
          </section>
          {leader && (
            <Section title="Seu podcast do ano" onOpen={() => go('podcast', leader.show.id)}>
              <div className="yearShow">
                <button
                  aria-label={'Abrir ' + leader.show.name}
                  onClick={() => go('podcast', leader.show.id)}
                >
                  <Cover show={leader.show} />
                </button>
                <div>
                  <h3>{leader.show.name}</h3>
                  <p>
                    {duration(leader.elapsed)} em {count(leader.episodes.size, 'episódio')}. Isso
                    equivale a {number((leader.elapsed / s.elapsed) * 100)}% do seu tempo de escuta em{' '}
                    {year}.
                  </p>
                </div>
              </div>
            </Section>
          )}
          <Section title="Mês a mês">
            <p className="note">
              {peak} foi seu mês mais ouvido.
              {s.peakDay
                ? ' Em ' +
                  date(s.peakDay[0], true) +
                  ', você ouviu ' +
                  duration(s.peakDay[1]) +
                  ', sua maior marca em um dia.'
                : ''}
            </p>
            <Bars key={year} title="Escuta mensal" labels={monthNames} values={s.months} />
          </Section>
          <div className="streakRow yearRow">
            <p>
              <strong>{count(s.streak.longest, 'dia')}</strong>Maior sequência
            </p>
            <p>
              <strong>{showTime(s.saved)}</strong>Tempo economizado
            </p>
            <p>
              <strong>{number(s.completed)}</strong>Episódios concluídos
            </p>
          </div>
          {!!top.length && (
            <Section
              title="Para ouvir de novo"
              extra={
                <Button onClick={() => modal({ type: 'editPlaylist', items: top.map((e) => e.id) })}>
                  <ListPlus size={18} />
                  Criar playlist
                </Button>
              }
            >
              <Rows episodes={top} />
            </Section>
          )}
        </>
      ) : (
        <NoListening />
      )}
    </div>
  )
}
