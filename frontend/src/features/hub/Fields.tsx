import { levels, type Values } from './model'
export type Field = [string, string, (string | string[])?]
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
