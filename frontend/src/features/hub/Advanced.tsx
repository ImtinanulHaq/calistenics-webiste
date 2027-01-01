import { useState } from 'react'
import { Charts } from './Charts'
import { add, useHub, type Report, type Row } from './model'

type Period = { start: string; end: string }
type Progress = Pick<Report, 'series'> & {
  current: string
  following?: string
  scheduled: number
  fulfilled: number
  stages: { name: string; selected: boolean; practiced: boolean; achieved: boolean }[]
  calendar: Record<string, string>
}
function dates({ start, end }: Period) {
  return Array.from({ length: 1 + (Date.parse(end) - Date.parse(start)) / 86400000 }, (_, i) =>
    add(start, i),
  )
}
function SkillChart({ start, end, id, bucket }: Period & { id: string; bucket: string }) {
  const [expanded, expand] = useState(false)
  const { data, error } = useHub<Progress>(
    'report?section=progression&skill=' +
      id +
      '&bucket=' +
      bucket +
      '&start=' +
      start +
      '&end=' +
      end,
  )
  if (!data) return <p role="status">{error?.message || 'Reading practice history…'}</p>
  const { stages, calendar } = data
  const achieved = stages.filter((x) => x.achieved).length
  const states = Object.values(calendar)

  return (
    <article>
      <h4>Now · {data.current}</h4>
      <p>Next on current ladder · {data.following || 'No next step defined'}</p>
      {stages.length > 0 ? (
        <>
          <progress aria-label="Self-reported milestones" max={stages.length} value={achieved} />
          <p>
            {achieved} of {stages.length} milestones marked achieved through {end} (
            {Math.round((100 * achieved) / stages.length)}%)
          </p>
          <details>
            <summary>
              {stages.filter((s) => s.selected).length} unlocked ·{' '}
              {stages.filter((s) => s.practiced).length} practiced
            </summary>
            <p>
              Unlocked means selected as a stage in your profile to date. Practice and self-reported
              achievements use logs through the range end. Mastery is not assessed.
            </p>
            {stages.map((s) => (
              <p key={s.name}>
                {s.name} ·{' '}
                {[s.selected && 'Unlocked', s.practiced && 'Practiced', s.achieved && 'Achieved']
                  .filter(Boolean)
                  .join(' · ') || 'No milestone'}
              </p>
            ))}
          </details>
        </>
      ) : (
        <p>Add a progression ladder to track milestones.</p>
      )}
      <Charts report={data} start={start} end={end} />
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>
          Practice calendar · {states.filter((x) => x.startsWith('Practiced')).length} days logged ·{' '}
          {states.filter((x) => x === 'Missed').length} missed
        </summary>
        <p>
          Only days after a weekly schedule starts can be missed. Practice on rest days is
          preserved.
        </p>
        {data.scheduled > 0 && (
          <p>
            {data.fulfilled} of {data.scheduled} past practice days logged (
            {Math.round((100 * data.fulfilled) / data.scheduled)}%). Today's session is excluded.
          </p>
        )}
        {expanded &&
          dates({ start, end }).map((d) => (
            <p key={d}>
              {d} · {Reflect.get(calendar, d) || 'Unscheduled'}
            </p>
          ))}
      </details>
    </article>
  )
}
function Skills({ start, end, tracks }: Period & { tracks: Row[] }) {
  const [first, pick] = useState(tracks[0]?.id || ''),
    [second, compare] = useState(''),
    [bucket, group] = useState('day')
  if (!tracks.length) return <p>Track a skill in Skills to see its practice history.</p>
  return (
    <>
      <label>
        Group observations by
        <select value={bucket} onChange={(e) => group(e.target.value)}>
          <option value="day">Day</option>
          <option value="week">Week</option>
          <option value="month">Month</option>
        </select>
      </label>
      <p>Best logged result per interval and stage. Each chart has its own scale and units.</p>
      <div className="hubGrid">
        {[first, second].map((id, i) => (
          <div key={i}>
            <label>
              {i ? 'Compare another skill' : 'Tracked skill'}
              <select
                value={id}
                onChange={(e) => {
                  if (i) compare(e.target.value)
                  else {
                    pick(e.target.value)
                    if (second === e.target.value) compare('')
                  }
                }}
              >
                {i === 1 && <option value="">No comparison</option>}
                {tracks
                  .filter((t) => !i || t.id !== first)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.data.name}
                    </option>
                  ))}
              </select>
            </label>
            {id && <SkillChart key={id} {...{ id, start, end, bucket }} />}
          </div>
        ))}
      </div>
    </>
  )
}

