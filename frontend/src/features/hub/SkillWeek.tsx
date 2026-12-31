import { add, type Report } from './model'
export function SkillWeek({
  id,
  today,
  report,
}: {
  id: string
  today: string
  report: Pick<Report, 'weeklySkills' | 'practices'>
}) {
  const monday = add(today, -((new Date(today).getUTCDay() + 6) % 7))
  const weeks = Reflect.get(report.weeklySkills, id) || {}
  const days = Reflect.get(report.practices, id) || []
  return (
    <>
      {[monday, add(monday, -7)].map((key, i) => {
        const counts = Reflect.get(weeks, key)
        return (
          <div key={key}>
            <strong>
              {i ? 'Previous week' : 'This week so far'} · {counts?.sessions || 0} practices
            </strong>
            {counts && (
              <p>
                {Object.entries(counts)
                  .filter(([k]) => k !== 'sessions')
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · ')}
              </p>
            )}
          </div>
        )
      })}
      {days.length > 0 && (
        <details>
          <summary>Daily practice · last 30 days</summary>
          {days.map(([day, name, s, n, form], i) => (
            <p key={i}>
              {day} · {name} {s != null ? s + ' s' : ''} {n != null ? n + ' reps' : ''} · {form}
            </p>
          ))}
        </details>
      )}
      <small>
        Only explicit totals count toward weekly hold time. See Analytics for longer trends.
      </small>
    </>
  )
}
