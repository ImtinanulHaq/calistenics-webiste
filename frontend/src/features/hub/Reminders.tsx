import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, useSite } from '../../services/api'
import { useAppearance } from './Appearance'
import { pathFor, useHub } from './model'

type Preference = {
  enabled: boolean
  details: boolean
  time: string
  zone: string
  revision: number
}

export default function Reminders() {
  const { data, error, refetch } = useHub<Preference>('reminders')
  const user = useSite().user!
  const { prefs, change } = useAppearance()
  const cache = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [issue, fail] = useState('')
  const [notice, say] = useState('')
  const [draft, set] = useState<Partial<Preference>>({})
  if (!data)
    return error ? (
      <p role="alert">
        {error.message} <button onClick={() => refetch()}>Retry settings</button>
      </p>
    ) : (
      <p role="status">Checking workout reminders…</p>
    )
  const { zone, time, details } = {
    ...data,
    zone: data.revision ? data.zone : prefs.zone,
    ...draft,
  }
  async function update(enabled?: boolean) {
    if (!data || busy) return
    setBusy(true)
    fail('')
    say('')
    try {
      const saved = await api<Preference>(
        pathFor('reminders', user.id),
        enabled === false
          ? { enabled: false }
          : {
              time,
              details,
              zone,
              revision: data.revision,
              ...(enabled === true ? { enabled: true } : {}),
            },
      )
      cache.setQueryData(['hub', user.id, 'reminders'], saved)
      if (enabled !== false) change({ zone: saved.zone })
      set({})
      say(
        saved.enabled
          ? 'Email reminders enabled at ' + saved.time + ' · ' + saved.zone
          : 'Settings saved. Workout reminders are off.',
      )
      if (saved.zone !== data.zone) await cache.invalidateQueries({ queryKey: ['hub', user.id] })
    } catch (e) {
      fail((e as Error).message + ' Check the saved status before leaving.')
      await refetch()
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset className="reminderSettings" disabled={busy}>
      <legend>Workout reminders</legend>
      <div className="salute">
        <strong>Workout Reminders: {data.enabled ? 'ON' : 'OFF'}</strong>
        <button
          type="button"
          role="switch"
          aria-label="Email workout reminders"
          aria-checked={data.enabled}
          onClick={() => update(!data.enabled)}
        >
          {data.enabled ? 'Turn off' : 'Turn on email reminders'}
        </button>
      </div>
      <p>
        Only after you turn this on, we’ll email {user.email} once on a scheduled day if you have no
        workout log. Partial, pending, skipped and completed logs all count. Rest days are excluded.
      </p>
      <label>
        Reminder time
        <input type="time" value={time} onChange={(e) => set({ ...draft, time: e.target.value })} />
      </label>
      <label>
        Training and reminder time zone
        <select value={zone} onChange={(e) => set({ ...draft, zone: e.target.value })}>
          {Array.from(
            new Set([zone, 'Asia/Karachi', 'UTC', ...(Intl.supportedValuesOf?.('timeZone') || [])]),
          ).map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <p>
        Saved time zones set the training date for this account. Existing entries keep their
        original dates. Late reminders expire at local midnight.
      </p>
      <label>
        <input
          type="checkbox"
          checked={details}
          onChange={(e) => set({ ...draft, details: e.target.checked })}
        />{' '}
        Include exercise and program names in the email
      </label>
      <button type="button" onClick={() => update()}>
        Save reminder preferences
      </button>
      {notice && <p role="status">{notice}</p>}
      {issue && <p role="alert">{issue}</p>}
    </fieldset>
  )
}
