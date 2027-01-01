import { Breakdown, Nutrition } from './Breakdown'
import { Charts } from './Charts'
import { useState } from 'react'
import { monthStart, add, useHub, type Report } from './model'
export function Stats({ counts }: { counts: Report['counts'] }) {
  return (
    <div className="numbers">
      {Object.entries(counts).map(([label, value]) => (
        <div key={label}>
          <strong>{value}</strong>
          {label}
        </div>
      ))}
    </div>
  )
}
const categories = new Map([
  ['All metrics', /.*/],
  ['Consistency', /Completed|Scheduled|Skipped|Partial|training days|sessions/i],
  ['Volume', /sets|repetitions|kg × reps|hours|duration/i],
  ['Exercises', /^Exercise/],
  ['Skills', /Skill|Progression/],
  ['Body', /^Body/],
])
type SectionReport =
  | Report
  | Pick<Report, 'series'>
  | Pick<Report, 'advice'>
  | Pick<Report, 'counts' | 'advice'>
  | Pick<Report, 'meals' | 'series' | 'advice' | 'targets'>
const sections = new Map([
  ['Nutrition', 'nutrition'],
  ['Recommendations', 'recommendations'],
  ['Body', 'body'],
  ['Personal records', 'records'],
  ['Recovery', 'recovery'],
])
function Bests({ report }: { report: Pick<Report, 'series'> }) {
  const best = Object.entries(report.series).filter(([name]) => /^(Exercise|Skill) · /.test(name))
  return (
    <>
      <h3>Personal records in range</h3>
      <p>
        Highest logged value for each movement and metric. The first matching date is shown for
        ties.
      </p>
      {!best.length && <p>No exercise or skill measurements in this range.</p>}
      {best.map(([name, s]) => (
        <div key={name} className="logLine">
          <time>{s.points.find((x) => x[1] === s.best)?.[0]}</time>
          <span>{name}</span>
          <b>Peak {s.best}</b>
          <small>
            {s.first} → {s.current}
          </small>
        </div>
      ))}
    </>
  )
}
export function Insights({
  today,
  view,
  open,
  history,
}: {
  today: string
  view: string
  open: (day: string) => void
  history: (range: string) => React.ReactNode
}) {
  const [start, from] = useState(view === 'Nutrition' ? today : add(today, -29)),
    [end, to] = useState(today)
  const range = 'start=' + start + '&end=' + end
  const [category, select] = useState('All metrics')
  const [kind, filter] = useState('')
  const valid =
    !!start &&
    !!end &&
    start <= end &&
    end <= today &&
    Date.parse(end) - Date.parse(start) <= 366 * 86400000
  const section = sections.get(view)
  const { data: r, error } = useHub<SectionReport>(
    'report?' + range + (section ? '&section=' + section : ''),
    valid && view !== 'Activity',
  )
  const test = categories.get(view === 'Body' ? 'Body' : category)!
  const series =
    r && 'series' in r
      ? Object.fromEntries(Object.entries(r.series).filter(([k]) => test.test(k)))
      : {}
  const nutrition = view === 'Nutrition',
    training = view === 'Analytics'
  return (
    <>
      <div className="hubActions periodTools" role="group" aria-label="Reporting period">
        {[1, 7, 30, 90].map((n) => (
          <button
            key={n}
            aria-pressed={start === add(today, 1 - n) && end === today}
            onClick={() => {
              from(add(today, 1 - n))
              to(today)
            }}
          >
            {n === 1 ? 'Today' : n + 'd'}
          </button>
        ))}
        <details>
          <summary>
            {start || 'From'} – {end || 'Through'} · More dates
          </summary>
          <div className="hubActions">
            {[14, 15, 60, 180, 365].map((n) => (
              <button
                key={n}
                aria-pressed={start === add(today, 1 - n) && end === today}
                onClick={() => {
                  from(add(today, 1 - n))
                  to(today)
                }}
              >
                {n}d
              </button>
            ))}
            {[3, 6, 12].map((n) => (
              <button
                key={n}
                aria-pressed={start === monthStart(today, n) && end === today}
                onClick={() => {
                  from(monthStart(today, n))
                  to(today)
                }}
              >
                {n} months
              </button>
            ))}
            <label>
              From
              <input type="date" value={start} max={end} onChange={(e) => from(e.target.value)} />
            </label>
            <label>
              Through
              <input type="date" value={end} max={today} onChange={(e) => to(e.target.value)} />
            </label>
          </div>
        </details>
        {training && <button onClick={() => window.print()}>Print / Save PDF</button>}
      </div>
      {!valid ? (
        <p role="alert">Choose a valid date range of up to a year ending today or earlier.</p>
      ) : view === 'Activity' ? (
        <>
          <label>
            Entry type
            <select value={kind} onChange={(e) => filter(e.target.value)}>
              <option value="">All entries</option>
              {['workout', 'practice', 'body', 'meal', 'revision'].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          {history(range + (kind ? '&kind=' + kind : ''))}
        </>
      ) : !r ? (
        <p>{error?.message || 'Calculating…'}</p>
      ) : (
        <>
          {view === 'Personal records' && 'series' in r && <Bests report={r} />}
          {view === 'Body' && (
            <>
              <h2>Measurement trends</h2>
              <Charts key={range} report={{ series }} start={start} end={end} />
              <h3>Measurement history</h3>
              {history(range + '&kind=body')}
            </>
          )}
          {view === 'Recovery' && 'counts' in r && (
            <>
              <h3>Recovery in this period</h3>
              <p>
                {r.counts['Recovery days'] || 0} logged recovery entries · {r.counts.Sessions || 0}{' '}
                training sessions
              </p>
              <p>
                {r.advice.Recovery ||
                  'Record how you felt in session notes and compare similar sessions. Sleep is a profile value, not a daily measurement.'}
              </p>
            </>
          )}
          {nutrition && 'meals' in r && <Nutrition report={r} start={start} end={end} />}
          {training && 'calendar' in r && (
            <>
              <h2>Training report</h2>
              <p>
                {start} — {end} · Streak counts completed days, allowing recovery days. Plan
                completion counts fully completed scheduled sessions.
              </p>
              <label>
                Analysis category
                <select value={category} onChange={(e) => select(e.target.value)}>
                  {Array.from(categories.keys()).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <Charts key={range + category} report={{ series }} start={start} end={end} />
              <Breakdown report={r} />
              <details>
                <summary>All training totals</summary>
                <Stats counts={r.counts} />
              </details>
              {r.goals.length > 0 && <h3>Goals</h3>}
              {r.goals.map((g, i) => (
                <p key={i}>
                  {g.name} · {g.current} → {g.target} {g.deadline}
                </p>
              ))}
              <h3>Training calendar</h3>
              <div className="calendar">
                {Array.from(
                  { length: 1 + (Date.parse(end) - Date.parse(start)) / 86400000 },
                  (_, i) => {
                    const day = add(start, i),
                      labels = Reflect.get(r.calendar, day)
                    return (
                      <button key={day} data-logged={!!labels} onClick={() => open(day)}>
                        {day.slice(5)}
                        <small>{labels?.join(' · ') || '—'}</small>
                      </button>
                    )
                  },
                )}
              </div>
              {r.milestones.length > 0 && <h3>Milestones</h3>}
              {r.milestones.map((x, i) => (
                <p key={i}>{x.join(' · ')}</p>
              ))}
              <details>
                <summary>Review personal bests</summary>
                <Bests report={r} />
              </details>
            </>
          )}
          {(training || view === 'Recommendations') && 'advice' in r && (
            <>
              <h3>Recommendations</h3>
              <p>
                Based on your journal from {start} to {end} and your current profile. Revisit this
                range after logging more sessions.
              </p>
              <div className="hubGrid">
                {Object.entries(r.advice).map(([k, v]) => (
                  <article key={k}>
                    <h4>{k}</h4>
                    {v}
                  </article>
                ))}
              </div>
            </>
          )}
          {(nutrition || training) && 'meals' in r && (
            <>
              <details open={nutrition}>
                <summary>Nutrition estimates</summary>
                <Stats
                  counts={Object.values(r.meals).reduce<Record<string, number>>(
                    (totals, meal) => {
                      for (const [key, n] of Object.entries(meal))
                        Reflect.set(
                          totals,
                          key,
                          Number(((Reflect.get(totals, key) || 0) + n).toFixed(1)),
                        )
                      return totals
                    },
                    { 'Logged days': Object.keys(r.meals).length },
                  )}
                />
                <p>Based on entries only. Energy in kcal, water in ml and macros in grams.</p>
                {Object.entries(r.meals).map(([k, v]) => (
                  <p key={k}>
                    {k} ·{' '}
                    {Object.entries(v)
                      .map(([a, b]) => a + ' ' + Number(b.toFixed(1)))
                      .join(' · ')}
                  </p>
                ))}
              </details>
              <h3>{nutrition ? 'Meal and water entries' : 'Activity history'}</h3>
              {history(range + (nutrition ? '&kind=meal' : ''))}
            </>
          )}
        </>
      )}
    </>
  )
}
