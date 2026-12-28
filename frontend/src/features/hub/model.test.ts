import { expect, test } from 'vitest'
import { duration, monthStart, template, scheduled, draft } from './model'
test('program ranges are inclusive and handle leap years', () => {
  expect(duration('2028-01-31', '1m')).toBe('2028-02-29')
  expect(duration('2028-02-01', '15d')).toBe('2028-02-15')
  expect(monthStart('2028-02-29', 12)).toBe('2027-03-01')
})
test('CMS movements follow the schedule and respect pauses', () => {
  const schedule = template(
    'Monday · Strength · Warm-up A · Row 3×5; Dip 3×6 · Cool down\nTuesday · Rest',
  )
  const plan = draft('plan', '2026-12-21', {
    end: '2027-01-04',
    schedule,
    breaks: [['2026-12-28', '2026-12-29']],
  })
  expect(scheduled(plan, '2026-12-21').map((x) => x.name)).toEqual(['Row', 'Dip'])
  expect(scheduled(plan, '2026-12-22')).toHaveLength(0)
  expect(scheduled(plan, '2026-12-28')).toHaveLength(0)
  expect(scheduled(plan, '2027-01-04')).toHaveLength(2)
})