function Previous({ start, end, now }: Period & { now: Report['comparison'] }) {
  const prevEnd = add(start, -1),
    prevStart = add(prevEnd, (Date.parse(start) - Date.parse(end)) / 86400000)
  const { data, error } = useHub<Pick<Report, 'comparison'>>(
    'report?section=compare&start=' + prevStart + '&end=' + prevEnd,
  )
  if (!data) return <p role="status">{error?.message || 'Comparing periods…'}</p>
  const prior = data.comparison
  const signed = (v: number) => (v > 0 ? '+' : '') + Number(v.toFixed(2))
  return (
    <>
      <p>
        Previous · {prevStart} – {prevEnd}
        <br />
        Current · {start} – {end}
      </p>
      <p>
        Compare logged totals and period peaks. A dash means no comparable value. Percent change
        needs a nonzero baseline.
      </p>
      <div className="deltaTable">
        <table>
          <thead>
            <tr>
              {['Metric', 'Previous', 'Current', 'Change', '%'].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(new Set([...Object.keys(now), ...Object.keys(prior)])).map((k) => {
              const a = Reflect.get(prior, k),
                b = Reflect.get(now, k)
              return (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{a ?? '—'}</td>
                  <td>{b ?? '—'}</td>
                  <td>{a != null && b != null ? signed(b - a) : '—'}</td>
                  <td>{a && b != null ? signed(((b - a) * 100) / a) + '%' : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Advanced({
  start,
  end,
  tracks,
  r,
  open,
}: Period & { tracks: Row[]; r?: Report; open: (d: string) => void }) {
  const [skills, show] = useState(false),
    [compare, set] = useState(false),
    [heat, displayHeat] = useState(false)
  const c = r?.counts
  const weekly = r?.series['Weekly · sessions']
  return (
    <>
      <details onToggle={(e) => show(e.currentTarget.open)}>
        <summary>Skill progress and comparison</summary>
        {skills && <Skills {...{ start, end, tracks }} />}
      </details>
      <details onToggle={(e) => set(e.currentTarget.open)}>
        <summary>Compare with preceding period</summary>
        {compare && r && <Previous {...{ start, end }} now={r.comparison} />}
      </details>
      <details>
        <summary>Exercise frequency · {r?.frequency.length ?? '…'} movements</summary>
        {r && (
          <>
            <p>
              Sessions with recorded work, including substitutions. Totals use available
              measurements only. Variations are ranked separately.
            </p>
            {!r.frequency.length && <p>Record exercises to start your ranking.</p>}
            {r.frequency.map((x, i) => (
              <div key={x.key} className="rank">
                <strong>
                  {i + 1}. {x.name} · {x.sessions} sessions
                </strong>
                <progress aria-label={x.name} value={x.sessions} max={r.frequency[0].sessions} />
                <small>
                  {x.sets ?? '—'} sets · {x.reps ?? '—'} reps · {x.volume ?? '—'} added kg × reps
                </small>
              </div>
            ))}
          </>
        )}
      </details>
      <details onToggle={(e) => displayHeat(e.currentTarget.open)}>
        <summary>Workout consistency · {c?.['Training days'] ?? '…'} complete days</summary>
        {r && c && (
          <>
            <p>
              Streak at range end · {c.Streak} days · Longest · {c['Longest streak']} days ·{' '}
              {c['Sessions per week'] ?? '—'} sessions per week
            </p>
            <p>
              A completed day adds one. Partial, skipped or missed days and past pending sessions
              reset the streak. Rest and unscheduled days leave it unchanged.
            </p>
            {weekly && (
              <Charts
                report={{ series: { 'Weekly · sessions': weekly } }}
                start={start}
                end={end}
              />
            )}
            <p>
              C completed · P partial · M missed · R rest · S skipped · D due · W pending · –
              unscheduled
            </p>
            {heat && (
              <div className="heat">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <small key={d}>{d}</small>
                ))}
                {Array.from({ length: (new Date(start).getUTCDay() + 6) % 7 }, (_, i) => (
                  <span key={i} />
                ))}
                {dates({ start, end }).map((day) => {
                  const labels: string[] = Reflect.get(r.calendar, day) || []
                  const states = labels.map((s) => s.replace(/^Custom · /, ''))
                  const state =
                    ['Completed', 'Partial', 'Missed', 'Skipped', 'Pending', 'Due', 'Rest'].find(
                      (s) => states.includes(s),
                    ) || 'Unscheduled'
                  const title =
                    day + ' · ' + state + (labels.length ? ' · ' + labels.join(' · ') : '')
                  return (
                    <button
                      key={day}
                      onClick={() => open(day)}
                      aria-label={title}
                      title={title}
                      data-state={state}
                    >
                      {day.slice(5)}
                      <br />
                      {state === 'Unscheduled' ? '–' : state === 'Pending' ? 'W' : state[0]}
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}
      </details>
    </>
  )
}
