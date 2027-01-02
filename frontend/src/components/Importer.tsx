import { placementFor } from './placements'
import { useState, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileJson, Copy, Download, History, Check, CircleAlert } from 'lucide-react'
import { api, useSite } from '../services/api'
import { MediaEditor } from './MediaEditor'
import { Modal } from './Common'
import { ContentPlaceholder } from './ContentPlaceholder'
import type { Asset } from '../types'
import './importer.css'

type Row = Record<string, unknown>
type Field = {
  type: string
  required: boolean
  choices: string[]
  help: string
  example: unknown
  max?: number
}
type Spec = {
  fields: Record<string, Field>
  example: { records: Row[]; operation: string }
  document: object
  slugs: string[]
}
type Result = {
  index: number
  action: string
  warning?: string
  error?: string
  before?: Row
  after?: Row
}
type Review = { rows: Result[]; ticket: string; photos: Record<string, string> }
type Batch = {
  id: string
  section: string
  date: string
  total: number
  created_count: number
  updated_count: number
  skipped: number
  failed: number
  rolled_back?: string
}
type Modes = Record<string, string>
type FileAsset = Asset & { hidden: boolean; status: string }
const fieldName = (k: string) => k.replaceAll('_', ' ')
const show = (v: unknown): string =>
  v === null || v === undefined || v === ''
    ? '—'
    : Array.isArray(v)
      ? v.map(show).join('\n')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : typeof v === 'boolean'
          ? v
            ? 'Yes'
            : 'No'
          : String(v)
function previewLabel(kind: string, key: string) {
  if (key === 'title' && ['athletes', 'community'].includes(kind)) return 'Name'
  if (key === 'category' && ['athletes', 'community'].includes(kind)) return 'Level'
  if (key === 'body')
    return (
      new Map([
        ['athletes', 'Introduction'],
        ['community', 'Experience'],
        ['faq', 'Answer'],
        ['settings', 'Setting value'],
        ['locations', 'Address'],
        ['skills', 'Prerequisites'],
      ]).get(kind) || 'Description'
    )
  if (key === 'steps')
    return (
      new Map([
        ['athletes', 'Unlocked skills'],
        ['skills', 'Progression'],
        ['locations', 'Schedule'],
        ['programs', 'Weekly plan'],
      ]).get(kind) || 'Steps'
    )
  if (key === 'details' && kind === 'athletes') return 'About'
  if (key === 'price') return 'Price (PKR)'
  if (key === 'starts') return 'Start time'
  if (key === 'extras') return 'Extra photos'
  return fieldName(key)
}
function present(value: unknown) {
  return (
    value != null &&
    !(typeof value === 'string' && !value.trim()) &&
    !(Array.isArray(value) && !value.length)
  )
}

function report(b: Batch) {
  return (
    <>
      <time>{new Date(b.date).toLocaleString()}</time>
      <div className="importCounts">
        {[
          ['Submitted', b.total],
          ['Created', b.created_count],
          ['Updated', b.updated_count],
          ['Skipped', b.skipped],
          ['Failed', b.failed],
        ].map(([label, n]) => (
          <span key={label}>
            <b>{n}</b> {label}
          </span>
        ))}
      </div>
    </>
  )
}

