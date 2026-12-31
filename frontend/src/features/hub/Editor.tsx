import { lazy, Suspense, useState } from 'react'
import { useSite } from '../../services/api'
import { days, duration, levels, type Row, type Values } from './model'
const Portion = lazy(() => import('./Portion').then((m) => ({ default: m.Portion })))

type Field = [string, string, (string | string[])?]
const performance: Field[] = [
  ['sets', 'Sets', 'number'],
  ['reps', 'Reps per set', 'number'],
  ['seconds', 'Hold (seconds)', 'number'],
  ['kg', 'Added kg', 'number'],
]
const notes: Field = ['notes', 'Notes', 'textarea']
const forms = new Map<string, Field[]>([
  [
    'body',
    [
      ['kg', 'Weight (kg)', 'number'],
      ['height', 'Height (cm)', 'number'],
      ['fat', 'Body fat %', 'number'],
      ['waist', 'Waist (cm)', 'number'],
      ['chest', 'Chest (cm)', 'number'],
      notes,
    ],
  ],
  [
    'meal',
    [
      ['name', 'Meal'],
      ['time', 'Meal time', 'time'],
      ['quantity', 'Quantity or serving size'],
      ['foods', 'Food items', 'textarea'],
      ['calories', 'Estimated kcal', 'number'],
      ['protein', 'Protein (g)', 'number'],
      ['carbs', 'Carbs (g)', 'number'],
      ['fat', 'Fat (g)', 'number'],
      ['water', 'Water (ml)', 'number'],
      notes,
    ],
  ],
  [
    'plan',
    [
      ['name', 'Program name'],
      ['goal', 'Primary goal'],
      ['description', 'Description', 'textarea'],
      ['level', 'Level', levels],
      ['status', 'Status', ['Active', 'Paused', 'Completed', 'Archived']],
    ],
  ],
  ['workout', [['name', 'Session name'], ['minutes', 'Minutes', 'number'], notes]],
  [
    'skill',
    [
      ['name', 'Skill'],
      ['mode', 'Measure', ['Static', 'Dynamic', 'Balance']],
      ['ladder', 'Progression ladder · one step per line', 'textarea'],
      ['stage', 'Current progression'],
      ['target', 'Target progression'],
      ['baseline', 'Starting seconds or reps', 'number'],
      ['aim', 'Target seconds or reps', 'number'],
      ['deadline', 'Target date', 'date'],
    ],
  ],
  [
    'practice',
    [
      ['stage', 'Progression or variation'],
      ['quality', 'Technique', ['Developing', 'Controlled', 'Pain or discomfort']],
      ['difficulty', 'Difficulty'],
      ['achieved', 'New progression achieved', 'checkbox'],
      notes,
    ],
  ],
])
export const assessment = [
  'Push-ups',
  'Pull-ups',
  'Dips',
  'Squats',
  'Plank seconds',
  'L-sit seconds',
  'Tuck planche seconds',
  'Handstand seconds',
  'Muscle-ups',
]
export const steps: Field[][] = [
  [
    ['gender', 'Gender'],
    ['country', 'Country'],
    ['city', 'City'],
    ['level', 'Training level', levels],
    ['frequency', 'Days per week', 'number'],
    ['minutes', 'Minutes per session', 'number'],
    ['equipment', 'Available equipment'],
    ['gym', 'Gym experience'],
    ['calisthenics', 'Calisthenics experience'],
    ['preferences', 'Training preferences'],
    ['skills', 'Current skills'],
    ['target_weight', 'Target weight (kg)', 'number'],
    ['background', 'Your background', 'textarea'],
  ],
  [['lever', 'Front lever progression']],
  [
    ['recovery', 'Recovery preferences'],
    ['limitations', 'Injuries, pain, limitations or recovery concerns', 'textarea'],
    ['sleep', 'Hours of sleep', 'number'],
    ['activity', 'Daily activity level'],
    ['diet', 'Food preferences, restrictions & availability'],
    ['budget', 'Meal budget'],
    ['calories', 'Daily energy goal (kcal)', 'number'],
    ['protein', 'Daily protein goal (g)', 'number'],
    ['carbs', 'Daily carbohydrate goal (g)', 'number'],
    ['fat', 'Daily fat goal (g)', 'number'],
    ['water', 'Daily water goal (ml)', 'number'],
    [
      'ai',
      'Allow AI Coach to send my questions, recent chat and relevant training summaries to Groq',
      'checkbox',
    ],
  ],
]
export function Fields({
  fields,
  values,
  change,
}: {
  fields: Field[]
  values: Values
  change: (v: Values) => void
}) {
  return (
    <div className="hubGrid">
      {fields.map(([key, label, type]) => {
        const value = Reflect.get(values, key) ?? ''
        function edit(v: string | boolean) {
          const next = { ...values }
          if (v === '') Reflect.deleteProperty(next, key)
          else Reflect.set(next, key, v)
          change(next)
        }
        return (
          <label key={key}>
            {label}
            {Array.isArray(type) ? (
              <select value={String(value)} onChange={(e) => edit(e.target.value)}>
                <option value="">Choose…</option>
                {type.map((x, i) => (
                  <option key={x} value={key === 'weekday' ? i : x}>
                    {x}
                  </option>
                ))}
              </select>
            ) : type === 'textarea' ? (
              <textarea value={String(value)} onChange={(e) => edit(e.target.value)} />
            ) : type === 'checkbox' ? (
              <input type="checkbox" checked={!!value} onChange={(e) => edit(e.target.checked)} />
            ) : (
              <input
                type={type || 'text'}
                step="any"
                min={type === 'number' ? 0 : undefined}
                list={
                  key === 'actual' || key === 'alternative' || key === 'name'
                    ? 'exercises'
                    : key === 'stage' || key === 'target'
                      ? 'stages'
                      : undefined
                }
                value={String(value)}
                onChange={(e) => edit(e.target.value)}
              />
            )}
          </label>
        )
      })}
    </div>
  )
}
export function Editor({
  row,
  save,
  close,
  busy,
  mode,
}: {
  row: Row
  save: (r: Row) => void
  close: () => void
  busy: boolean
  mode?: string
}) {
  const [item, set] = useState(row),
    [step, next] = useState(0)
  const [weekday, selectDay] = useState(Number(row.data.schedule?.[0]?.weekday ?? 0))
  const [period, choose] = useState('')
  const { user } = useSite()
  const { data: d, day, kind } = item
  const profile = kind === 'profile',
    plan = kind === 'plan',
    work = kind === 'workout'
  const change = (v: Values) => set({ ...item, data: v })
  const key = profile ? 'goals' : plan ? 'schedule' : 'exercises'
  const list = (profile ? d.goals : plan ? d.schedule : d.exercises) || []
  const indices = list.flatMap((x, i) => (Number(x.weekday) === weekday ? [i] : []))
  function move(i: number, j: number) {
    const copy = list.slice()
    const [removed] = copy.splice(i, 1)
    copy.splice(j, 0, removed)
    replace(copy)
  }
  function replace(entries: Values[]) {
    set({ ...item, data: { ...d, [key]: entries } })
  }
  const fields = [...(forms.get(kind) || [])]
  if (kind === 'practice') {
    if (mode === 'Dynamic') fields.push(...performance)
    else
      fields.push(
        ['sets', 'Sets', 'number'],
        ['seconds', 'Best hold (seconds)', 'number'],
        ['total', 'Total hold (seconds)', 'number'],
      )
    fields.push(
      ['attempts', 'Attempts', 'number'],
      ['success', 'Successful attempts', 'number'],
      ['falls', 'Falls or misses', 'number'],
    )
  }
  return (
    <form
      className="hubEditor"
      onSubmit={(e) => {
        e.preventDefault()
        if (profile && step < 2) {
          next(step + 1)
          return
        }
        if (plan) {
          const invalid = list.find((x) => !String(x.name || '').trim())
          if (invalid) {
            selectDay(Number(invalid.weekday))
            return
          }
        }
        save(item)
      }}
    >
      <h2>
        {profile ? ['Your background', 'Strength & goals', 'Recovery & privacy'].at(step) : kind}
      </h2>
      {profile ? (
        <>
          <p>
            {user?.name} · {user?.email} · {user?.age || 'Age not provided'} · Step {step + 1} of 3
          </p>
          {step === 0 && (
            <>
              <label>
                Private photo · JPEG, PNG or WebP up to 290 KB
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.setCustomValidity('')
                    if (!file) return
                    if (file.size > 290000) {
                      e.target.setCustomValidity('Choose a smaller image.')
                      e.target.reportValidity()
                      return
                    }
                    const reader = new FileReader()
                    reader.onload = () =>
                      set((prev) => ({
                        ...prev,
                        data: { ...prev.data, avatar: String(reader.result).split(',')[1] },
                      }))
                    reader.readAsDataURL(file)
                  }}
                />
              </label>
              {d.avatar && (
                <button type="button" onClick={() => set({ ...item, data: { ...d, avatar: '' } })}>
                  Remove photo
                </button>
              )}
              <p>Use Body to record dated measurements after setup.</p>
            </>
          )}
          {step === 2 && (
            <p>
              Optional. Recovery information helps adapt guidance. Clear it here at any time. Avoid
              identifying medical details. AI is optional. Never enter secrets in chat.
            </p>
          )}
          <Fields fields={steps.at(step)!} values={d as Values} change={change} />
          {step === 1 && (
            <>
              <p>Optional maximums. Leave unfamiliar movements blank.</p>
              <Fields
                fields={assessment.map((x) => [x, x, 'number'])}
                values={d.assessment || {}}
                change={(v) => set({ ...item, data: { ...d, assessment: v } })}
              />
            </>
          )}
        </>
      ) : (
        <>
          <label>
            {plan ? 'Start date' : 'Date'}
            <input
              required
              type="date"
              value={day}
              disabled={(!!row.version && (plan || work)) || (work && !!row.parent)}
              onChange={(e) => {
                const value = e.target.value
                set({
                  ...item,
                  day: value,
                  data: plan && period && value ? { ...d, end: duration(value, period) } : d,
                })
              }}
            />
          </label>
          {kind === 'meal' && (
            <Suspense fallback={<p role="status">Loading foods…</p>}>
              <Portion values={d as Values} change={change} />
            </Suspense>
          )}
          {kind === 'skill' && (
            <>
              <p>
                Choose a variation you can repeat with control. Log attempts before advancing
                manually.
              </p>
              <datalist id="stages">
                {d.ladder?.split('\n').map((x, i) => (
                  <option key={i} value={x} />
                ))}
              </datalist>
            </>
          )}
          <Fields fields={fields} values={d as Values} change={change} />
          {plan && (
            <>
              <label>
                Duration
                <select
                  disabled={!day}
                  value={period}
                  onChange={(e) => {
                    choose(e.target.value)
                    if (e.target.value)
                      set({ ...item, data: { ...d, end: duration(day, e.target.value) } })
                  }}
                >
                  <option value="">Custom end date</option>
                  {['15d', '30d', '45d', '2m', '3m', '4m', '6m', '9m', '12m'].map((x) => (
                    <option key={x} value={x}>
                      {x.replace('d', ' days').replace('m', ' months')}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                End date
                <input
                  type="date"
                  min={row.version ? row.data.end : day}
                  required
                  value={d.end || ''}
                  onChange={(e) => {
                    choose('')
                    set({ ...item, data: { ...d, end: e.target.value } })
                  }}
                />
              </label>
              <p>
                Days without movements are recovery days.{' '}
                {new Set(list.map((x) => String(x.weekday))).size} training days per week. Select a
                day to build its routine.
              </p>
              <div className="weekPicker">
                {days.map((name, i) => {
                  const count = list.filter((x) => Number(x.weekday) === i).length
                  return (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={i === weekday}
                      onClick={() => selectDay(i)}
                    >
                      {name}
                      <small>{count ? count + ' moves' : 'Rest'}</small>
                    </button>
                  )
                })}
              </div>
              <h3>{days.at(weekday)}</h3>
              {indices.length ? (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Remove this day’s exercises from the draft?'))
                      replace(list.filter((x) => Number(x.weekday) !== weekday))
                  }}
                >
                  Make rest day
                </button>
              ) : (
                <p>Recovery day. Add an exercise to train here.</p>
              )}
            </>
          )}
        </>
      )}
      {((profile && step === 1) || plan || (work && !d.rest)) && (
        <>
          {list.map((v, i) => {
            if (plan && Number(v.weekday) !== weekday) return null
            const position = indices.indexOf(i)
            const update = (x: Values) => replace(list.map((a, j) => (i === j ? x : a)))
            const f: Field[] = profile
              ? [
                  ['name', 'Goal'],
                  ['priority', 'Priority', ['High', 'Medium', 'Low']],
                  ['current', 'Current ability'],
                  ['target', 'Target ability'],
                  ['deadline', 'Optional deadline', 'date'],
                ]
              : plan
                ? [
                    ['category', 'Category'],
                    ['name', 'Exercise'],
                    ['prescription', 'Target'],
                    ...performance,
                    ['rest', 'Rest (seconds)', 'number'],
                    ['alternative', 'Alternative'],
                    ['instructions', 'Instructions', 'textarea'],
                    notes,
                  ]
                : [
                    ...(d.custom ? [['name', 'Exercise'] as Field] : []),
                    [
                      'status',
                      'Status',
                      ['Pending', 'Completed', 'Partial', 'Skipped', 'Replaced'],
                    ],
                    ...performance,
                    ...(v.status === 'Replaced' ? [['actual', 'Performed instead'] as Field] : []),
                    ['reason', 'Reason for skipping or substituting'],
                    notes,
                  ]
            return (
              <fieldset key={i}>
                <legend>
                  {profile ? 'Goal' : v.name || 'Exercise'} · {plan ? position + 1 : i + 1}
                </legend>
                {plan && !v.name && <small>Enter an exercise name before saving.</small>}
                {plan && (
                  <div className="hubActions">
                    <button
                      type="button"
                      disabled={!position}
                      onClick={() => move(i, indices.at(position - 1)!)}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      disabled={position === indices.length - 1}
                      onClick={() => move(i, indices.at(position + 1)!)}
                    >
                      Move down
                    </button>
                  </div>
                )}
                {work && (
                  <>
                    <p>
                      {v.prescription} {v.instructions}{' '}
                      {v.alternative && 'Alternative · ' + v.alternative}
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={v.status === 'Completed' || v.status === 'Replaced'}
                        onChange={(e) =>
                          update({ ...v, status: e.target.checked ? 'Completed' : 'Pending' })
                        }
                      />{' '}
                      Completed
                    </label>
                  </>
                )}
                <Fields fields={f} values={v} change={update} />
                {(!work || d.custom) && (
                  <button type="button" onClick={() => replace(list.filter((_, j) => i !== j))}>
                    Remove
                  </button>
                )}
              </fieldset>
            )
          })}
          {(!work || d.custom) && (
            <button
              type="button"
              onClick={() =>
                replace([
                  ...list,
                  profile ? { priority: 'Medium' } : plan ? { weekday } : { status: 'Pending' },
                ])
              }
            >
              + Add {profile ? 'goal' : 'exercise'}
            </button>
          )}
        </>
      )}
      <div className="hubActions">
        {profile && step > 0 && (
          <button type="button" onClick={() => next(step - 1)}>
            Back
          </button>
        )}
        <button disabled={busy} className="btn">
          {busy ? 'Saving…' : profile && step < 2 ? 'Continue' : 'Save record'}
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  )
}
