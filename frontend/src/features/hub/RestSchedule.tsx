import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, useSite } from '../../services/api'
import { add, days, pathFor, resting, scheduled, type Row } from './model'

export function RestSchedule({ row, today }: { row: Row; today: string }) {
  const [day, select] = useState(row.day > today ? row.day : today)
  const [scope, set] = useState('date')
  const [busy, wait] = useState(false),
    [issue, fail] = useState(''),
    [message, say] = useState('')
  const user = useSite().user!
  const cache = useQueryClient()
  const skill = row.kind === 'skill'
  if (!skill && row.data.end! < today) return null
  async function update(rest: boolean) {
    if (!day || busy) return
    wait(true)
    fail('')
    say('')
    try {
      await api(pathFor('rest', user.id), { id: row.id, version: row.version, day, scope, rest })
      await cache.invalidateQueries({ queryKey: ['hub', user.id] })
      say('Schedule saved. Existing logs are unchanged.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details>
      <summary>Rest schedule · {row.data.name}</summary>
      <p>
        {skill
          ? 'Choose this skill’s rest days independently. The first weekly rule starts a practice calendar. All other weekdays count as practice days until marked for rest.'
          : 'Rest overrides the weekly template. Restore uses its original exercises. Empty weekdays stay free.'}
      </p>
      <fieldset disabled={busy}>
        <label>
          Effective date
          <input
            type="date"
            min={row.day > today ? row.day : today}
            max={row.data.end}
            value={day}
            onChange={(e) => select(e.target.value)}
          />
        </label>
        <label>
          Apply change
          <select value={scope} onChange={(e) => set(e.target.value)}>
            <option value="date">This date only</option>
            <option value="week">Selected date through Sunday</option>
            <option value="weekly">
              Every {day ? days.at((new Date(day).getUTCDay() + 6) % 7) : 'selected weekday'} from
              this date
            </option>
          </select>
        </label>
        <div className="hubActions">
          <button disabled={!day} onClick={() => update(true)}>
            Set rest
          </button>
          <button disabled={!day} onClick={() => update(false)}>
            Restore training
          </button>
        </div>
      </fieldset>
      {issue && <p role="alert">{issue}</p>}
      {message && <p role="status">{message}</p>}
      {day &&
        Array.from({ length: 7 }, (_, i) => add(day, i))
          .filter((d) => !row.data.end || d <= row.data.end)
          .map((d) => (
            <p key={d}>
              {d} · {days.at((new Date(d).getUTCDay() + 6) % 7)} ·{' '}
              {resting(row, d)
                ? 'Rest'
                : skill
                  ? row.data.rests?.some((x) => x.weekday != null && x.start <= d)
                    ? 'Practice'
                    : 'Unscheduled'
                  : scheduled(row, d).length
                    ? 'Training'
                    : 'No session'}
            </p>
          ))}
    </details>
  )
}
