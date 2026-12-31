import { lazy, Suspense, useState, useRef, useEffect } from 'react'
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
import { History } from './History'
import { canPrepare } from '../../app/locality'
import type { TrainingSession } from './Entry'
import { Portal } from './Portal'
import { Dashboard, Profile } from './Profile'
import { SkillWeek } from './SkillWeek'

import {
  CircleHelp,
  CalendarDays,
  Dumbbell,
  Activity,
  ChartNoAxesCombined,
  UserRound,
  Apple,
  Lightbulb,
  ClipboardList,
  Scale,
} from 'lucide-react'
import { Coach } from './Coach'
import './hub.css'

const reports = () => import('./Insights')
const help = () => import('./Help')
const Insights = lazy(() => reports().then((m) => ({ default: m.Insights })))
const Help = lazy(() => help().then((m) => ({ default: m.Help })))
function anticipate(view: string) {
  if (!canPrepare()) return
  if (['Analytics', 'Recommendations', 'Nutrition'].includes(view)) void reports().catch(() => {})
  if (view === 'Help') void help().catch(() => {})
}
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
  'Help',
]
const icons = [
  Activity,
  ClipboardList,
  Dumbbell,
  CalendarDays,
  ChartNoAxesCombined,
  Lightbulb,
  Apple,
  Scale,
  UserRound,
  CircleHelp,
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
export default function Hub({ session }: { session: TrainingSession }) {
  return (
    <Portal session={session}>
      <Journal />
    </Portal>
  )
}
function Tabs({ view, go }: { view: string; go?: (name: string) => void }) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = rail.current
    const current = node?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (node && current && node.scrollWidth > node.clientWidth)
      node.scrollLeft = current.offsetLeft - (node.clientWidth - current.offsetWidth) / 2
  }, [view])
  return (
    <div ref={rail} className="hubActions hubTabs" role="group" aria-label="Training sections">
      {tabs.map((x, i) => {
        const Icon = icons.at(i)!
        return (
          <button
            key={x}
            aria-pressed={x === view}
            onFocus={() => anticipate(x)}
            onPointerEnter={() => anticipate(x)}
            disabled={!go}
            onClick={() => go?.(x)}
          >
            <Icon aria-hidden size={16} /> {x}
          </button>
        )
      })}
    </div>
  )
}
function Skeleton() {
  return (
    <div role="status" className="hubSkeleton">
      <span className="sr-only">Loading training data…</span>
      <div />
      <div />
      <div />
    </div>
  )
}
function Journal() {
  const memberName = useSite().user?.name
  const { data, error } = useHub<Summary>('summary?compact=1')
  return (
    <div className="hub">
      <HubTitle />
      {error ? (
        <p role="alert">
          {error.message} <a href="/performance-hub">Reload session</a>
        </p>
      ) : data ? (
        <Workspace {...data} />
      ) : (
        <>
          <Tabs view="Overview" />
          <h2>Welcome, {memberName}</h2>
          <Skeleton />
        </>
      )}
    </div>
  )
}
function Workspace({ today, records: initial, ai }: Summary) {
  const { items, user } = useSite()
  const cache = useQueryClient()
  const [view, tab] = useState('Overview'),
    [day, date] = useState(today),
    [entry, editor] = useState<Row>()
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [message, say] = useState('')
  const [library, options] = useState<string[]>([])
  const overview = view === 'Overview',
    work = view === 'Workout',
    skills = view === 'Skills'
  const needPlans =
    (view === 'Programs' || (work && day < today)) &&
    initial.some((r) => r.kind === 'plan' && !r.data.schedule)
  const archive = useHub<Row[]>('plans', needPlans)
  const records =
    needPlans && archive.data
      ? [...initial.filter((r) => r.kind !== 'plan'), ...archive.data]
      : initial
  const profile = records.find((x) => x.kind === 'profile')
  const plans = records.filter((x) => x.kind === 'plan'),
    tracks = records.filter((x) => x.kind === 'skill')
  const range = 'start=' + day + '&end=' + day
  const daily = useHub<Row[]>('history?kind=workout&' + range, work || overview)
  const splits = useHub<Record<string, import('./model').Values[]>>(
    'splits?' + range,
    work && day < today,
  )
  const recent = useHub<Pick<Report, 'weeklySkills' | 'practices'>>(
    'report?section=skills',
    skills && tracks.length > 0,
  )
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
  async function run(
    task: () => Promise<void>,
    notice = '',
    refresh: 'journal' | 'chat' | 'none' = 'journal',
  ) {
    if (busy) return false
    wait(true)
    fail('')
    say('')
    try {
      await task()
      if (refresh !== 'none')
        await cache.invalidateQueries({
          queryKey: ['hub', user?.id],
          predicate: ({ queryKey }) =>
            refresh === 'journal' ||
            queryKey[2] === 'threads' ||
            String(queryKey[2]).startsWith('chat?'),
        })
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
      r.kind === 'chat' ? 'chat' : 'journal',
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
        reuse={(r) => edit(draft('meal', today, { ...r.data, time: undefined }))}
        range={filter}
        edit={edit}
        remove={(id) => remove('entry?id=' + id)}
        records={records}
      />
    )
  }
  function loadLibrary(slug: string) {
    if (!slug) return
    void run(
      async () => {
        const detail = await cache.fetchQuery({
          queryKey: ['program-library', slug],
          queryFn: () => api<Item>('content/programs/' + slug),
          staleTime: 30000,
        })
        options(
          (detail.guide || '')
            .split('\n')
            .filter((s) => s.startsWith('### '))
            .map((s) => s.slice(4)),
        )
      },
      '',
      'none',
    )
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
          ladder: /^planche$/i.test(name)
            ? 'Planche lean\nFrog stand\nTuck planche\nAdvanced tuck planche\nStraddle planche\nFull planche'
            : item?.steps.slice(0, 3000),
          mode: /handstand$/i.test(name)
            ? 'Balance'
            : /muscle|push|pull|squat|dip/i.test(name)
              ? 'Dynamic'
              : 'Static',
          stage: /^planche$/i.test(name)
            ? 'Planche lean'
            : item?.steps.split('\n')[0]?.slice(0, 120),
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
          {entry.kind !== 'skill' && (
            <datalist id="stages">
              {(parent?.data.ladder || source?.steps)?.split('\n').map((x, i) => (
                <option value={x} key={i} />
              ))}
            </datalist>
          )}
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
          <Tabs view={view} go={go} />
          {view === 'Help' && (
            <Suspense fallback={<Skeleton />}>
              <Help go={go} />
            </Suspense>
          )}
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
              {!plans.length && (
                <article>
                  <h3>Start your first week</h3>
                  <p>
                    Set a goal in Profile, choose a program and open Workout to record what you did.
                    You can also start with a single custom workout.
                  </p>
                  <button onClick={() => go('Help')}>Explore the guides</button>
                </article>
              )}
              <Dashboard today={today} records={records} />
            </>
          )}
          {needPlans &&
            !archive.data &&
            (archive.error ? <p role="alert">{archive.error.message}</p> : <Skeleton />)}
          {view === 'Programs' && (!needPlans || archive.data) && (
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
                    <button
                      onClick={() =>
                        edit(
                          draft(
                            'plan',
                            today,
                            {
                              name: (p.data.name + ' copy').slice(0, 120),
                              goal: p.data.goal,
                              description: p.data.description,
                              level: p.data.level,
                              schedule: p.data.schedule,
                              status: 'Active',
                              end: add(
                                today,
                                (Date.parse(p.data.end!) - Date.parse(p.day)) / 86400000,
                              ),
                            },
                            undefined,
                            p.source,
                          ),
                        )
                      }
                    >
                      Duplicate
                    </button>
                  </article>
                ))}
              </div>
            </>
          )}
          {skills && (
            <>
              <h2>Skill journal</h2>
              {recent.error && <p role="alert">{recent.error.message}</p>}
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
                    {recent.data && <SkillWeek id={s.id} today={today} report={recent.data} />}
                    <details>
                      <summary>Progression ladder & changes</summary>
                      <p>
                        {s.data.ladder ||
                          items.find((x) => x.id === s.source)?.steps ||
                          'Add your ladder under Update progression.'}
                      </p>
                      {s.data.changes?.map(([d, a, b], i) => (
                        <p key={i}>
                          {d} · {a} → {b}
                        </p>
                      ))}
                    </details>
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
              {(daily.isLoading || splits.isLoading) && <Skeleton />}
              {daily.error?.message}
              {splits.error?.message}
              {(!needPlans || archive.data) &&
                daily.data &&
                (day === today || splits.data) &&
                plans.map((p) => {
                  const prior = splits.data?.[p.id]
                  const moves = scheduled(
                    prior ? { ...p, data: { ...p.data, schedule: prior } } : p,
                    day,
                  )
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
              {(!needPlans || archive.data) &&
                daily.data &&
                (day === today || splits.data) &&
                !plans.some(
                  (p) =>
                    scheduled(
                      {
                        ...p,
                        data: { ...p.data, schedule: splits.data?.[p.id] ?? p.data.schedule },
                      },
                      day,
                    ).length || daily.data?.some((r) => r.parent === p.id),
                ) && <p>Nothing scheduled. Take a recovery day or choose a program.</p>}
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
            <Suspense fallback={<Skeleton />}>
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
            </Suspense>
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
              <Profile today={today} records={records} />
              <p>
                {user?.name} · {user?.email}
              </p>

              <div className="hubActions">
                <button onClick={setup}>Edit assessment & goals</button>
                <button
                  onClick={() =>
                    run(
                      async () => {
                        const a = document.createElement('a')
                        a.href = URL.createObjectURL(
                          new Blob([JSON.stringify(await api(pathFor('export', user?.id)))], {
                            type: 'application/json',
                          }),
                        )
                        a.download = 'private-journal.json'
                        a.click()
                        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
                      },
                      '',
                      'none',
                    )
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
        </>
      )}
      <Coach
        today={today}
        enabled={ai}
        consent={profile?.data.ai}
        send={save}
        remove={(thread) =>
          run(() => api(pathFor('chat?thread=' + thread, user?.id), {}, 'DELETE'), '', 'chat')
        }
        error={error}
        busy={busy}
      />
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function SkillHistory({ render }: { render: () => React.ReactNode }) {
  const [show, set] = useState(false)
  return show ? render() : <button onClick={() => set(true)}>Load entries</button>
}
