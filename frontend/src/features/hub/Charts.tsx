import { useState } from 'react'
import type { Report } from './model'

export function Charts({
  report,
  start,
  end,
}: {
  report: Pick<Report, 'series'>
  start: string
  end: string
}) {
  const [choice, pick] = useState('')
  const entries = Object.entries(report.series)
  const selected =
    entries.find(([k]) => k === choice) ||
    entries.find(([k]) => k === 'Daily · Completed') ||
    entries[0]
  if (!selected)
    return (
      <article>
        No measurements in this range. Log a session, practice or measurement to see trends.
      </article>
    )
  const [name, series] = selected
  return (
    <article className="chart">
      <label>
        Performance metric
        <select value={name} onChange={(e) => pick(e.target.value)}>
          {entries.map(([k]) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <Plot key={name + start + end} {...{ start, end, name, series }} />
    </article>
  )
}
function Plot({
  start,
  end,
  name,
  series: s,
}: {
  start: string
  end: string
  name: string
  series: Report['series'][string]
}) {
  const [index, focus] = useState(s.points.length - 1)
  const length = s.points.length
  const at = Math.min(index, length - 1)
  const [date, value] = s.points.at(at)!
  const max = s.best || 1
  const x = (date: string) =>
    start === end
      ? 300
      : 48 + (521 * (Date.parse(date) - Date.parse(start))) / (Date.parse(end) - Date.parse(start))
  const y = (n: number) => 177 - (151 * n) / max
  const bars = /^(Weekly|Monthly|Daily)/.test(name)
  const area = name.startsWith('Intake')
  const points = s.points.map(([d, n]) => [x(d), y(n)].join(',')).join(' ')
  return (
    <>
      <h3>
        {name}
        {/^Body · (height|chest|waist)$/.test(name) ? ' (cm)' : name === 'Body · fat' ? ' (%)' : ''}
      </h3>
      <small>
        {start} – {end}
      </small>
      <div className="hubActions">
        <strong>
          {s.first} → {s.current}
        </strong>
        <span>Peak {s.best}</span>
        {length > 1 && <span>Previous {s.points.at(-2)?.[1]}</span>}
        {s.change != null && length > 1 && <span>Change {s.change}%</span>}
      </div>
      <output aria-live="polite">
        {date} · {value} · {name}
      </output>
      <svg
        viewBox="0 0 600 214"
        role="img"
        aria-label={name + ' from ' + start + ' to ' + end}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect(),
            pos = ((e.clientX - box.left) * 600) / box.width
          let nearest = 0,
            distance = Infinity
          s.points.forEach(([date], i) => {
            const d = Math.abs(x(date) - pos)
            if (d < distance) {
              nearest = i
              distance = d
            }
          })
          focus(nearest)
        }}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1="48" x2="570" y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" />
            <text x="42" y={y(max * f) + 5} textAnchor="end">
              {Number((max * f).toFixed(2))}
            </text>
          </g>
        ))}
        <text x="48" y="204">
          {start}
        </text>
        <text x="570" textAnchor="end" y="204">
          {end}
        </text>
        {area && length > 1 && (
          <polygon
            points={[x(s.points[0][0]) + ',177', points, x(s.points.at(-1)![0]) + ',177'].join(' ')}
            fill="var(--gold)"
            opacity=".14"
          />
        )}
        {bars ? (
          s.points.map(([d, n], i) => (
            <rect
              key={i}
              x={x(d) - Math.min(9, 200 / length)}
              width={Math.min(18, 400 / length)}
              height={177 - y(n)}
              y={y(n)}
              fill="var(--gold)"
              opacity=".65"
            >
              <title>
                {d} · {n} · {name}
              </title>
            </rect>
          ))
        ) : (
          <polyline points={points} stroke="var(--gold)" strokeWidth="2.5" fill="none" />
        )}
        {s.points.map(([d, n], i) => (
          <circle
            key={i}
            cx={x(d)}
            cy={y(n)}
            r={at === i ? 6 : 3}
            fill={i === at ? 'var(--text)' : 'var(--gold)'}
          >
            <title>
              {d} · {n}
            </title>
          </circle>
        ))}
      </svg>
      {length > 1 && (
        <input
          type="range"
          aria-label="Inspect observation"
          min={0}
          max={length - 1}
          value={at}
          onChange={(e) => focus(+e.target.value)}
        />
      )}
      <small>
        Markers show logged observations only. Gaps have no entry. Weekly and monthly labels mark
        the start of each period in this range.
      </small>
      <details>
        <summary>View data</summary>
        {s.points.map(([d, n], i) => (
          <p key={i}>
            {d} · {n}
          </p>
        ))}
      </details>
    </>
  )
}
