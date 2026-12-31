import { useState } from 'react'
import { useSite } from '../../services/api'
import { useAccess } from './Portal'
import { add, useHub, type Row, type Report, type Data } from './model'

type Lifetime = {
  body: Record<string, [number, string]>
  streak: number
  completed: number
  hours: number | null
  activity: string[][]
  peaks: [string, string, string, number, string][]
}
const units = new Map([
  ['kg', 'Weight (kg)'],
  ['height', 'Height (cm)'],
  ['waist', 'Waist (cm)'],
  ['chest', 'Chest (cm)'],
  ['fat', 'Body fat %'],
])
function Details({ data }: { data: Record<string, unknown> }) {
  const entries = Object.entries(data).filter(([, v]) => v != null && v !== '')
  return entries.length ? (
    <dl>
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt>{units.get(k) || k.replaceAll('_', ' ')}</dt>
          <dd>{String(v)}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>Nothing recorded yet.</p>
  )
}
function Goals({ data }: { data?: Data }) {
  return (
    <>
      {data?.goals?.length ? (
        data.goals.map((g, i) => (
          <p key={i}>
            <b>{g.name}</b> · {g.priority} priority
            <br />
            {g.current} {g.target && ' → ' + g.target} {g.deadline}
          </p>
        ))
      ) : (
        <p>Add goals from your training assessment.</p>
      )}
    </>
  )
}
function Current({ records, today }: { records: Row[]; today: string }) {
  const plans = records.filter(
    (r) =>
      r.kind === 'plan' && r.data.status === 'Active' && r.day <= today && r.data.end! >= today,
  )
  return (
    <>
      {plans.length ? (
        plans.map((p) => (
          <p key={p.id}>
            <b>{p.data.name}</b>
            <br />
            {p.day} — {p.data.end}
          </p>
        ))
      ) : (
        <p>Choose or build a program to schedule your next session.</p>
      )}
    </>
  )
}
function Skills({ records, stats }: { records: Row[]; stats?: Lifetime }) {
  const tracks = records.filter((r) => r.kind === 'skill')
  return (
    <>
      {tracks.length ? (
        tracks.map((s) => (
          <div key={s.id}>
            <p>
              <b>{s.data.name}</b> · {s.data.stage} {s.data.target && ' → ' + s.data.target}
            </p>
            <small>
              {s.data.mode} {s.data.baseline != null && ' · Start ' + s.data.baseline}{' '}
              {s.data.aim != null && ' · Target ' + s.data.aim} {s.data.deadline}
            </small>
            {stats?.peaks
              .filter((row) => row[0] === s.id)
              .map(([, stage, key, v, day]) => (
                <p key={stage + key}>
                  Best {stage} · {v} {key} · {day}
                </p>
              ))}
          </div>
        ))
      ) : (
        <p>Track your first skill to see progress here.</p>
      )}
    </>
  )
}
type Snapshot = Pick<Report, 'calendar' | 'counts' | 'advice'> & {
  highlights: { name: string; date: string; best: number }[]
}
export function Dashboard({ records, today }: { records: Row[]; today: string }) {
  const start = add(today, -((new Date(today).getUTCDay() + 6) % 7))
  const week = useHub<Snapshot>('dashboard')
  const { data: life, error } = useHub<Lifetime>('overview')
  const p = records.find((x) => x.kind === 'profile')?.data
  const counts = week.data?.counts
  const highlights = week.data?.highlights || []
  return (
    <>
      {(error || week.error) && <p role="alert">{error?.message || week.error?.message}</p>}
      <div className="numbers">
        <div>
          Week to date<strong>{counts ? counts.Completed || 0 : '…'}</strong>workouts completed
        </div>
        <div>
          All time<strong>{life?.completed ?? '…'}</strong>completed
        </div>
        <div>
          Training hours<strong>{life?.hours ?? '—'}</strong>logged duration
        </div>
        <div>
          Streak<strong>{life?.streak ?? '—'}</strong>completed training days
        </div>
        <div>
          Weight<strong>{life?.body.kg?.[0] ?? '—'}</strong>kg · latest entry
        </div>
      </div>
      <div className="hubGrid">
        <article>
          <h3>This week</h3>
          <div className="week">
            {'MTWTFSS'.split('').map((letter, i) => {
              const day = add(start, i),
                events = week.data && Reflect.get(week.data.calendar, day)
              return (
                <span
                  key={day}
                  title={day + ' · ' + (events?.join(', ') || 'No log')}
                  data-active={events?.some((x) => x.endsWith('Completed'))}
                >
                  {letter}
                </span>
              )
            })}
          </div>
          <p>
            {week.isLoading
              ? 'Reading this week’s schedule…'
              : counts?.Scheduled
                ? (counts['Plan completions'] || 0) +
                  ' of ' +
                  counts.Scheduled +
                  ' scheduled sessions completed'
                : 'No scheduled workouts so far this week.'}
          </p>
        </article>
        <article>
          <h3>Current program</h3>
          <Current {...{ records, today }} />
        </article>
        <article>
          <h3>Next steps</h3>
          {week.data?.advice.Training || (week.isLoading && 'Reviewing your sessions…')}
        </article>
        <article>
          <h3>Active goals</h3>
          <Goals data={p} />
        </article>
        <article>
          <h3>Skills in progress</h3>
          <Skills records={records} stats={life} />
        </article>
        <article>
          <h3>Recovery</h3>
          {p?.sleep != null && <p>{p.sleep} hours of sleep</p>}
          {week.data?.advice.Recovery ||
            (week.isLoading
              ? 'Checking recovery…'
              : 'Log sleep or recovery notes in your profile.')}
        </article>
        <article>
          <h3>Recent activity</h3>
          {!life
            ? '—'
            : life.activity.length
              ? life.activity.map(([d, n], i) => (
                  <p key={i}>
                    {d} · {n}
                  </p>
                ))
              : 'Your sessions and skill practice will appear here.'}
        </article>
        <article>
          <h3>30-day records</h3>
          {!week.data
            ? '—'
            : highlights.length
              ? highlights.map((h) => (
                  <p key={h.name}>
                    {h.name} · <b>{h.best}</b>
                    <br />
                    {h.date}
                  </p>
                ))
              : 'Log reps or holds to compare your best efforts.'}
        </article>
      </div>
    </>
  )
}
export function Profile({ records, today }: { records: Row[]; today: string }) {
  const { user } = useSite()
  const p = records.find((r) => r.kind === 'profile')?.data
  const { data: life, error } = useHub<Lifetime>('overview')
  const { avatar, assessment, goals, ai, ...info } = p || {}
  const {
    gender,
    country,
    city,
    sleep,
    limitations,
    activity,
    recovery,
    target_weight,
    ...training
  } = info
  return (
    <>
      {error && <p role="alert">{error.message}</p>}
      <div className="hubGrid">
        <article>
          <h3>Personal</h3>
          {avatar && (
            <img width="84" height="84" alt="Profile" src={'data:image/webp;base64,' + avatar} />
          )}
          <Details
            data={{
              name: user?.name,
              email: user?.email,
              age: user?.age,
              gender,
              country,
              city,
              joined: user?.created?.slice(0, 10),
            }}
          />
        </article>
        <article>
          <h3>Physical measurements</h3>
          <Details
            data={Object.fromEntries(
              Object.entries(life?.body || {}).map(([k, [v, d]]) => [k, v + ' · ' + d]),
            )}
          />
          {target_weight != null && (
            <p>
              Target {target_weight} kg{' '}
              {life?.body.kg &&
                ' · ' + Math.abs(target_weight - life.body.kg[0]).toFixed(1) + ' kg away'}
            </p>
          )}
          <p>Open Body to add or review dated measurements.</p>
        </article>
        <article>
          <h3>Training</h3>
          <Details data={training} />
          <Current {...{ records, today }} />
        </article>
        <article>
          <h3>Strength assessment</h3>
          <Details data={assessment || {}} />
        </article>
        <article>
          <h3>Calisthenics skills</h3>
          <Skills records={records} stats={life} />
        </article>
        <article>
          <h3>Goals</h3>
          <Goals data={{ goals }} />
        </article>
        <article>
          <h3>Recovery</h3>
          <Details data={{ sleep, activity, limitations, recovery }} />
        </article>
        <article>
          <h3>Privacy</h3>
          <p>
            AI sharing {ai ? 'enabled' : 'off'}. This browser stays signed in for up to 30 days
            without renewal, with a 180-day maximum.
          </p>
        </article>
      </div>
      <Security />
    </>
  )
}
function Security() {
  const { user } = useSite(),
    access = useAccess()
  const [mode, set] = useState('personal'),
    [msg, say] = useState(''),
    [busy, wait] = useState(false)
  return (
    <details>
      <summary>Account settings & trusted sessions</summary>
      <Devices />
      <form
        key={mode}
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (
            ['revoke', 'delete'].includes(mode) &&
            !confirm(
              mode === 'delete'
                ? 'Permanently delete your member account, event registrations and training history?'
                : 'End all sessions for this member account?',
            )
          )
            return
          wait(true)
          say('')
          try {
            await access(mode, Object.fromEntries(new FormData(form)))
            if (mode === 'email') {
              set('verify')
              say('Check your new inbox for the verification code.')
            } else {
              say('Saved.')
              form.reset()
            }
          } catch (e) {
            say((e as Error).message)
          } finally {
            wait(false)
          }
        }}
      >
        <label>
          Action
          <select
            value={mode}
            onChange={(e) => {
              set(e.target.value)
              say('')
            }}
          >
            <option value="personal">Edit name and age</option>
            <option value="email">Change email</option>
            <option value="password">Change password</option>
            <option value="revoke">Revoke all sessions and remembered devices</option>
            <option value="delete">Delete member account</option>
            {mode === 'verify' && <option value="verify">Verify email</option>}
          </select>
        </label>
        {mode === 'personal' ? (
          <>
            <label>
              Full name
              <input name="name" required defaultValue={user?.name} />
            </label>
            <label>
              Age
              <input
                type="number"
                name="age"
                min={13}
                max={120}
                required
                defaultValue={user?.age}
              />
            </label>
          </>
        ) : mode === 'verify' ? (
          <label>
            Email code
            <input name="code" required autoComplete="one-time-code" />
          </label>
        ) : (
          <>
            <label>
              Current password
              <input name="password" type="password" required autoComplete="current-password" />
            </label>
            {mode === 'email' && (
              <label>
                New email
                <input type="email" name="email" required />
              </label>
            )}
            {mode === 'password' && (
              <label>
                New password
                <input
                  type="password"
                  name="new_password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                />
              </label>
            )}
          </>
        )}
        <button disabled={busy}>{busy ? 'Saving…' : 'Confirm action'}</button>
        <p role="status">{msg}</p>
      </form>
    </details>
  )
}

function Devices() {
  const { data, error, refetch } = useHub<
    {
      id: string
      label: string
      current: boolean
      last: string
      expires: string
      created: string
    }[]
  >('auth/devices')
  const access = useAccess()
  const [message, set] = useState('')
  return (
    <section>
      <h3>Remembered devices</h3>
      <p>
        Signing out ends your session. Forget a device to end its linked sessions and require
        another email code.
      </p>
      {error?.message ||
        (!data ? 'Loading devices…' : !data.length ? 'No remembered devices.' : '')}
      {data?.map((d) => (
        <article key={d.id}>
          <strong>
            {d.label} {d.current ? '· This device' : ''}
          </strong>
          <p>
            Added {new Date(d.created).toLocaleString()} · Last sign-in{' '}
            {new Date(d.last).toLocaleString()} · Expires {new Date(d.expires).toLocaleDateString()}
          </p>
          <button
            onClick={async () => {
              if (!confirm('Forget this device and end linked sessions?')) return
              try {
                await access('devices', { id: d.id })
                if (!d.current) await refetch()
              } catch (e) {
                set((e as Error).message)
              }
            }}
          >
            Forget device
          </button>
        </article>
      ))}
      {message && <p role="alert">{message}</p>}
    </section>
  )
}
