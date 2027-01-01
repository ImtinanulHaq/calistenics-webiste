import { useAppearance } from './Appearance'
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
function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </div>
  )
}
export function useOverview(active: boolean) {
  const week = useHub<Snapshot>('dashboard', active)
  const lifetime = useHub<Lifetime>('overview', active)
  return { week, lifetime }
}

export function Dashboard({
  zone,
  stats,
  records,
  today,
  focus,
  setup,
  go,
  weight,
  meal,
}: {
  records: Row[]
  today: string
  zone: string
  stats: ReturnType<typeof useOverview>
  focus: React.ReactNode
  setup: () => void
  go: (name: string) => void
  weight: () => void
  meal: () => void
}) {
  const { user } = useSite()
  const { prefs, change } = useAppearance()
  const start = add(today, -((new Date(today).getUTCDay() + 6) % 7))
  const {
    week,
    lifetime: { data: life, error },
  } = stats
  const profile = records.find((r) => r.kind === 'profile')?.data
  const plans = records.filter((r) => r.kind === 'plan')
  const skills = records.filter((r) => r.kind === 'skill')
  const counts = week.data?.counts
  const goals = profile?.goals || []
  const best = week.data?.highlights || []
  const steps = [
    { label: 'Start assessment', done: !!profile, action: setup },
    { label: 'Set your first goal', done: !!goals.length, action: setup },
    { label: 'Choose a program', done: !!plans.length, action: () => go('Programs') },
    { label: 'Log workout', done: !!life?.completed, action: () => go('Workout') },
    { label: 'Practice a skill', done: !!skills.length, action: () => go('Skills') },
  ]
  const next = steps.find((s) => !s.done)
  const stamp = new Date().toLocaleDateString('en-GB', {
    timeZone: prefs.zone,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  const active = plans.find(
    (p) => p.data.status === 'Active' && p.day <= today && p.data.end! >= today,
  )
  return (
    <>
      <div className="salute">
        <div>
          <h2>Welcome, {user?.name}</h2>
          <p>
            {stamp} · {prefs.zone === 'Asia/Karachi' ? 'Pakistan time' : prefs.zone} ·{' '}
            {profile?.level || 'Training journal'}
          </p>
        </div>
        <div className="hubActions">
          <button onClick={weight}>Log weight</button>
          <button onClick={meal}>Log meal</button>
        </div>
      </div>
      {(error || week.error) && <p role="alert">{error?.message || week.error?.message}</p>}
      <div className="dayGrid">
        <section className="focusPanel">
          <span className="overline">
            Today’s workout{prefs.zone !== zone && ' · ' + today + ' ' + zone}
          </span>
          {focus}
        </section>
        <section className="pace">
          <span className="overline">Week to date</span>
          <div className="paceValue">
            <strong>{counts ? counts.Completed || 0 : '…'}</strong> workouts completed
          </div>
          <div className="week">
            {'MTWTFSS'.split('').map((letter, i) => {
              const day = add(start, i),
                events = week.data && Reflect.get(week.data.calendar, day)
              const done = events?.some((x) => x === 'Completed' || x === 'Custom · Completed')
              const info = day + ' · ' + (events?.join(', ') || 'No log')
              return (
                <span
                  key={day}
                  title={info}
                  aria-label={info}
                  data-active={done}
                  aria-current={day === today ? 'date' : undefined}
                >
                  {letter}
                  <b>{done ? '✓' : events?.length ? '•' : '–'}</b>
                </span>
              )
            })}
          </div>
          {counts?.Scheduled ? (
            <>
              <progress
                aria-label="Completed scheduled sessions"
                max={counts.Scheduled}
                value={counts['Plan completions'] || 0}
              />
              <small>
                {counts['Plan completions'] || 0} of {counts.Scheduled} scheduled sessions complete
              </small>
            </>
          ) : (
            <small>{counts ? 'No scheduled sessions so far.' : 'Reading schedule…'}</small>
          )}
        </section>
      </div>
      {prefs.setup && next && (!profile || life) && (
        <div className="setupStep">
          <span>
            Setup · {steps.filter((s) => s.done).length} of {steps.length}
          </span>
          <button aria-label={next.label} onClick={next.action}>
            {next.label} →
          </button>
          <button onClick={() => change({ setup: false })}>Skip setup</button>
        </div>
      )}
      <div className="compactMetrics">
        <Metric
          label="Training time"
          value={life?.hours != null ? life.hours + ' h' : '—'}
          hint="All logged sessions"
        />
        <Metric label="Current streak" value={life?.streak ?? '—'} hint="Training days" />
        <Metric label="Completed" value={life?.completed ?? '—'} hint="All workouts" />
        {prefs.body && (
          <Metric
            label="Weight"
            value={life?.body.kg ? life.body.kg[0] + ' kg' : '—'}
            hint={life?.body.kg?.[1] || 'No entry yet'}
          />
        )}
      </div>
      <div className="digest">
        <section>
          <h3>Next focus</h3>
          <p>
            {week.data?.advice.Training ||
              (week.isLoading
                ? 'Reviewing your sessions…'
                : 'Review your current plan and training goals.')}
          </p>
          {active && (
            <p>
              <b>{active.data.name}</b> · through {active.data.end}
            </p>
          )}
          {goals.length > 0 && (
            <p>Goal · {(goals.find((g) => g.priority === 'High') || goals[0]).name}</p>
          )}
          <button onClick={() => go(active ? 'Recommendations' : 'Programs')}>
            {active ? 'Review guidance' : 'Browse programs'}
          </button>
        </section>
        {prefs.activity && (
          <section>
            <h3>Recent activity</h3>
            {!life ? (
              <p>Reading activity…</p>
            ) : life.activity.length ? (
              life.activity.slice(0, 4).map(([d, n], i) => (
                <div className="logLine" key={i}>
                  <time>{d.slice(5)}</time>
                  {n}
                </div>
              ))
            ) : (
              <p>Your first session or skill practice will appear here.</p>
            )}
            <button onClick={() => go('Activity')}>View history</button>
          </section>
        )}
        {prefs.skills && skills.length > 0 && (
          <section>
            <h3>Skill development</h3>
            <Skills records={skills.slice(0, 3)} stats={life} />
            <button onClick={() => go('Skills')}>Practice a skill</button>
          </section>
        )}
        {prefs.highlights && best.length > 0 && (
          <section>
            <h3>30-day bests</h3>
            {best.map((x) => (
              <div className="logLine" key={x.name}>
                <time>{x.date.slice(5)}</time>
                <span>{x.name}</span>
                <b>{x.best}</b>
              </div>
            ))}
            <button onClick={() => go('Personal records')}>Explore records</button>
          </section>
        )}
      </div>
      <details>
        <summary>Program, goals & recovery</summary>
        <Current records={records} today={today} />
        <Goals data={profile} />
        {profile?.sleep != null && <p>{profile.sleep} hours of sleep</p>}
        <p>{week.data?.advice.Recovery}</p>
      </details>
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