function EditRecord({
  kind,
  row,
  spec,
  close,
  save,
  assets,
  refresh,
  update,
}: {
  kind: string
  row: Row
  spec: Spec
  close: () => void
  save: (v: Row) => void
  assets: FileAsset[]
  refresh: () => Promise<unknown>
  update: boolean
}) {
  const [draft, set] = useState<Row>(() =>
    Object.fromEntries(Object.entries(row).filter(([k]) => Object.hasOwn(spec.fields, k))),
  )
  const [uploading, block] = useState(false)
  function change(k: string, v: unknown) {
    set((prev) =>
      Object.fromEntries([
        ...Object.entries(prev).filter(([name]) => name !== k),
        ...(v === undefined ? [] : [[k, v]]),
      ]),
    )
  }
  return (
    <Modal label="Edit import record" close={close}>
      <h2>Edit record</h2>
      <p>
        Leave optional fields unused to keep existing values. Saving edits runs validation again.
      </p>
      {Object.keys(row).some((k) => !Object.hasOwn(spec.fields, k)) && (
        <p role="alert">Unsupported fields will be removed.</p>
      )}
      {Object.entries(spec.fields).map(([k, f]) => {
        const v = Reflect.get(draft, k)
        const val =
          v == null
            ? ''
            : Array.isArray(v)
              ? v.map(show).join('\n')
              : typeof v === 'object'
                ? ''
                : String(v)
        const label = fieldName(k) + ((!update && f.required) || k === 'slug' ? ' *' : '')
        const media = ['image', 'video', 'images'].includes(f.type)
        const lines = ['list', 'images'].includes(f.type)
        const files = assets.filter(
          (a) =>
            a.status === 'ready' &&
            !a.hidden &&
            a.file?.split('?')[0].endsWith(f.type === 'video' ? '.mp4' : '.webp'),
        )
        const add = (id: string) => change(k, lines ? [...(Array.isArray(v) ? v : []), id] : id)
        return (
          <div key={k} className="importField">
            <label>
              {label}
              {f.type === 'boolean' || f.choices.length ? (
                <select
                  value={val}
                  onChange={(e) =>
                    change(
                      k,
                      !e.target.value
                        ? undefined
                        : f.type === 'boolean'
                          ? e.target.value === 'true'
                          : e.target.value,
                    )
                  }
                >
                  <option value="">Leave unchanged</option>
                  {(f.type === 'boolean' ? ['true', 'false'] : f.choices).map((c) => (
                    <option key={c} value={c}>
                      {c === 'true' ? 'Yes' : c === 'false' ? 'No' : c}
                    </option>
                  ))}
                </select>
              ) : lines || ['body', 'details'].includes(k) ? (
                <textarea
                  rows={4}
                  value={val}
                  onChange={(e) => change(k, lines ? e.target.value.split('\n') : e.target.value)}
                />
              ) : (
                <input
                  type={['integer', 'number'].includes(f.type) ? 'number' : 'text'}
                  step={f.type === 'number' ? '0.01' : undefined}
                  value={val}
                  onChange={(e) =>
                    change(
                      k,
                      e.target.type === 'number'
                        ? e.target.value === ''
                          ? undefined
                          : Number(e.target.value)
                        : e.target.value,
                    )
                  }
                />
              )}
              <small>
                {f.help}
                {lines ? ' Use one line per item.' : ''}
              </small>
            </label>
            {media && (
              <>
                <select
                  aria-label={'Choose ' + k + ' from library'}
                  value=""
                  onChange={(e) => {
                    if (e.target.value) add(e.target.value)
                  }}
                >
                  <option value="">Choose from Media library</option>
                  {files.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.alt} · {a.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
                <details>
                  <summary>Upload a new {f.type === 'video' ? 'video' : 'photo'}</summary>
                  <MediaEditor
                    placement={placementFor(kind + '/' + String(draft.slug || ''))}
                    label={'Upload ' + k}
                    video={f.type === 'video'}
                    block={block}
                    onAttach={async (id) => {
                      await refresh()
                      add(id)
                    }}
                  />
                </details>
              </>
            )}
            {v !== undefined && k !== 'slug' && (
              <button type="button" className="action" onClick={() => change(k, undefined)}>
                Omit {fieldName(k)}
              </button>
            )}
          </div>
        )
      })}
      <div className="buttons">
        <button
          className="btn"
          disabled={uploading}
          onClick={() =>
            save(
              Object.fromEntries(
                Object.entries(draft).map(([k, v]) => [
                  k,
                  Array.isArray(v) ? v.filter((i) => String(i).trim()) : v,
                ]),
              ),
            )
          }
        >
          Save and validate
        </button>
        <button onClick={close}>Cancel</button>
      </div>
    </Modal>
  )
}

export function Importer({ labels }: { labels: Record<string, string> }) {
  const client = useQueryClient()
  const { items } = useSite()
  const templates = useQuery({
    queryKey: ['imports', 'templates'],
    queryFn: ({ signal }) =>
      api<Record<string, Spec>>('imports/templates', undefined, 'GET', signal),
  })
  const history = useQuery({
    queryKey: ['imports', 'history'],
    queryFn: ({ signal }) => api<Batch[]>('imports/history', undefined, 'GET', signal),
  })
  const [kind, select] = useState('faq'),
    [source, setSource] = useState(''),
    [busy, progress] = useState(''),
    [error, fail] = useState(''),
    [note, say] = useState(''),
    [approved, approve] = useState<number[]>([]),
    [review, setReview] = useState<Review>(),
    [edit, open] = useState<number>(),
    [rights, permit] = useState(false),
    [skip, ignore] = useState<number[]>([]),
    [modes, choose] = useState<Modes>({}),
    [batch, result] = useState<Batch>(),
    [past, viewHistory] = useState(false)
  const library = useQuery({
    queryKey: ['admin', 'media'],
    queryFn: ({ signal }) => api<FileAsset[]>('admin/media', undefined, 'GET', signal),
    enabled:
      edit !== undefined ||
      !!review?.rows.some(({ before, after }) =>
        [before, after].some((row) => row?.image || row?.video || present(row?.extras)),
      ),
  })
  const panel = useRef<HTMLDivElement>(null)
  const spec: Spec | undefined = templates.data && Reflect.get(templates.data, kind)
  function reset(text = '') {
    setSource(text)
    approve([])
    fail('')
    say('')
    setReview(undefined)
    open(undefined)
    ignore([])
    choose({})
    result(undefined)
    permit(false)
  }
  function focus() {
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }))
  }
  function download(copy: boolean) {
    const content = JSON.stringify(spec?.document, null, 2)
    if (copy) {
      navigator.clipboard
        ?.writeText(content)
        .then(() => say('Template copied. Paste it into your AI tool.'))
        .catch(() => fail('Copy unavailable. Download the template instead.'))
      if (!navigator.clipboard) fail('Download the template instead.')
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    a.download = kind + '-template.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  async function read(file?: File) {
    if (!file) return
    reset()
    if (!file.name.toLowerCase().endsWith('.json') || file.size > 1000000) {
      fail('Choose a .json file of at most 1 MB.')
      return
    }
    try {
      progress('Reading file…')
      setSource(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
      say(file.name + ' loaded. Select Validate and preview.')
    } catch {
      fail('Choose a readable UTF-8 JSON file.')
    } finally {
      progress('')
    }
  }
  async function validate(text = source, skips = skip, policies = modes, target?: number) {
    approve([])
    fail('')
    say('')
    progress('Checking records…')
    setReview(undefined)
    open(undefined)
    setSource(text)
    ignore(skips)
    choose(policies)
    try {
      if (new TextEncoder().encode(text).length > 1000000)
        throw Error('Split your file into batches of at most 1 MB.')
      const args = { section: kind, text, skip: skips, modes: policies }
      let checked = await api<Review>('imports/preview', args)
      const records = JSON.parse(text.trimStart()).records
      const urls = new Set<string>()
      for (const { index, action } of checked.rows) {
        const r = records.at(index)
        if (action === 'skip' || !r) continue
        for (const value of [r.image, ...(Array.isArray(r.extras) ? r.extras : [])])
          if (typeof value === 'string' && value.trim().startsWith('https://'))
            urls.add(value.trim())
      }
      if (urls.size > 30)
        throw Error('Please split the file into batches of up to 30 remote images.')
      if (urls.size && rights) {
        let i = 0,
          missing = 0
        for (const url of urls) {
          progress('Checking photo ' + ++i + ' of ' + urls.size + '…')
          try {
            await api('imports/photo', { section: kind, url, rights })
          } catch {
            missing++
          }
        }
        checked = await api<Review>('imports/preview', args)
        if (missing)
          say(
            'Some photos could not be retrieved. Edit the affected records to upload a file or omit the photo.',
          )
      }
      if (urls.size && !rights)
        say('Confirm photo rights above and validate again to retrieve remote photos.')
      setReview(checked)
      if (target !== undefined)
        requestAnimationFrame(() =>
          document.getElementById('import-record-' + target)?.scrollIntoView({ block: 'center' }),
        )
      else focus()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      progress('')
    }
  }
  async function commit(undo?: Batch) {
    if (busy || (!undo && !review?.ticket)) return
    if (
      !confirm(
        undo
          ? 'Reverse this batch? New entries will move to Trash. Updates will revert to their previous values.'
          : 'Apply the reviewed changes to ' +
              Reflect.get(labels, kind) +
              '? Published entries will be public immediately.',
      )
    )
      return
    progress(undo ? 'Reversing batch…' : 'Saving all approved records…')
    fail('')
    say('')
    try {
      const saved = await api<Batch>(
        'imports/' + (undo ? 'rollback' : 'confirm'),
        undo
          ? { id: undo.id }
          : { section: kind, text: source, modes, skip, ticket: review?.ticket },
      )
      if (!undo) {
        reset()
        result(saved)
      } else {
        result(undefined)
        say('Batch reversed.')
      }
      await Promise.all(
        ['imports', 'admin', 'site'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      )
      focus()
    } catch (e) {
      fail((e as Error).message)
      window.scrollTo(0, 0)
      await history.refetch()
    } finally {
      progress('')
    }
  }
  const doc = review ? JSON.parse(source.trimStart()) : null
  const accepted = review?.rows.filter((r) => r.action === 'create' || r.action === 'update') || []
  const failures = review?.rows.filter((r) => r.error).length || 0
  const files = library.data || []
  function value(k: string, v: unknown) {
    if (k === 'location')
      return items.find((i) => i.kind === 'locations' && i.id === v)?.title || show(v)
    if (['image', 'video', 'extras'].includes(k) && present(v))
      return (Array.isArray(v) ? v : [v]).map((id) => {
        const a = files.find((item) => item.id === id)
        const src =
          (review &&
            typeof id === 'string' &&
            Object.hasOwn(review.photos, id) &&
            Reflect.get(review.photos, id)) ||
          a?.small ||
          a?.file
        return (
          <div key={show(id)}>
            {src &&
              (k === 'video' ? (
                <video controls preload="none" src={a?.file} />
              ) : (
                <img alt={a?.alt || 'Preview'} src={src} loading="lazy" />
              ))}
            {a?.alt || show(id)}
          </div>
        )
      })
    return show(v)
  }
  return (
    <div className="importer">
      <div className="buttons">
        <button
          className={!past ? 'btn' : 'btn outlineBtn'}
          disabled={!!busy}
          onClick={() => {
            viewHistory(false)
            result(undefined)
          }}
        >
          <FileJson size={18} /> New import
        </button>
        <button
          disabled={!!busy}
          className={past ? 'btn' : 'btn outlineBtn'}
          onClick={() => {
            viewHistory(true)
            history.refetch()
          }}
        >
          <History size={18} /> Import History
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {busy && (
        <div role="status" className="importProgress">
          <progress />
          {busy}
        </div>
      )}
      {past ? (
        <>
          <h2>Import History</h2>
          <p>
            Latest 100 batches. Rollback stops if a record changed or has linked bookings or events.
            Media stays in the library.
          </p>
          {history.error && <p role="alert">{history.error.message}</p>}
          {history.isLoading && <p>Loading history…</p>}
          {history.data?.length === 0 && <p>No imports yet.</p>}
          {history.data?.map((b) => (
            <article className="importCard" key={b.id}>
              <h3>{Reflect.get(labels, b.section)}</h3>
              {report(b)}
              {b.rolled_back ? (
                <p>Reversed {new Date(b.rolled_back).toLocaleString()}</p>
              ) : (
                !!(b.created_count + b.updated_count) && (
                  <button className="btn outlineBtn" disabled={!!busy} onClick={() => commit(b)}>
                    Roll back batch
                  </button>
                )
              )}
            </article>
          ))}
        </>
      ) : batch ? (
        <div className="importCard" ref={panel} role="status">
          <h2>Import complete</h2>
          <h3>{Reflect.get(labels, batch.section)}</h3>
          {report(batch)}
          <button className="btn" onClick={() => reset()}>
            Start another import
          </button>
        </div>
      ) : (
        <>
          {templates.error && <p role="alert">{templates.error.message}</p>}
          {templates.isLoading && <p>Loading templates…</p>}
          {spec && (
            <>
              <fieldset disabled={!!busy} className="importSetup">
                <div className="importCard">
                  <div className="eyebrow">01 · Prepare</div>
                  <h2>Choose a section</h2>
                  <label>
                    Import into
                    <select
                      value={kind}
                      onChange={(e) => {
                        if (!source || confirm('Discard this import and change section?')) {
                          select(e.target.value)
                          reset()
                        }
                      }}
                    >
                      {Object.keys(templates.data || {}).map((k) => (
                        <option key={k} value={k}>
                          {Reflect.get(labels, k)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Give the template to your AI tool. Ask for a completed JSON file using your
                    information. A slug is the unique name in an address, such as planche. Keep it
                    unchanged for updates.
                  </p>
                  <div className="buttons">
                    <button className="btn" onClick={() => download(false)}>
                      <Download size={16} />
                      Download JSON Template
                    </button>
                    <button className="btn outlineBtn" onClick={() => download(true)}>
                      <Copy size={16} />
                      Copy JSON Syntax
                    </button>
                  </div>
                  <details>
                    <summary>View fields and example</summary>
                    {!!spec.slugs.length && <p>Existing slugs · {spec.slugs.join(', ')}</p>}
                    {Object.entries(spec.fields).map(([name, f]) => (
                      <p key={name}>
                        <strong>
                          {fieldName(name)} · {f.type} {f.required ? ' · required' : ''}
                        </strong>
                        <br />
                        {f.help} {f.choices.join(', ')}
                      </p>
                    ))}
                    <pre>{JSON.stringify(spec.example, null, 2)}</pre>
                    <button
                      className="action"
                      onClick={() => reset(JSON.stringify(spec.example, null, 2))}
                    >
                      Use example
                    </button>
                  </details>
                </div>
                <div className="importCard">
                  <div className="eyebrow">02 · Validate</div>
                  <h2>Upload or paste</h2>
                  <p>
                    Up to 100 records in a 1 MB JSON file. New records stay in draft unless
                    published is true. Nothing is published during review.
                  </p>
                  <label>
                    Choose JSON file
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        read(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                  <label>
                    Paste JSON
                    <textarea
                      spellCheck={false}
                      rows={6}
                      placeholder="Paste the completed file here"
                      value={source}
                      onChange={(e) => reset(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={rights}
                      onChange={(e) => {
                        permit(e.target.checked)
                        setReview(undefined)
                      }}
                    />{' '}
                    I have permission to retrieve and publish the remote photos, including guardian
                    consent where needed.
                  </label>
                  <div className="buttons">
                    <button className="btn" disabled={!source.trim()} onClick={() => validate()}>
                      Validate and preview
                    </button>
                    {source && <button onClick={() => reset()}>Cancel import</button>}
                  </div>
                </div>
              </fieldset>
              {review && (
                <div ref={panel} className="importReview" inert={!!busy}>
                  <div className="eyebrow">03 · Review</div>
                  <h2>Review changes</h2>
                  {note && <p className="importWarn">{note}</p>}
                  {library.error && (
                    <p role="alert">
                      Media library unavailable. Check your connection before choosing files.
                    </p>
                  )}
                  <p role="status">
                    {accepted.length} ready · {failures} need correction ·{' '}
                    {review.rows.length - accepted.length - failures} skipped
                  </p>
                  <p>
                    Confirm all ready records together, or use Approve to review each one. If you
                    start individual approvals, approve every included record. Editing or skipping
                    starts a fresh review.
                  </p>
                  {review.rows.map((r) => {
                    const i = r.index,
                      raw = doc.records.at(i) || {},
                      prior = r.before
                    const fields = r.after || (typeof raw === 'object' ? raw : {})
                    const mode = Reflect.get(modes, String(i)) || doc.operation
                    const current: Row = { ...prior, ...fields }
                    const available = Object.entries(current).filter(
                      ([name, v]) =>
                        (Object.hasOwn(spec.fields, name) || Object.hasOwn(fields, name)) &&
                        (present(v) || Object.hasOwn(fields, name)),
                    )
                    const missing = Object.keys(spec.fields).filter(
                      (name) => !present(Reflect.get(current, name)),
                    )
                    const hasPhoto = !!spec.fields.image
                    const cover =
                      current.image || (Array.isArray(current.extras) && current.extras[0])
                    const imageUrl =
                      typeof cover === 'string' && Object.hasOwn(review.photos, cover)
                        ? Reflect.get(review.photos, cover)
                        : files.find((a) => a.id === cover)?.small ||
                          files.find((a) => a.id === cover)?.file
                    return (
                      <article
                        id={'import-record-' + i}
                        className="importCard"
                        key={i}
                        aria-label={'Record ' + (i + 1)}
                      >
                        <div className="importMeta">
                          <span>Record {i + 1}</span>
                          <b>{r.action}</b>
                        </div>
                        <div className="importIdentity">
                          {hasPhoto && r.action !== 'skip' && (
                            <div className="importPortrait">
                              {imageUrl ? (
                                <img src={imageUrl} alt="Record preview" loading="lazy" />
                              ) : (
                                <ContentPlaceholder kind={kind} />
                              )}
                              <small>
                                {imageUrl
                                  ? 'Photo supplied'
                                  : cover
                                    ? 'Photo unavailable'
                                    : 'Default placeholder'}
                              </small>
                            </div>
                          )}
                          <div>
                            <h3>{show(current.title || current.slug)}</h3>
                            {r.after && (
                              <p className="importPublication">
                                {current.published ? 'Public after confirmation' : 'Saved as draft'}
                              </p>
                            )}
                            {prior && (
                              <p>
                                Only supplied fields change. Existing values are kept when omitted.
                              </p>
                            )}
                          </div>
                        </div>
                        {r.error && (
                          <p role="alert">
                            <CircleAlert size={16} /> Record {i + 1} · {r.error}
                          </p>
                        )}
                        {r.warning && <p className="importWarn">{r.warning}</p>}
                        {r.action !== 'skip' && (
                          <>
                            <dl>
                              {available.map(([key, v]) => (
                                <div key={key}>
                                  <dt>
                                    {previewLabel(kind, key)}
                                    {prior && !Object.hasOwn(fields, key) && <small>Kept</small>}
                                  </dt>
                                  <dd>
                                    {prior && show(Reflect.get(prior, key)) !== show(v) && (
                                      <div className="importBefore">
                                        Previous · {value(key, Reflect.get(prior, key))}
                                      </div>
                                    )}
                                    {key === 'image' && imageUrl ? (
                                      <span>{files.find((a) => a.id === v)?.alt || show(v)}</span>
                                    ) : (
                                      value(key, v)
                                    )}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                            {missing.length > 0 && (
                              <div className="importMissing">
                                <strong>Not provided</strong>
                                <div>
                                  {missing.map((name) => (
                                    <span key={name}>{previewLabel(kind, name)}</span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                        <div className="importActions">
                          <label>
                            Matching slug
                            <select
                              value={mode}
                              onChange={(e) =>
                                validate(source, skip, { ...modes, [i]: e.target.value }, i)
                              }
                            >
                              <option value="create">Create new</option>
                              <option value="skip">Skip if existing</option>
                              <option value="update">Update existing</option>
                            </select>
                          </label>
                          {r.after && (
                            <button
                              className={approved.includes(i) ? 'btn' : 'btn outlineBtn'}
                              aria-pressed={approved.includes(i)}
                              onClick={() =>
                                approve((current) =>
                                  current.includes(i)
                                    ? current.filter((n) => n !== i)
                                    : [...current, i],
                                )
                              }
                            >
                              {approved.includes(i) ? 'Approved' : 'Approve'}
                            </button>
                          )}
                          <button className="btn outlineBtn" onClick={() => open(i)}>
                            Edit
                          </button>
                          <button
                            className="action"
                            onClick={() =>
                              validate(
                                source,
                                skip.includes(i) ? skip.filter((n) => n !== i) : [...skip, i],
                                modes,
                                i,
                              )
                            }
                          >
                            {skip.includes(i) ? 'Include record' : 'Skip record'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                  <div className="importFooter">
                    {approved.length > 0 && (
                      <span>
                        {approved.length} of {accepted.length} approved
                      </span>
                    )}
                    <button
                      className="btn"
                      disabled={
                        !!busy ||
                        !review.ticket ||
                        !accepted.length ||
                        (approved.length > 0 && approved.length !== accepted.length)
                      }
                      onClick={() => commit()}
                    >
                      <Check size={18} />
                      Confirm import ({accepted.length})
                    </button>
                    <button disabled={!!busy} onClick={() => reset()}>
                      Cancel import
                    </button>
                  </div>
                  {edit !== undefined && (
                    <EditRecord
                      kind={kind}
                      row={doc.records.at(edit) || {}}
                      spec={spec}
                      assets={files}
                      update={(Reflect.get(modes, String(edit)) || doc.operation) === 'update'}
                      close={() => open(undefined)}
                      refresh={() => library.refetch()}
                      save={(v) => {
                        doc.records.splice(edit, 1, v)
                        validate(JSON.stringify(doc), skip, modes, edit)
                      }}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
