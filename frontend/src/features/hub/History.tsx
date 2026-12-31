import { useState } from 'react'
import { useHub, type Row } from './model'
const units = new Map([
  ['kg', 'kg'],
  ['height', 'cm'],
  ['waist', 'cm'],
  ['chest', 'cm'],
  ['seconds', 's'],
  ['minutes', 'min'],
  ['water', 'ml'],
  ['calories', 'kcal'],
  ['protein', 'g'],
  ['carbs', 'g'],
])
function describe(key: string, value: unknown) {
  const label = key.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())
  const unit = units.get(key)
  return (
    label +
    ' · ' +
    (typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)) +
    (unit && key !== 'kg' ? ' ' + unit : '')
  )
}
export function History({
  range,
  edit,
  remove,
  records,
  reuse,
}: {
  range: string
  edit: (r: Row) => void
  remove: (id: string) => void
  records: Row[]
  reuse?: (r: Row) => void
}) {
  const [page, set] = useState(0)
  const { data, error } = useHub<Row[]>('history?' + range + '&page=' + page)
  if (!data) return <p>{error?.message || 'Reading journal…'}</p>
  return (
    <>
      {!data.length && <p>No more entries for these dates.</p>}
      {data.map((r) => (
        <details key={r.id}>
          <summary>
            {r.day} · {r.kind} · {r.data.name || records.find((x) => x.id === r.parent)?.data.name}{' '}
            {r.data.stage}
          </summary>
          {Object.entries(r.data).map(([key, value]) =>
            Array.isArray(value) ? (
              value.map((x, i) => (
                <p key={key + i}>
                  {Object.entries(x)
                    .map(([k, v]) => describe(k, v))
                    .join(' · ')}
                </p>
              ))
            ) : (
              <p key={key}>{describe(key, value)}</p>
            ),
          )}
          {r.kind !== 'revision' && (
            <>
              {r.kind === 'meal' && reuse && (
                <button onClick={() => reuse(r)}>Use for today</button>
              )}
              <button onClick={() => edit(r)}>Edit entry</button>{' '}
              <button onClick={() => remove(r.id)}>Delete entry</button>
            </>
          )}
        </details>
      ))}
      {page > 0 && <button onClick={() => set(page - 1)}>Previous</button>}
      {data.length === 40 && <button onClick={() => set(page + 1)}>More entries</button>}
    </>
  )
}
