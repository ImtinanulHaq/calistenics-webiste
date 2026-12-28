import { useState } from 'react'
import { monthStart, add, useHub, type Report, type Row } from './model'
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
export function History({
  range,
  edit,
  remove,
  records,
}: {
  range: string
  edit: (r: Row) => void
  remove: (id: string) => void
  records: Row[]
}) {
  const [page, set] = useState(0)
  const { data, error } = useHub<Row[]>('history?' + range + '&page=' + page)
  if (!data) return <p>{error?.message || 'Reading journal…'}</p>
  return (
    <>
      {!data.length && <p>No more entries for these dates.</p>}
      {data.map((r) => (
        <details key={r.id}>
          <summary>
            {r.day} · {r.kind} · {r.data.name || records.find((x) => x.id === r.parent)?.data.name}{' '}
            {r.data.stage}
          </summary>
          {Object.entries(r.data).map(([key, value]) =>
            Array.isArray(value) ? (
              value.map((x, i) => (
                <p key={i}>
                  {Object.entries(x)
                    .map(([k, v]) => k + ' ' + v)
                    .join(' · ')}
                </p>
              ))
            ) : (
              <p key={key}>
                {key} · {String(value)}
              </p>
            ),
          )}
          {r.kind !== 'revision' && (
            <>
              <button onClick={() => edit(r)}>Edit entry</button>{' '}
              <button onClick={() => remove(r.id)}>Delete entry</button>
            </>
          )}
        </details>
      ))}
      {page > 0 && <button onClick={() => set(page - 1)}>Previous</button>}
      {data.length === 40 && <button onClick={() => set(page + 1)}>More entries</button>}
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
  const [start, from] = useState(add(today, -29)),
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
          {training && (
            <>
              <h2>Training report</h2>
              <p>
                {start} — {end} · Streak counts completed days, allowing recovery days. Plan
                completion counts fully completed scheduled sessions.
              </p>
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
              <h3>Progress & personal records</h3>
              <p>
                Compare the first and latest entries in this period. Peaks are logged maximums. Each
                point represents one observation.
              </p>
              <div className="hubGrid">
                {Object.entries(r.series).map(([name, s]) => {
                  const low = Math.min(...s.points.map((p) => p[1]))
                  return (
                    <article key={name}>
                      <h4>{name}</h4>
                      <strong>
                        {s.first} → {s.current} {s.change !== null && ' · ' + s.change + '%'}
                      </strong>
                      <p>
                        Peak {s.best} · {s.points.find((p) => p[1] === s.best)?.[0]}
                      </p>
                      {s.points.length > 1 && (
                        <svg viewBox="0 0 300 74" aria-label={name + ' trend'} role="img">
                          <polyline
                            points={s.points
                              .map((p, i) =>
                                [
                                  3 + (294 * i) / (s.points.length - 1),
                                  70 - (64 * (p[1] - low)) / (s.best - low || 1),
                                ].join(','),
                              )
                              .join(' ')}
                            stroke="currentColor"
                            strokeWidth="3"
                            fill="none"
                          />
                        </svg>
                      )}
                      <details>
                        <summary>View data</summary>
                        {s.points.map(([date, n], i) => (
                          <p key={i}>
                            {date} · {n}
                          </p>
                        ))}
                      </details>
                    </article>
                  )
                })}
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
