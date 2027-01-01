import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api, useSite } from '../../services/api'
import type { Item } from '../../types'
import {
  workoutState,
  add,
  draft,
  pathFor,
  scheduled,
  resting,
  template,
  useHub,
  type Row,
  type Summary,
} from './model'
import { Bot } from 'lucide-react'
import { History } from './History'
import { canPrepare } from '../../app/locality'
import type { TrainingSession } from './Entry'
import { Portal } from './Portal'
import { Dashboard, Profile, useOverview } from './Profile'

import { Shell, useSection } from './Shell'
import { Settings } from './Appearance'

import './hub.css'
import './workspace.css'

const Editor = lazy(() => import('./Editor').then((m) => ({ default: m.Editor })))
const Coach = lazy(() => import('./Coach').then((m) => ({ default: m.Coach })))
const training = () => import('./Training')
const Training = lazy(training)
const reports = () => import('./Insights')
const help = () => import('./Help')
const Insights = lazy(() => reports().then((m) => ({ default: m.Insights })))
const Help = lazy(() => help().then((m) => ({ default: m.Help })))
function anticipate(view: string) {
  if (!canPrepare()) return
  if (['Programs', 'Skills'].includes(view)) void training().catch(() => {})
  if (
    [
      'Analytics',
      'Recommendations',
      'Nutrition',
      'Personal records',
      'Body',
      'Recovery',
      'Activity',
    ].includes(view)
  )
    void reports().catch(() => {})
  if (view === 'Help') void help().catch(() => {})
}
export default function Hub({ session }: { session: TrainingSession }) {
  return (
    <Portal session={session}>
      <Journal />
    </Portal>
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
  const { view } = useSection()
  const stats = useOverview(view === 'Overview' && !error)
  if (data && !error) return <Workspace {...data} stats={stats} />
  return (
    <Shell anticipate={anticipate}>
      {error ? (
        <p role="alert">
          {error.message} <a href="/performance-hub">Reload session</a>
        </p>
      ) : (
        <>
          <h2>Welcome, {memberName}</h2>
          <Skeleton />
        </>
      )}
    </Shell>
  )
}
function Workspace({
  zone,
  today,
  records: initial,
  ai,
  stats,
}: Summary & { stats: ReturnType<typeof useOverview> }) {
  const { items, user } = useSite()
  const cache = useQueryClient()
  const { view, visit } = useSection()
  const [chosen, date] = useState<string>(),
    [entry, editor] = useState<Row>()
  const [chat, openChat] = useState<boolean>()
  const lock = useRef(false)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [message, say] = useState('')
  const [library, options] = useState<string[]>([])
  const overview = view === 'Overview',
    work = view === 'Workout',
    skills = view === 'Skills'
  const day = overview || !chosen || chosen > today ? today : chosen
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
  const daily = useHub<Row[]>('history?' + range + '&kind=workout&page=0', work || overview)
  const splits = useHub<Record<string, import('./model').Values[]>>(
    'splits?' + range,
    work && day < today,
  )
  const parent = records.find((x) => x.id === entry?.parent)
  useEffect(() => {
    if (!entry) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [entry])
  function reset() {
    fail('')
    say('')
    editor(undefined)
    window.scrollTo(0, 0)
  }
  function go(name: string) {
    reset()
    visit(name)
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
    if (lock.current) return false
    lock.current = true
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
      lock.current = false
      wait(false)
    }
  }
  function save(r: Row) {
    return run(
      async () => {
        await api(pathFor('save', user?.id), r)
        if (r.kind !== 'chat') {
          reset()
          if (r.kind === 'skill' || r.kind === 'plan') {
            if (location.hash.includes('/')) visit(view, r.id)
          }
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
          queryKey: ['program-library', 'programs', slug],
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
  function dailyLog() {
    return (
      <>
        {work && <h2>Daily log</h2>}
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
        {overview && !plans.length && (
          <>
            <h3>Build your training week</h3>
            <p>Choose a plan or log your own session.</p>
          </>
        )}
        {(work || plans.length > 0) && (daily.isLoading || splits.isLoading) && <Skeleton />}
        {daily.error?.message}
        {splits.error?.message}
        {(!needPlans || archive.data) &&
          daily.data &&
          (day === today || splits.data) &&
          plans.map((p) => {
            const prior = splits.data?.[p.id]
            const moves = scheduled(prior ? { ...p, data: { ...p.data, schedule: prior } } : p, day)
            const logged = daily.data.find((x) => x.parent === p.id)
            if (!moves.length && !logged)
              return resting(p, day) && day <= p.data.end! ? (
                <p key={p.id}>{p.data.name} · Scheduled rest</p>
              ) : null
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
                <small>
                  {logged ? workoutState(logged) : 'Scheduled'} ·{' '}
                  {(logged?.data.exercises || exercises).length} exercises{' '}
                  {logged?.data.minutes != null && ' · ' + logged.data.minutes + ' min'}
                </small>
                <h4>{p.data.name}</h4>
                {(logged?.data.exercises || exercises)
                  .slice(0, overview ? 3 : undefined)
                  .map((x, i) => (
                    <p key={i}>
                      {x.status} · {x.name} {x.prescription}
                    </p>
                  ))}
                <button
                  className="btn"
                  onClick={() =>
                    edit(logged || draft('workout', day, { name: p.data.name, exercises }, p.id))
                  }
                >
                  {logged ? 'Update workout' : 'Start workout'}
                </button>
                {!logged && (
                  <button
                    onClick={() =>
                      edit(
                        draft(
                          'workout',
                          day,
                          { name: p.data.name, rest: true, exercises: [] },
                          p.id,
                        ),
                      )
                    }
                  >
                    Rest instead
                  </button>
                )}
                {logged?.data.rest && moves.length > 0 && (
                  <button
                    onClick={() =>
                      edit({ ...logged, data: { ...logged.data, rest: false, exercises } })
                    }
                  >
                    Resume planned workout
                  </button>
                )}
              </article>
            )
          })}
        {(work || plans.length > 0) &&
          (!needPlans || archive.data) &&
          daily.data &&
          (day === today || splits.data) &&
          !daily.data.length &&
          !plans.some(
            (p) =>
              scheduled(
                {
                  ...p,
                  data: { ...p.data, schedule: splits.data?.[p.id] ?? p.data.schedule },
                },
                day,
              ).length,
          ) && (
            <>
              <h3>{!plans.length ? 'Build your training week' : 'No session scheduled'}</h3>
              <p>
                {!plans.length
                  ? 'Choose a plan or log your own session.'
                  : 'This day is open for recovery or a custom workout.'}
              </p>
            </>
          )}
        {daily.data
          ?.filter((x) => !x.parent)
          .map((x) => (
            <div className="logLine" key={x.id}>
              <b>{x.data.name}</b>
              {workoutState(x)} {x.data.minutes != null && x.data.minutes + ' min'}{' '}
              <button onClick={() => edit(x)}>Review</button>
            </div>
          ))}
        <div className="hubActions">
          {!plans.length && (
            <button className="btn" onClick={() => go('Programs')}>
              Choose program
            </button>
          )}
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
            {plans.some((p) => scheduled(p, day).length) ? 'Separate rest log' : 'Rest day'}
          </button>
        </div>
        {work && (
          <>
            <small>
              An independent rest log adds a separate recovery entry. Use Rest instead on a plan to
              record recovery for that scheduled session.
            </small>
            <Upcoming plans={plans} today={today} />
            <h3>Entries for {day}</h3>
            {history(range)}
            <button onClick={() => go('Activity')}>Full workout history</button>
          </>
        )}
      </>
    )
  }
  return (
    <Shell coach={() => openChat(true)} editing={!!entry} onLeave={reset} anticipate={anticipate}>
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
          <Suspense fallback={<Skeleton />}>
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
          </Suspense>
        </>
      ) : (
        <>
          {view === 'Settings' && <Settings />}
          {view === 'Help' && (
            <Suspense fallback={<Skeleton />}>
              <Help go={go} />
            </Suspense>
          )}
          <p role="status">{message}</p>
          {overview && (
            <Dashboard
              zone={zone}
              stats={stats}
              records={records}
              today={today}
              setup={setup}
              go={go}
              weight={() => edit(draft('body', today))}
              meal={() => edit(draft('meal', today))}
              focus={dailyLog()}
            />
          )}
          {work && dailyLog()}
          {needPlans &&
            !archive.data &&
            (archive.error ? <p role="alert">{archive.error.message}</p> : <Skeleton />)}
          {(skills || (view === 'Programs' && (!needPlans || archive.data))) && (
            <Suspense fallback={<Skeleton />}>
              <Training
                key={view}
                today={today}
                rows={skills ? tracks : plans}
                edit={edit}
                start={skills ? skill : program}
                history={history}
                limited={!!profile?.data.limitations}
              />
            </Suspense>
          )}
          {view === 'Nutrition' && (
            <div className="hubActions">
              <button className="btn" onClick={() => edit(draft('meal', today))}>
                Add meal
              </button>
              <button onClick={() => edit(draft('meal', today, { name: 'Water' }))}>
                Log water
              </button>
            </div>
          )}
          {view === 'Body' && (
            <button className="btn" onClick={() => edit(draft('body', today))}>
              Add measurement
            </button>
          )}
          {view === 'Recovery' && (
            <>
              <p>
                Sleep · {profile?.data.sleep != null ? profile.data.sleep + ' h' : 'Not recorded'}
              </p>
              <p>{profile?.data.recovery || 'Add recovery preferences in your assessment.'}</p>
              <button onClick={setup}>Edit recovery preferences</button>
            </>
          )}
          {[
            'Nutrition',
            'Analytics',
            'Recommendations',
            'Activity',
            'Personal records',
            'Recovery',
            'Body',
          ].includes(view) && (
            <Suspense fallback={<Skeleton />}>
              <Insights
                tracks={tracks}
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
      {chat === undefined ? (
        <aside className="coach">
          <button
            className="launcher"
            aria-label="AI Coach"
            aria-expanded={false}
            onClick={() => openChat(true)}
          >
            <Bot size={26} />
          </button>
        </aside>
      ) : (
        <Suspense
          fallback={
            <aside className="coach" role="status">
              Opening coach…
            </aside>
          }
        >
          <Coach
            open={chat}
            setOpen={openChat}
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
        </Suspense>
      )}
      {error && <p role="alert">{error}</p>}
    </Shell>
  )
}
function Upcoming({ plans, today }: { plans: Row[]; today: string }) {
  return (
    <details>
      <summary>Upcoming · next 7 days</summary>
      {Array.from({ length: 7 }, (_, i) => add(today, i + 1)).map((date) => {
        const names = plans.flatMap((p) =>
          scheduled(p, date).length
            ? [p.data.name]
            : resting(p, date) && date <= p.data.end!
              ? [p.data.name + ' · Rest']
              : [],
        )
        return (
          <div key={date} className="logLine">
            <time>{date}</time>
            {names.join(' · ') || 'No session scheduled'}
          </div>
        )
      })}
    </details>
  )
}
