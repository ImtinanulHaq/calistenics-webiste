import { expect, test } from 'vitest'
import { duration, monthStart, template, scheduled, draft, workoutState } from './model'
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

import { portion } from './Portion'
test('add edible weights to an existing meal without changing manual entries', () => {
  const meal = { protein: 2, water: 100 }
  expect(portion(meal, '168935', 150)).toMatchObject({ calories: 195, water: 100, protein: 6.04 })
  expect(portion(meal, '168935', 0)).toBe(meal)
})
test('all weekdays recur across a year boundary', () => {
  const plan = draft('plan', '2026-12-28', {
    end: '2027-01-10',
    schedule: Array.from({ length: 7 }, (_, weekday) => ({ weekday, name: 'Day ' + weekday })),
  })
  for (let i = 1; i <= 7; i++) expect(scheduled(plan, '2027-01-0' + i)[0].weekday).toBe((i + 3) % 7)
  expect(scheduled(plan, '2027-01-11')).toEqual([])
})

test('workout cards distinguish recovery, substitutions and unfinished logs', () => {
  const log = (...states: string[]) =>
    workoutState(
      draft('workout', '2026-12-30', { exercises: states.map((status) => ({ status })) }),
    )
  expect(log('Completed', 'Replaced')).toBe('Completed')
  expect(log('Completed', 'Pending')).toBe('Partial')
  expect(log('Pending')).toBe('Pending')
  expect(log('Skipped')).toBe('Skipped')
  expect(workoutState(draft('workout', '2026-12-30', { rest: true }))).toBe('Recovery')
})

test('a one-day override restores only that date in a recurring rest schedule', () => {
  const plan = draft('plan', '2026-12-21', {
    end: '2027-01-18',
    schedule: [{ weekday: 0, name: 'Row' }],
    rests: [
      { start: '2026-12-28', weekday: 0, rest: true },
      { start: '2027-01-04', end: '2027-01-04', rest: false },
    ],
  })
  expect(scheduled(plan, '2026-12-21')).toHaveLength(1)
  expect(scheduled(plan, '2026-12-28')).toHaveLength(0)
  expect(scheduled(plan, '2027-01-04')).toHaveLength(1)
  expect(scheduled(plan, '2027-01-11')).toHaveLength(0)
})
