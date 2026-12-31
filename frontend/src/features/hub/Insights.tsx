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
  const { data: r, error } = useHub<Report>('report?' + range)
  const nutrition = view === 'Nutrition',
    training = view === 'Analytics'
  return (
    <>
      <div className="hubActions">
        {[1, 7, 14, 15, 30, 60, 90, 180, 365].map((n) => (
          <button
            key={n}
            onClick={() => {
              from(add(today, 1 - n))
              to(today)
            }}
          >
            {n === 1 ? 'Today' : n + 'd'}
          </button>
        ))}
        {[3, 6, 12].map((n) => (
          <button
            key={n}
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
        {training && <button onClick={() => window.print()}>Print / Save PDF</button>}
      </div>
      {!r ? (
        <p>{error?.message || 'Calculating…'}</p>
      ) : (
        <>
          {nutrition && <Nutrition report={r} start={start} end={end} />}
          {training && (
            <>
              <h2>Training report</h2>
              <p>
                {start} — {end} · Streak counts completed days, allowing recovery days. Plan
                completion counts fully completed scheduled sessions.
              </p>
              <Charts key={range} report={r} start={start} end={end} />
              <Breakdown report={r} />
              <Stats counts={r.counts} />
              <h3>Goals</h3>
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
              <h3>Milestones</h3>
              {r.milestones.map((x, i) => (
                <p key={i}>{x.join(' · ')}</p>
              ))}
              <h3>Personal records in range</h3>
              <div className="hubGrid">
                {Object.entries(r.series)
                  .filter(([k]) => /^(Skill|Exercise)/.test(k))
                  .map(([name, s]) => (
                    <article key={name}>
                      <strong>{name}</strong>
                      <p>
                        {s.first} → {s.current} · Peak {s.best}
                      </p>
                    </article>
                  ))}
              </div>
            </>
          )}
          {!nutrition && (
            <>
              <h3>Recommendations</h3>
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
          {(nutrition || training) && (
            <>
              <h3>Nutrition estimates</h3>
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
              {history(range + (nutrition ? '&kind=meal' : ''))}
            </>
          )}
        </>
      )}
    </>
  )
}
