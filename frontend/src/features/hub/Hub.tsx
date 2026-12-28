import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api, useSite } from '../../services/api'
import type { Item } from '../../types'
import {
  add,
  draft,
  pathFor,
  scheduled,
  template,
  useHub,
  type Row,
  type Summary,
  type Report,
} from './model'
import { Editor } from './Editor'
import { Insights, History, Stats } from './Insights'
import { Coach } from './Coach'
import './hub.css'

const tabs = [
  'Overview',
  'Programs',
  'Workout',
  'Skills',
  'Analytics',
  'Recommendations',
  'Nutrition',
  'Body',
  'Profile',
]
function HubTitle() {
  const page = useSite().items.find((x) => x.kind === 'pages' && x.slug === 'performance-hub')
  return (
    <>
      <h1>{page?.title || 'Performance Hub'}</h1>
      {page?.body && <p>{page.body}</p>}
    </>
  )
}
export default function Hub() {
  const { data, error } = useHub<Summary>('summary')
  return (
    <div className="hub">
      <HubTitle />
      {error ? (
        <p role="alert">
          {error.message} <Link to="/account">Account & sign out</Link>
        </p>
      ) : data ? (
        <Workspace {...data} />
      ) : (
        <p>Loading your training journal…</p>
      )}
    </div>
  )
}
function Workspace({ today, records, ai }: Summary) {
  const { items, user } = useSite()
  const cache = useQueryClient()
  const [view, tab] = useState('Overview'),
    [day, date] = useState(today),
    [entry, editor] = useState<Row>(),
    [chat, toggle] = useState(false)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [message, say] = useState('')
  const [library, options] = useState<string[]>([])
  const overview = view === 'Overview',
    work = view === 'Workout',
    skills = view === 'Skills'
  const profile = records.find((x) => x.kind === 'profile')
  const plans = records.filter((x) => x.kind === 'plan'),
    tracks = records.filter((x) => x.kind === 'skill')
  const range = 'start=' + day + '&end=' + day
  const daily = useHub<Row[]>('history?kind=workout&' + range)
  const recent = useHub<Report>('report')
  const parent = records.find((x) => x.id === entry?.parent)
  function reset() {
    fail('')
    say('')
    editor(undefined)
    window.scrollTo(0, 0)
  }
  function go(name: string) {
    reset()
    tab(name)
    if (name === 'Overview') date(today)
  }
  function edit(r: Row) {
    reset()
    editor(r)
  }
  async function run(task: () => Promise<void>, notice = '') {
    if (busy) return false
    wait(true)
    fail('')
    say('')
    try {
      await task()
      await cache.invalidateQueries({ queryKey: ['hub'] })
      say(notice)
      return true
    } catch (e) {
      fail((e as Error).message)
      return false
    } finally {
      wait(false)
    }
  }
  function save(r: Row) {
    return run(
      async () => {
        await api(pathFor('save', user?.id), r)
        if (r.kind !== 'chat') {
          reset()
          if (r.kind === 'workout') date(r.day)
        }
      },
      r.kind === 'chat' ? '' : 'Record saved.',
    )
  }
  function remove(action: string) {
    if (
      !confirm(
        'Permanently delete ' +
          (action === 'chat' ? 'all coach messages' : 'this entry and its revisions') +
          '?',
      )
    )
      return
    void run(() => api(pathFor(action, user?.id), {}, 'DELETE'), 'Deleted.')
  }
  function history(filter: string) {
    return (
      <History
        key={filter}
        range={filter}
        edit={edit}
        remove={(id) => remove('entry?id=' + id)}
        records={records}
      />
    )
  }
  function loadLibrary(slug: string) {
    if (!slug) return
    void run(async () => {
      const detail = await api<Item>('content/programs/' + slug)
      options(
        (detail.guide || '')
          .split('\n')
          .filter((s) => s.startsWith('### '))
          .map((s) => s.slice(4)),
      )
    })
  }
  function program(item?: Item) {
    const plan = draft(
      'plan',
      today,
      {
        status: 'Active',
        level:
          (item?.category === 'Goal' ? undefined : item?.category) ||
          profile?.data.level ||
          'Beginner',
        name: item?.title,
        schedule: item ? template(item.steps) : [],
        end: add(today, 29),
      },
      undefined,
      item?.id,
    )
    edit(plan)
    if (item?.has_guide) loadLibrary(item.slug)
  }
  function skill(item?: Item) {
    const name = item?.title || ''
    edit(
      draft(
        'skill',
        today,
        {
          name,
          mode: /handstand/i.test(name)
            ? 'Balance'
            : /muscle|push|pull|squat|dip/i.test(name)
              ? 'Dynamic'
              : 'Static',
          stage: item?.steps.split('\n')[0]?.slice(0, 120),
        },
        undefined,
        item?.id,
      ),
    )
  }
  function setup() {
    edit(profile || draft('profile', today, { level: 'Beginner', goals: [] }))
  }
  const source = items.find((i) => i.id === (entry?.source || parent?.source))
  return (
    <>
      {entry ? (
        <>
          {(entry.kind === 'plan' || entry.kind === 'workout') && (
            <label>
              Exercise suggestions
              <select
                disabled={busy}
                defaultValue={source?.slug || ''}
                onChange={(e) => loadLibrary(e.target.value)}
              >
                <option value="">Choose a program library</option>
                {items
                  .filter((i) => i.kind === 'programs' && i.has_guide)
                  .map((i) => (
                    <option key={i.id} value={i.slug}>
                      {i.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <datalist id="stages">
            {source?.steps.split('\n').map((x, i) => (
              <option value={x} key={i} />
            ))}
          </datalist>
          <datalist id="exercises">
            {items
              .filter((i) => i.kind === 'movements')
              .map((i) => (
                <option key={i.id} value={i.title} />
              ))}
            {library.map((s, i) => (
              <option key={i} value={s} />
            ))}
          </datalist>
          {source && (
            <details>
              <summary>View {source.title} guide</summary>
              <p>{source.steps}</p>
              <Link target="_blank" to={'/' + source.kind + '/' + source.slug}>
                Open full guide
              </Link>
            </details>
          )}
          <Editor
            key={entry.id}
            row={entry}
            save={save}
            close={() => {
              if (!busy) reset()
            }}
            busy={busy}
            mode={parent?.data.mode}
          />
        </>
      ) : (
        <>
          <div className="hubActions" aria-label="Training sections">
            {tabs.map((x) => (
              <button key={x} aria-pressed={x === view} onClick={() => go(x)}>
                {x}
              </button>
            ))}
          </div>
          <p role="status">{message}</p>
          {overview && (
            <>
              {profile?.data.avatar && (
                <img
                  src={'data:image/webp;base64,' + profile.data.avatar}
                  alt="Private profile"
                  width={100}
                  height={100}
                />
              )}
              <h2>Welcome, {user?.name}</h2>
              <p>
                {today} · Pakistan time · {profile?.data.level || 'Set up your training profile'}
              </p>
              <div className="hubActions">
                {!profile && (
                  <button className="btn" onClick={setup}>
                    Start assessment
                  </button>
                )}
                <button onClick={() => go('Workout')}>Log workout</button>
                <button onClick={() => go('Skills')}>Practice a skill</button>
                <button onClick={() => edit(draft('body', today))}>Log weight</button>
                <button onClick={() => edit(draft('meal', today))}>Log meal</button>
              </div>
              <h3>Goals</h3>
              {profile?.data.goals?.map((g, i) => (
                <p key={i}>
                  {g.priority} · {g.name} {g.current} → {g.target} {g.deadline}
                </p>
              ))}
              <h3>Last 30 days</h3>
              {recent.data ? <Stats counts={recent.data.counts} /> : recent.error?.message}
              {recent.data && (
                <>
                  <p>{recent.data.advice.Training}</p>
                  <h3>Recent peaks</h3>
                  {Object.entries(recent.data.series)
                    .filter(([name]) => !name.startsWith('Body'))
                    .map(([name, s]) => [s.points.find((p) => p[1] === s.best)?.[0], name, s.best])
                    .sort((a, b) => String(b[0]).localeCompare(String(a[0])))
                    .slice(0, 4)
                    .map(([d, n, v]) => (
                      <p key={String(n)}>
                        {d} · {n} · {v}
                      </p>
                    ))}
                  {!recent.data.counts.Sessions && (
                    <p>Choose a program or log a custom workout to start your training history.</p>
                  )}
                </>
              )}
              {tracks.length > 0 && (
                <>
                  <h3>Skills in progress</h3>
                  {tracks.map((s) => (
                    <p key={s.id}>
                      {s.data.name} · {s.data.stage} → {s.data.target}
                    </p>
                  ))}
                </>
              )}
              <h3>Active programs</h3>
              {plans
                .filter((p) => p.data.status === 'Active' && p.data.end! >= today)
                .map((p) => (
                  <p key={p.id}>
                    {p.data.name} · {p.day} – {p.data.end}
                  </p>
                ))}
            </>
          )}
          {view === 'Programs' && (
            <>
              <h2>My programs</h2>
              <button onClick={() => program()}>Build custom program</button>
              <div className="hubGrid">
                {plans.map((p) => (
                  <article key={p.id}>
                    <h3>{p.data.name}</h3>
                    <p>
                      {p.data.status} · {p.day} – {p.data.end}
                    </p>
                    <button onClick={() => edit(p)}>Edit, extend or pause</button>
                  </article>
                ))}
              </div>
            </>
          )}
          {skills && (
            <>
              <h2>Skill journal</h2>
              <button onClick={() => skill()}>Track custom skill</button>
              <div className="hubGrid">
                {tracks.map((s) => (
                  <article key={s.id}>
                    <h3>{s.data.name}</h3>
                    <p>
                      {s.data.mode} · {s.data.stage} → {s.data.target}
                    </p>
                    <button
                      onClick={() =>
                        edit(
                          draft(
                            'practice',
                            today,
                            { stage: s.data.stage, quality: 'Developing' },
                            s.id,
                          ),
                        )
                      }
                    >
                      Log practice
                    </button>
                    <button onClick={() => edit(s)}>Update progression</button>
                    <details>
                      <summary>Past year</summary>
                      <SkillHistory
                        render={() => history('start=' + add(today, -364) + '&parent=' + s.id)}
                      />
                    </details>
                  </article>
                ))}
              </div>
            </>
          )}
          {(skills || view === 'Programs') && (
            <>
              <h3>The Cali Crew library</h3>
              <div className="hubGrid">
                {items
                  .filter((x) => x.kind === (skills ? 'skills' : 'programs'))
                  .map((x) => (
                    <article key={x.id}>
                      <h4>{x.title}</h4>
                      <Link to={'/' + x.kind + '/' + x.slug}>Guide</Link>{' '}
                      <button onClick={() => (skills ? skill(x) : program(x))}>
                        {skills ? 'Track' : 'Customize'}
                      </button>
                    </article>
                  ))}
              </div>
            </>
          )}
          {(work || overview) && (
            <>
              <h3>{overview ? 'Today’s workout' : 'Daily log'}</h3>
              {work && (
                <label>
                  Training date
                  <input
                    type="date"
                    max={today}
                    value={day}
                    onChange={(e) => {
                      if (e.target.value && e.target.value <= today) date(e.target.value)
                    }}
                  />
                </label>
              )}
              {daily.error?.message}
              {daily.data &&
                plans.map((p) => {
                  const moves = scheduled(p, day)
                  const logged = daily.data.find((x) => x.parent === p.id)
                  if (!moves.length && !logged) return null
                  const exercises: import('./model').Values[] = moves.map(
                    ({ sets, reps, seconds, kg, rest, ...e }) => ({
                      ...e,
                      status: 'Pending',
                      prescription: [
                        e.prescription,
                        sets && sets + ' sets',
                        reps && reps + ' reps',
                        seconds && seconds + ' s',
                        kg && kg + ' kg',
                        rest && rest + ' s rest',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                        .slice(0, 800),
                    }),
                  )
                  return (
                    <article key={p.id}>
                      <h4>{p.data.name}</h4>
                      {(logged?.data.exercises || exercises).map((x, i) => (
                        <p key={i}>
                          {x.status} · {x.name} {x.prescription}
                        </p>
                      ))}
                      <button
                        onClick={() =>
                          edit(
                            logged || draft('workout', day, { name: p.data.name, exercises }, p.id),
                          )
                        }
                      >
                        {logged ? 'Update workout' : 'Start workout'}
                      </button>
                    </article>
                  )
                })}
              {!plans.some((p) => scheduled(p, day).length) && (
                <p>Nothing scheduled. Take a recovery day or choose a program.</p>
              )}
              <div className="hubActions">
                <button onClick={() => go('Programs')}>Choose program</button>
                <button
                  onClick={() =>
                    edit(
                      draft('workout', day, {
                        name: 'Custom workout',
                        custom: true,
                        exercises: [{ status: 'Pending' }],
                      }),
                    )
                  }
                >
                  Custom workout
                </button>
                <button
                  onClick={() =>
                    edit(draft('workout', day, { name: 'Recovery', rest: true, exercises: [] }))
                  }
                >
                  Rest day
                </button>
              </div>
              {work && history(range)}
            </>
          )}
          {view === 'Nutrition' && (
            <button onClick={() => edit(draft('meal', today))}>Add meal</button>
          )}
          {['Nutrition', 'Analytics', 'Recommendations'].includes(view) && (
            <Insights
              key={view}
              view={view}
              history={history}
              today={today}
              open={(d) => {
                date(d)
                go('Workout')
              }}
            />
          )}
          {view === 'Body' && (
            <>
              <h2>Body metrics</h2>
              <button onClick={() => edit(draft('body', today))}>Add measurement</button>
              {history('kind=body&start=' + add(today, -364))}
            </>
          )}
          {view === 'Profile' && (
            <>
              <h2>Training profile</h2>
              <p>
                {user?.name} · {user?.email}
              </p>
              <Link to="/account">Account, security & sessions</Link>
              <div className="hubActions">
                <button onClick={setup}>Edit assessment & goals</button>
                <button
                  onClick={() =>
                    run(async () => {
                      const a = document.createElement('a')
                      a.href = URL.createObjectURL(
                        new Blob([JSON.stringify(await api(pathFor('export', user?.id)))], {
                          type: 'application/json',
                        }),
                      )
                      a.download = 'private-journal.json'
                      a.click()
                      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
                    })
                  }
                >
                  Download private data
                </button>
              </div>
              <details>
                <summary>Erase Performance Hub data</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    const password = new FormData(e.currentTarget).get('password')
                    if (
                      confirm(
                        'Permanently erase all training records and chat? Your account will remain.',
                      )
                    )
                      void run(async () => {
                        await api(pathFor('erase', user?.id), { password }, 'DELETE')
                        go('Overview')
                      }, 'Training data erased.')
                  }}
                >
                  <label>
                    Confirm password
                    <input
                      required
                      type="password"
                      name="password"
                      autoComplete="current-password"
                    />
                  </label>
                  <button disabled={busy}>Erase my journal</button>
                </form>
              </details>
            </>
          )}
          <aside className="coach">
            {chat && (
              <Coach
                today={today}
                enabled={ai}
                consent={profile?.data.ai}
                send={save}
                clear={() => remove('chat')}
                error={error}
                busy={busy}
              />
            )}
            <button className="btn" aria-expanded={chat} onClick={() => toggle(!chat)}>
              {chat ? 'Close coach' : 'AI Coach'}
            </button>
          </aside>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function SkillHistory({ render }: { render: () => React.ReactNode }) {
  const [show, set] = useState(false)
  return show ? render() : <button onClick={() => set(true)}>Load entries</button>
}
