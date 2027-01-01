import { useEffect, useRef, useState, type PointerEvent } from 'react'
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
  const plot = useRef<SVGSVGElement>(null)
  const [width, resize] = useState(480)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) resize(entry.contentRect.width)
    })
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])
  const previous = at > 0 ? s.points.at(at - 1) : undefined
  const delta = previous ? Number((value - previous[1]).toFixed(3)) : null
  const unit = /^Body · (height|chest|waist)$/.test(name)
    ? ' (cm)'
    : name === 'Body · fat'
      ? ' (%)'
      : ''
  const max = s.best || 1
  const span = Date.parse(end) - Date.parse(start)
  const x = (date: string) =>
    span ? 12 + ((width - 24) * (Date.parse(date) - Date.parse(start))) / span : width / 2
  const y = (n: number) => 188 - (172 * n) / max
  const coords = s.points.map(([d, n]) => [x(d), y(n)])
  const spacing = coords.reduce((gap, [px], i) => {
    const last = coords.at(i - 1)
    return i && last && last[0] < px ? Math.min(gap, px - last[0]) : gap
  }, 32)
  const barWidth = Math.min(20, spacing * 0.72)
  function inspect(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) * width) / box.width
    const py = ((e.clientY - box.top) * 204) / box.height
    let nearest = 0,
      distance = Infinity,
      vertical = Infinity
    coords.forEach(([cx, cy], i) => {
      const dx = Math.abs(cx - px),
        dy = Math.abs(cy - py)
      if (dx < distance || (dx === distance && dy < vertical)) {
        nearest = i
        distance = dx
        vertical = dy
      }
    })
    focus(nearest)
  }
  const bars = /^(Weekly|Monthly|Daily)/.test(name)
  const area = name.startsWith('Intake')
  const points = coords.map((pair) => pair.join(',')).join(' ')
  return (
    <>
      <h3>
        {name}
        {unit}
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
      <output aria-live="polite" className="plotReading">
        <span>
          {name}
          {unit}
        </span>
        <b>
          {date} · {value}
        </b>
        <span>
          {previous ? (
            <>
              Prior {previous[1]} · Δ {delta! > 0 ? '+' : ''}
              {delta}
            </>
          ) : (
            'First observation'
          )}
        </span>
      </output>
      <div className="plotFrame">
        <div className="plotScale" aria-hidden="true">
          {[max, max / 2, 0].map((n) => (
            <span key={n}>{Number(n.toPrecision(5))}</span>
          ))}
        </div>
        <svg
          ref={plot}
          viewBox={'0 0 ' + width + ' 204'}
          preserveAspectRatio="none"
          role="img"
          aria-label={name + unit + ' from ' + start + ' to ' + end}
          onPointerMove={inspect}
          onPointerDown={inspect}
        >
          {[16, 102, 188].map((py) => (
            <line key={py} x1={0} x2={width} y1={py} y2={py} stroke="var(--line)" />
          ))}
          {area && length > 1 && (
            <polygon
              points={x(s.points[0][0]) + ',188 ' + points + ' ' + x(s.points.at(-1)![0]) + ',188'}
              fill="var(--gold)"
              opacity=".14"
            />
          )}
          {bars ? (
            coords.map(([cx, cy], i) => (
              <rect
                key={i}
                x={cx - barWidth / 2}
                width={barWidth}
                y={cy}
                height={188 - cy}
                rx={Math.min(3, barWidth / 3)}
                fill="var(--gold)"
                opacity={i === at ? 1 : 0.64}
              />
            ))
          ) : (
            <polyline points={points} stroke="var(--gold)" strokeWidth="2.5" fill="none" />
          )}
          {spacing >= 8 &&
            coords.map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="3" fill="var(--gold)" />
            ))}
          <line
            x1={x(date)}
            x2={x(date)}
            y1="8"
            y2="192"
            stroke="var(--text)"
            strokeDasharray="3 4"
            opacity=".55"
          />
          <circle
            cx={x(date)}
            cy={y(value)}
            r="5"
            fill="var(--text)"
            stroke="var(--panel)"
            strokeWidth="2"
          />
        </svg>
        <div className="plotDates">
          <time>{start}</time>
          {start !== end && <time>{end}</time>}
        </div>
      </div>
      {length > 1 && (
        <input
          type="range"
          aria-label="Inspect observation"
          aria-valuetext={date + ' · ' + value + ' · ' + name + unit}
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
