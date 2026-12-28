import { add, type Report } from './model'
import { Charts } from './Charts'

function Bars({ values }: { values: Record<string, number> }) {
  const max = Math.max(...Object.values(values), 1)
  return (
    <>
      {Object.entries(values).map(([k, v]) => (
        <label key={k}>
          {k} · {v} sessions
          <progress title={k + ' · ' + v + ' sessions'} max={max} value={v} />
        </label>
      ))}
    </>
  )
}
export function Breakdown({ report: r }: { report: Report }) {
  const c = r.counts,
    done = c.Completed || 0,
    partial = c.Partial || 0,
    skip = c.Skipped || 0,
    total = done + partial + skip
  const label = done + ' completed · ' + partial + ' partial · ' + skip + ' skipped'
  return (
    <>
      <div className="hubGrid">
        {total > 0 && (
          <article>
            <h3>Workout outcomes</h3>
            <div
              className="ring"
              role="img"
              aria-label={label}
              title={label}
              style={{
                background:
                  'radial-gradient(closest-side,var(--surface) 70%,transparent 71%),conic-gradient(var(--gold) ' +
                  (done * 100) / total +
                  '%,#92cdbd 0 ' +
                  ((done + partial) * 100) / total +
                  '%,#8793a2 0)',
              }}
            >
              {total}
            </div>
            <p>{label}</p>
            <small>Gold · complete / Mint · partial / Grey · skipped</small>
          </article>
        )}
        {Object.keys(r.distribution).length > 0 && (
          <article>
            <h3>Training type</h3>
            <Bars values={r.distribution} />
            <small>First performed category per session</small>
          </article>
        )}
        <article>
          <h3>What changed</h3>
          {r.insights.slice(0, 4).map((x) => (
            <p key={x}>{x}</p>
          ))}
          {r.insights.length > 4 && (
            <details>
              <summary>All changes</summary>
              {r.insights.slice(4).map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          )}
          {!r.insights.some((x) => x.includes('→')) && (
            <p>Repeat the same exercise, skill variation or measurement to see a comparison.</p>
          )}
        </article>
      </div>
      <h3>Program comparison</h3>
      {!r.programs.length && <p>No programs overlap this range.</p>}
      {r.programs.map((p) => (
        <article key={p.id}>
          <strong>
            {p.name} · {p.status}
          </strong>
          <p>
            {p.start} – {p.end} · {p.duration} calendar days
          </p>
          {p.rate != null && (
            <label>
              Scheduled completion · {p.rate}%
              <progress max="100" title={p.rate + '%'} value={p.rate} />
            </label>
          )}
          <p>{p.summary}</p>
          <p>
            {p.completed} completed · {p.partial} partial · {p.skipped} skipped ·{' '}
            {p.hours == null ? 'Duration unrecorded' : p.hours + ' h recorded'}
          </p>
          {!!p.changes.length && (
            <details>
              <summary>Exercise changes</summary>
              {p.changes.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          )}
          {!!p.related.length && (
            <details>
              <summary>Body and skill changes on active dates</summary>
              <small>These logs may overlap other programs. They do not establish cause.</small>
              {p.related.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          )}
        </article>
      ))}
    </>
  )
}
export function SkillWeek({ id, today, report }: { id: string; today: string; report: Report }) {
  const monday = add(today, -((new Date(today).getUTCDay() + 6) % 7))
  const weeks = Reflect.get(report.weeklySkills, id) || {}
  const days = Reflect.get(report.practices, id) || []
  return (
    <>
      {[monday, add(monday, -7)].map((key, i) => {
        const counts = Reflect.get(weeks, key)
        return (
          <div key={key}>
            <strong>
              {i ? 'Previous week' : 'This week so far'} · {counts?.sessions || 0} practices
            </strong>
            {counts && (
              <p>
                {Object.entries(counts)
                  .filter(([k]) => k !== 'sessions')
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · ')}
              </p>
            )}
          </div>
        )
      })}
      {days.length > 0 && (
        <details>
          <summary>Daily practice · last 30 days</summary>
          {days.map(([day, name, s, n, form], i) => (
            <p key={i}>
              {day} · {name} {s != null ? s + ' s' : ''} {n != null ? n + ' reps' : ''} · {form}
            </p>
          ))}
        </details>
      )}
      <small>
        Only explicit totals count toward weekly hold time. See Analytics for longer trends.
      </small>
    </>
  )
}
export function Nutrition({
  report: r,
  start,
  end,
}: {
  report: Report
  start: string
  end: string
}) {
  const series = Object.fromEntries(
    Object.entries(r.series).filter(([key]) => key.includes('ntake · ')),
  )
  const logged = Reflect.get(r.meals, end)
  return (
    <>
      <h2>Daily intake · {end}</h2>
      {!logged ? (
        <p>No nutrient amounts recorded for this day. Add a meal or change the Through date.</p>
      ) : (
        <div className="hubGrid">
          {Object.entries(logged).map(([k, v]) => {
            const target = Reflect.get(r.targets, k),
              unit = k === 'water' ? 'ml' : k === 'calories' ? 'kcal' : 'g'
            return (
              <article key={k}>
                <strong>
                  {k} · {+v.toFixed(2)} {unit}
                </strong>
                {!!target && (
                  <label>
                    Goal {target} {unit} · {Math.round((v * 100) / target)}%
                    <progress max={target} value={Math.min(v, target)} />
                  </label>
                )}
              </article>
            )
          })}
        </div>
      )}
      <p>{r.advice.Nutrition}</p>
      <small>
        Optional daily targets are in Profile → Edit assessment & goals → Recovery & privacy.
        Missing meals can make totals misleading.
      </small>
      {Object.keys(series).length > 0 && (
        <Charts key={start + end} report={{ ...r, series }} start={start} end={end} />
      )}
    </>
  )
}
