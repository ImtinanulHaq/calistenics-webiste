import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Photo } from '../../components/Common'
import { api, useSite } from '../../services/api'
import type { Item } from '../../types'
import { days, add, draft, resting, scheduled, useHub, type Row, type Report } from './model'
import { RestSchedule } from './RestSchedule'
import { SkillWeek } from './SkillWeek'
import { useSection } from './Shell'

type Props = {
  today: string
  rows: Row[]
  edit: (row: Row) => void
  start: (item?: Item) => void
  history: (filter: string) => ReactNode
  limited: boolean
}
type Practice = Pick<Report, 'weeklySkills' | 'practices'>
type PlanStats = Record<string, { due: number; done: number; next?: string }>
function Plan({
  row: p,
  stats,
  detail,
  today,
}: {
  today: string
  row: Row
  stats?: PlanStats[string]
  detail: boolean
}) {
  const d = p.data
  const duration = 1 + (Date.parse(d.end!) - Date.parse(p.day)) / 86400000
  const n = new Set(d.schedule?.map((x) => Number(x.weekday))).size
  return (
    <>
      <span className="overline">
        {d.status} · {p.source ? 'Library' : 'Custom'} · {d.level}
      </span>
      <h3>{d.name}</h3>
      <p>{d.goal}</p>
      <p>
        {p.day} – {d.end} · {duration} days
      </p>
      <p>
        Weekly template · {n} training days · {7 - n} rest days
      </p>
      {stats && (
        <>
          <p>
            {stats.done} of {stats.due} scheduled sessions completed through today
          </p>
          {stats.due > 0 && (
            <progress aria-label="Scheduled completion" value={stats.done} max={stats.due} />
          )}
          <p>Next session · {stats.next || 'None scheduled'}</p>
        </>
      )}
      {detail && (
        <>
          <p>{d.description}</p>
          {d.rests?.length && d.end! >= today ? (
            <>
              <h3>Next seven days</h3>
              {Array.from({ length: 7 }, (_, i) => add(today > p.day ? today : p.day, i))
                .filter((day) => day <= d.end!)
                .map((day) => (
                  <p key={day}>
                    {day} ·{' '}
                    {resting(p, day)
                      ? 'Scheduled rest'
                      : scheduled(p, day)
                          .map((x) => x.name)
                          .join(', ') || 'No session'}
                  </p>
                ))}
            </>
          ) : null}
          <h3>Recurring schedule</h3>
          <p>The rest schedule below takes priority over this weekly template.</p>
          {days.map((day, i) => {
            const moves = d.schedule?.filter((x) => x.weekday === i) || []
            return (
              <details key={day}>
                <summary>
                  {day} · {moves.length ? moves.length + ' exercises' : 'Rest'}
                </summary>
                {moves.length ? (
                  moves.map((x, j) => (
                    <div key={j}>
                      <b>{x.name}</b>
                      <p>
                        {[
                          x.prescription,
                          x.sets && x.sets + ' sets',
                          x.reps && x.reps + ' reps',
                          x.seconds && x.seconds + ' s',
                          x.kg && x.kg + ' kg',
                          x.rest && x.rest + ' s rest',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p>
                        {x.instructions} {x.alternative && 'Alternative · ' + x.alternative}{' '}
                        {x.notes}
                      </p>
                    </div>
                  ))
                ) : (
                  <p>No exercises prescribed.</p>
                )}
              </details>
            )
          })}
          {d.breaks?.map(([start, end], i) => (
            <p key={i}>
              Paused {start} · {end ? 'resumed ' + end : 'ongoing'}
            </p>
          ))}
        </>
      )}
    </>
  )
}
function Progression({
  row,
  source,
  report,
  limited,
}: {
  row: Row
  source?: Item
  report?: Practice
  limited: boolean
}) {
  const d = row.data
  const ladder = (d.ladder || source?.steps || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  const at = ladder.findIndex((x) => x.toLowerCase() === d.stage?.toLowerCase())
  const logs = report?.practices[row.id] || []
  const recent = logs.slice(-3)
  const stage = logs.filter((x) => x[1] === d.stage)
  const holds = stage.flatMap((x) => (x[2] == null ? [] : [x[2]]))
  const reps = stage.flatMap((x) => (x[3] == null ? [] : [x[3]]))
  const days = new Set(
    recent.filter((x) => x[1] === d.stage && x[4] === 'Controlled').map((x) => x[0]),
  ).size
  const ready =
    days >= 2 &&
    recent.at(-1)?.[1] === d.stage &&
    recent.at(-1)?.[4] === 'Controlled' &&
    !limited &&
    !recent.some((x) => x[4] === 'Pain or discomfort')
  return (
    <>
      <h3>Progression ladder</h3>
      {ladder.length ? (
        <ol>
          {ladder.map((x, i) => (
            <li key={i}>
              {i + 1}. {x} {at === i ? <b>· Current</b> : at >= 0 && i === at + 1 ? '· Next' : ''}
            </li>
          ))}
        </ol>
      ) : (
        <p>Add your own steps under Update progression.</p>
      )}
      {report && (
        <>
          {(holds.length > 0 || reps.length > 0) && (
            <p>
              30-day best at {d.stage}
              {holds.length > 0 && ' · ' + Math.max(...holds) + ' seconds'}
              {reps.length > 0 && ' · ' + Math.max(...reps) + ' reps'}
            </p>
          )}
          <h4>{ready ? 'Review your next milestone' : 'Keep building consistency'}</h4>
          <p>
            Controlled days in the last three sessions · {days} at {d.stage}. Review requires two
            separate controlled days among the last three sessions, a controlled latest session at
            this stage, no recent discomfort and no reported limitations. Check prerequisites before
            changing your progression manually.
          </p>
        </>
      )}
      {d.changes?.map(([day, a, b], i) => (
        <p key={i}>
          {day} · {a} → {b}
        </p>
      ))}
    </>
  )
}
function Guide({ item }: { item: Item }) {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['program-library', item.kind, item.slug],
    queryFn: ({ signal }) =>
      api<Item>('content/' + item.kind + '/' + item.slug, undefined, 'GET', signal),
    enabled: item.has_guide === true,
    staleTime: 30000,
  })
  return (
    <section>
      <span className="overline">{item.category}</span>
      <h2>{item.title}</h2>
      <p>{item.body}</p>
      {item.details && <p>{item.details}</p>}
      {item.steps && (
        <details>
          <summary>{item.kind === 'skills' ? 'Progression steps' : 'Weekly schedule'}</summary>
          {item.steps.split('\n').map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </details>
      )}
      <details>
        <summary>Technique, requirements & instructions</summary>
        {isLoading ? (
          <p role="status">Reading guide…</p>
        ) : error ? (
          <p role="alert">
            {error.message} <button onClick={() => refetch()}>Try again</button>
          </p>
        ) : (
          (data?.guide || item.details || item.steps || 'See the full library guide.')
            .split('\n')
            .map((line, i) => {
              if (line.startsWith('## ')) return <h3 key={i}>{line.slice(3)}</h3>
              if (line.startsWith('### ')) return <h4 key={i}>{line.slice(4)}</h4>
              const [label, ...value] = line.split(' | ')
              return (
                line && (
                  <p key={i}>
                    {value.length ? (
                      <>
                        <strong>{label}</strong> · {value.join(' · ')}
                      </>
                    ) : (
                      line
                    )}
                  </p>
                )
              )
            })
        )}
      </details>
      <Link target="_blank" to={'/' + item.kind + '/' + item.slug}>
        Open full guide ↗
      </Link>
    </section>
  )
}
export default function Training({ today, rows, edit, start, history, limited }: Props) {
  const { view, id, visit } = useSection()
  const { items } = useSite()
  const skills = view === 'Skills'
  const library = items.filter((i) => i.kind === (skills ? 'skills' : 'programs'))
  const [q, search] = useState(''),
    [level, filter] = useState(''),
    [type, category] = useState(''),
    [status, group] = useState('')
  const recent = useHub<Practice>('report?section=skills', skills && !!rows.length)
  const stats = useHub<PlanStats>('plan-progress', !skills && !!rows.length)
  const match = (item: Item) =>
    rows.find(
      (r) =>
        r.source === item.id ||
        (skills && r.data.name?.trim().toLowerCase() === item.title.trim().toLowerCase()),
    )
  const source = library.find((x) => x.slug === id)
  const target = source ? match(source) : rows.find((r) => r.id === id)
  const selected = source || library.find((x) => x.id === target?.source)
  const show = (r: Row) =>
    !id
      ? !status || r.data.status === status || (status === 'Custom' && !r.source)
      : target?.id === r.id
  const choices = library.filter(
    (x) =>
      x.title.toLowerCase().includes(q.trim().toLowerCase()) &&
      (!level || x.category.split(' · ')[0] === level) &&
      (!type || x.category.split(' · ')[1] === type),
  )
  return (
    <>
      {id ? (
        <>
          <button onClick={() => visit(view)}>← All {view.toLowerCase()}</button>
          {selected && <Guide item={selected} />}
          {!target && selected && (
            <button className="btn" onClick={() => start(selected)}>
              {skills ? 'Track' : 'Customize'}
            </button>
          )}
          {!target && !selected && <p role="alert">This record is unavailable.</p>}
        </>
      ) : (
        <>
          <div className="salute">
            <h2>{skills ? 'Skill journal' : 'My programs'}</h2>
            <button className="btn" onClick={() => start()}>
              {skills ? 'Track custom skill' : 'Build custom program'}
            </button>
          </div>
          {!skills && rows.length > 0 && (
            <label>
              Show programs
              <select value={status} onChange={(e) => group(e.target.value)}>
                <option value="">All programs</option>
                {['Active', 'Custom', 'Paused', 'Completed', 'Archived'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          {!rows.some(show) && (
            <p>
              {rows.length
                ? 'No matching plans.'
                : 'Choose a guide below or start your own ' + (skills ? 'skill.' : 'program.')}
            </p>
          )}
        </>
      )}
      {(recent.error || stats.error) && (
        <p role="alert">{recent.error?.message || stats.error?.message}</p>
      )}
      <div className={id ? 'hubGrid' : 'hubGrid myTiles'}>
        {rows.filter(show).map((r) => (
          <article key={r.id}>
            {skills ? (
              <>
                <span className="overline">{r.data.mode}</span>
                <h3>{r.data.name}</h3>
                <p>
                  {r.data.stage} {r.data.target && '→ ' + r.data.target}
                </p>
                {id && (
                  <Progression row={r} source={selected} report={recent.data} limited={limited} />
                )}
                <div className="hubActions">
                  <button
                    onClick={() =>
                      edit(
                        draft(
                          'practice',
                          today,
                          { stage: r.data.stage, quality: 'Developing' },
                          r.id,
                        ),
                      )
                    }
                  >
                    Log practice
                  </button>
                  <button onClick={() => edit(r)}>Update progression</button>
                </div>
                {recent.data &&
                  (id ? (
                    <SkillWeek id={r.id} today={today} report={recent.data} />
                  ) : (
                    <small>{recent.data.practices[r.id]?.length || 0} practices in 30 days</small>
                  ))}
              </>
            ) : (
              <>
                <Plan row={r} today={today} detail={!!id} stats={stats.data?.[r.id]} />
                <div className="hubActions">
                  <button onClick={() => edit(r)}>Edit, extend or pause</button>
                  <button
                    onClick={() =>
                      edit(
                        draft(
                          'plan',
                          today,
                          {
                            name: (r.data.name + ' copy').slice(0, 120),
                            goal: r.data.goal,
                            description: r.data.description,
                            level: r.data.level,
                            schedule: r.data.schedule,
                            status: 'Active',
                            end: add(
                              today,
                              (Date.parse(r.data.end!) - Date.parse(r.day)) / 86400000,
                            ),
                          },
                          undefined,
                          r.source,
                        ),
                      )
                    }
                  >
                    Duplicate
                  </button>
                </div>
              </>
            )}
            {!id ? (
              <button onClick={() => visit(view, r.id)}>View details →</button>
            ) : (
              <>
                <RestSchedule row={r} today={today} />
                <h3>History · past year</h3>
                {history('start=' + add(today, -364) + '&parent=' + r.id)}
              </>
            )}
          </article>
        ))}
      </div>
      {!id && (
        <>
          <h2>The Cali Crew library</h2>
          <div className="hubActions">
            <label>
              Search {view.toLowerCase()}
              <input type="search" value={q} onChange={(e) => search(e.target.value)} />
            </label>
            <label>
              Level
              <select value={level} onChange={(e) => filter(e.target.value)}>
                <option value="">All levels</option>
                {Array.from(
                  new Set(library.map((x) => x.category.split(' · ')[0]).filter(Boolean)),
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {skills && (
              <label>
                Movement
                <select value={type} onChange={(e) => category(e.target.value)}>
                  <option value="">All movements</option>
                  {Array.from(
                    new Set(library.map((x) => x.category.split(' · ')[1]).filter(Boolean)),
                  ).map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {!choices.length && <p>No matching guides. Try a different search or level.</p>}
          <div className="hubGrid catalogTiles">
            {choices.map((x) => {
              const tracked = match(x)
              return (
                <article key={x.id} className="libraryTile">
                  <div className="tileMedia">
                    <Photo asset={x.image_data} thumbnail fallback={x.kind} />
                  </div>
                  <span className="overline">{x.category}</span>
                  <h3 title={x.title}>{x.title}</h3>
                  <p>{x.body}</p>
                  <div className="hubActions">
                    <button onClick={() => visit(view, x.slug)}>
                      {tracked ? 'View tracked details' : 'Guide'}
                    </button>
                    {(!skills || !tracked) && (
                      <button onClick={() => start(x)}>{skills ? 'Track' : 'Customize'}</button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
