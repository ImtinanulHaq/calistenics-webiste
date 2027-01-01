import { useQuery } from '@tanstack/react-query'
import { api, useSite } from '../../services/api'
export type Values = Record<string, string | number | boolean>
export type Data = {
  time?: string
  rests?: { start: string; end?: string; weekday?: number; rest: boolean }[]
  changes?: string[][]
  goal?: string
  description?: string
  ladder?: string
  thread?: string
  sleep?: number
  gender?: string
  country?: string
  city?: string
  recovery?: string
  limitations?: string
  activity?: string
  target_weight?: number
  baseline?: number
  aim?: number
  deadline?: string
  avatar?: string
  target?: string
  quality?: string
  name?: string
  level?: string
  end?: string
  status?: string
  schedule?: Values[]
  breaks?: string[][]
  exercises?: Values[]
  goals?: Values[]
  assessment?: Values
  stage?: string
  mode?: string
  question?: string
  answer?: string
  ai?: boolean
  custom?: boolean
  rest?: boolean
  minutes?: number
}
export type Row = {
  created?: string
  id: string
  version: number
  day: string
  kind: string
  parent?: string
  source?: string
  data: Data
}
export type Summary = { zone: string; records: Row[]; today: string; ai: boolean }
export type Report = {
  comparison: Record<string, number>
  frequency: {
    name: string
    key: string
    sessions: number
    sets?: number
    reps?: number
    volume?: number
  }[]
  goals: Values[]
  programs: {
    id: string
    name: string
    status: string
    start: string
    end: string
    duration: number
    planned: number
    completed: number
    skipped: number
    partial: number
    hours: number | null
    rate: number | null
    summary: string
    changes: string[]
    related: string[]
  }[]
  insights: string[]
  targets: Record<string, number>
  distribution: Record<string, number>
  weeklySkills: Record<string, Record<string, Record<string, number>>>
  practices: Record<string, [string, string, number | null, number | null, string][]>
  counts: Record<string, number>
  calendar: Record<string, string[]>
  meals: Record<string, Record<string, number>>
  series: Record<
    string,
    {
      first: number
      current: number
      best: number
      change: number | null
      points: [string, number][]
    }
  >
  milestones: string[][]
  advice: Record<string, string>
}
export function pathFor(path: string, id?: string) {
  return 'hub/' + path + (path.includes('?') ? '&' : '?') + 'owner=' + id
}
export function useHub<T>(path: string, enabled = true) {
  const { user } = useSite()
  return useQuery({
    queryKey: ['hub', user?.id, path],
    queryFn: ({ signal }) => api<T>(pathFor(path, user?.id), undefined, 'GET', signal),
    gcTime: 0,
    enabled,
    staleTime: 0,
    retry: false,
  })
}
export const levels = ['Totally Beginner', 'Beginner', 'Intermediate', 'Advanced']
export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export function draft(
  kind: string,
  day: string,
  data: Data = {},
  parent?: string,
  source?: string,
): Row {
  return { kind, day, data, id: crypto.randomUUID(), version: 0, parent, source }
}
export const iso = (d: Date) => d.toISOString().slice(0, 10)
export const add = (day: string, n: number) => iso(new Date(Date.parse(day) + 86400000 * n))
export function monthStart(day: string, n: number) {
  const d = new Date(day)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n + 1, 0))
  last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()))
  return add(iso(last), 1)
}
export function duration(day: string, period: string) {
  if (period.endsWith('d')) return add(day, parseInt(period) - 1)
  const d = new Date(day),
    last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + parseInt(period) + 1, 0))
  if (last.getUTCDate() < d.getUTCDate()) return iso(last)
  last.setUTCDate(d.getUTCDate())
  return add(iso(last), -1)
}
export function resting(row: Row, day: string) {
  const rules = row.data.rests || []
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules.at(i)!
    if (
      day >= rule.start &&
      (rule.end ? day <= rule.end : rule.weekday === (new Date(day).getUTCDay() + 6) % 7)
    )
      return rule.rest
  }
  return false
}
export function scheduled(plan: Row, day: string) {
  if (
    resting(plan, day) ||
    day < plan.day ||
    day > (plan.data.end || '') ||
    plan.data.breaks?.some(([a, b]) => day >= a && (!b || day < b))
  )
    return []
  return (
    plan.data.schedule?.filter((e) => Number(e.weekday) === (new Date(day).getUTCDay() + 6) % 7) ||
    []
  )
}
export function template(steps: string) {
  return steps.split('\n').flatMap((line, i) => {
    const [day, ...parts] = line.split(' · ')
    const weekday = days.indexOf(day)
    const text = parts.length >= 4 ? parts[2] : parts.join(' · ') || line
    if (
      /^(rest|walk;|optional easy walk|rest or |easy walk|gentle mobility)/i.test(text) ||
      parts[0]?.startsWith('Recovery')
    )
      return []
    return text.split('; ').map((x) => ({
      weekday: weekday < 0 ? i % 7 : weekday,
      name: x.split(/\s+\d+\s*×/)[0].slice(0, 160),
      prescription: x,
      category: parts.length >= 4 ? parts[0] : 'Training',
    }))
  })
}

export function workoutState(row: Row) {
  if (row.data.rest) return 'Recovery'
  const entries = row.data.exercises || []
  if (!entries.length) return 'No exercises'
  if (entries.every((e) => e.status === 'Completed' || e.status === 'Replaced')) return 'Completed'
  if (entries.every((e) => e.status === 'Skipped')) return 'Skipped'
  if (entries.every((e) => e.status === 'Skipped' || e.status === 'Pending')) return 'Pending'
  return 'Partial'
}
