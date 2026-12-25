import { PageCopy } from '../components/PageCopy'
import { useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Menu, Plus } from 'lucide-react'
import { api, upload, useSite } from '../services/api'
import { Modal, Photo } from '../components/Common'
import type { Asset, Item } from '../types'
type Row = Partial<Item> & {
  id: string
  name?: string
  role?: string
  active?: boolean
  approved?: boolean
  status?: string
  usage?: string[]
  file?: string
  alt?: string
  action?: string
  image?: string
  extras?: string[]
  original?: string
}
type Overview = { counts: Record<string, number>; recent: { action: string; created: string }[] }
const sections: Record<string, string> = {
  overview: 'Overview',
  homepage: 'Homepage',
  pages: 'Pages',
  settings: 'Brand settings',
  skills: 'Skills',
  movements: 'Movements',
  programs: 'Programs',
  athletes: 'Athletes',
  members: 'Members',
  applications: 'Join applications',
  events: 'Events',
  registrations: 'Registrations',
  gallery: 'Gallery',
  reels: 'Reels',
  shop: 'Shop',
  media: 'Media library',
  locations: 'Locations',
  faq: 'FAQ',
  activities: 'Activities',
  achievements: 'Achievements',
  messages: 'Contact messages',
  social: 'Social links',
  navigation: 'Navigation',
  seo: 'SEO',
  staff: 'Staff and roles',
  audit: 'Audit log',
}
const restricted =
  'members applications registrations messages settings social navigation seo audit athletes'.split(
    ' ',
  )
const readOnly = 'applications members registrations messages audit athletes'.split(' ')
const fields: Record<string, string> = {
  skills: 'Prerequisites',
  events: 'Description',
  locations: 'Address',
  faq: 'Answer',
  settings: 'Override value',
  seo: 'Meta description',
}
function title(row: Row) {
  return row.title || row.name || row.alt || row.action || row.id
}
function Editor({
  section,
  row,
  close,
}: {
  section: string
  row: Row
  close: (saved?: boolean) => void
}) {
  const query = useQueryClient(),
    { items } = useSite()
  const [saving, setSaving] = useState(false)
  const [error, fail] = useState(''),
    [progress, update] = useState(0),
    [dirty, setDirty] = useState(false)
  const [preview, show] = useState<Data>(),
    [image, select] = useState(row.image || ''),
    [filter, search] = useState('')
  type Data = Record<string, string | number | boolean | null | string[]>
  const media = section === 'media',
    staff = section === 'staff'
  const {
    data: assets = [],
    isLoading: loadingAssets,
    error: assetError,
    refetch: reloadAssets,
  } = useQuery({
    queryKey: ['admin', 'media'],
    queryFn: () => api<(Asset & { status: string })[]>('admin/media'),
    enabled: !media && !staff,
  })
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  function cancel() {
    if (saving) return
    if (!dirty || confirm('Discard unsaved changes?')) close()
  }
  function value(k: string) {
    return String(Reflect.get(row, k) ?? '')
  }
  function input(k: string, label: string, type = 'text', required = false) {
    const current =
      k === 'starts' && row.starts
        ? new Date(Date.parse(row.starts) + 18000000).toISOString().slice(0, 16)
        : value(k)
    return (
      <label>
        {label}
        {type === 'textarea' ? (
          <textarea name={k} defaultValue={current} rows={4} />
        ) : (
          <input name={k} type={type} defaultValue={current} required={required} />
        )}
      </label>
    )
  }
  function check(k: string, label: string) {
    return (
      <label>
        <input type="checkbox" name={k} defaultChecked={!!Reflect.get(row, k)} /> {label}
      </label>
    )
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saving || loadingAssets || assetError) return
    setSaving(true)
    fail('')
    const form = new FormData(e.currentTarget)
    const path = 'admin/' + section + (row.id ? '/' + row.id : '')
    try {
      if (media) {
        if (!form.get('x')) form.set('x', '50')
        if (!form.get('y')) form.set('y', '50')
        if (!(form.get('upload') as File).size) form.delete('upload')
        form.set('hidden', String(form.has('hidden')))
        await upload(path, form, update)
      } else {
        const data: Data = Object.create(null)
        for (const [k, v] of form.entries()) data[k] = String(v)
        for (const c of e.currentTarget.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
          data[c.name] = c.checked
        if (!staff) {
          data.image = image || null
          data.extras = form.getAll('extras').map(String)
          for (const field of ['starts', 'capacity', 'location', 'price'])
            if (data[field] === '') data[field] = null
          if (data.starts) data.starts = String(data.starts) + ':00+05:00'
          data.position = Number(data.position || 0)
        }
        if ((e.nativeEvent as SubmitEvent).submitter?.id === 'preview') {
          show(data)
          return
        }
        await api(path, data, row.id ? 'PATCH' : 'POST')
      }
      await query.invalidateQueries({ queryKey: ['admin'] })
      await query.invalidateQueries({ queryKey: ['site'] })
      close(true)
    } catch (e) {
      fail((e as Error).message)
      update(0)
    } finally {
      setSaving(false)
    }
  }
  const isPage = section === 'pages'
  const labels = section === 'homepage' && row.slug === 'hero'
  return (
    <Modal close={cancel} label="Edit record">
      <h2>{sections[section]}</h2>
      <form onSubmit={submit} onChange={() => setDirty(true)}>
        {media ? (
          <>
            <Photo asset={row as Asset} />
            {input('alt', 'Alternative text', 'text', true)}
            {input('description', 'Description', 'textarea')}
            {input('category', 'Category (use gallery for video)')}
            {input('x', 'Horizontal focal point · 0–100', 'number')}
            {input('y', 'Vertical focal point · 0–100', 'number')}
            {check('hidden', 'Hide from public pages')}
            <label>
              Upload or replace
              <input
                name="upload"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                required={!row.id}
              />
            </label>
            <label>
              <input type="checkbox" name="permission" value="yes" /> I have publication rights and
              guardian consent for minors.
            </label>
            <p>Used by {row.usage?.join(', ') || 'no entries'}</p>
            {progress > 0 && <progress value={progress} max="100" />}
          </>
        ) : staff ? (
          <>
            {!row.id && (
              <>
                {input('name', 'Name', 'text', true)}
                {input('email', 'Email', 'email', true)}
                {input('password', 'Initial password', 'password', true)}
              </>
            )}
            <label>
              Role
              <select name="role" defaultValue={row.role}>
                <option>editor</option>
                <option>admin</option>
                <option>owner</option>
              </select>
            </label>
          </>
        ) : (
          <>
            {input('title', 'Title', 'text', true)}
            {isPage && row.id ? (
              <p>Page address · /{row.slug}</p>
            ) : (
              input('slug', 'Slug · use lowercase letters and hyphens')
            )}
            {input('body', fields[section] || 'Description', 'textarea')}
            {!isPage && (
              <>
                {input(
                  'category',
                  labels
                    ? 'Secondary destination'
                    : section === 'locations'
                      ? 'Place query or coordinates'
                      : 'Category or level',
                )}
                {input(
                  'steps',
                  labels
                    ? 'Secondary button'
                    : section === 'locations'
                      ? 'Schedule'
                      : 'Steps or plan · one per line',
                  'textarea',
                )}
              </>
            )}
            {input(
              'details',
              labels
                ? 'Primary button'
                : section === 'skills'
                  ? 'Common mistakes'
                  : isPage
                    ? 'Page content · separate sections with a blank line'
                    : 'Details or badge',
              'textarea',
            )}
            {isPage ? null : section === 'reels' ? (
              <label>
                Instagram Reel URL
                <input
                  required
                  name="reel"
                  defaultValue={
                    row.shortcode ? 'https://www.instagram.com/reel/' + row.shortcode + '/' : ''
                  }
                />
              </label>
            ) : (
              input('link', 'Link')
            )}
            {section === 'events' && (
              <>
                {input('starts', 'Start · Pakistan time', 'datetime-local', true)}
                {input('capacity', 'Places', 'number', true)}
                <label>
                  Location
                  <select name="location" defaultValue={row.location || ''}>
                    <option value="">None</option>
                    {items
                      .filter((i) => i.kind === 'locations')
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            {section === 'shop' && (
              <>
                {input('price', 'Price in PKR')}
                {check('show_price', 'Show price')}
              </>
            )}
            {input('position', 'Display order', 'number')}
            <Photo asset={assets.find((a) => a.id === image)} />
            <label>
              Find media
              <input value={filter} onChange={(e) => search(e.target.value)} />
            </label>
            <label>
              Change image
              <select value={image} onChange={(e) => select(e.target.value)}>
                <option value="">No image</option>
                {assets
                  .filter(
                    (a) =>
                      a.id === image ||
                      (a.status === 'ready' && a.alt.toLowerCase().includes(filter.toLowerCase())),
                  )
                  .map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.alt} · {a.id.slice(0, 4)}
                    </option>
                  ))}
              </select>
            </label>
            {row.original && (
              <button
                type="button"
                className="action"
                onClick={() => {
                  select(assets.find((a) => a.slot === row.original)?.id || '')
                  setDirty(true)
                }}
              >
                Restore default
              </button>
            )}
            <label>
              Extra images
              <select name="extras" multiple defaultValue={row.extras || []}>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.alt}
                  </option>
                ))}
              </select>
            </label>
            {!isPage && (
              <>
                {check('featured', 'Featured')}
                {check('sample', 'Sample')}
              </>
            )}
            {check('published', 'Published')}
            <button id="preview" className="action">
              Preview
            </button>
            {preview && (
              <div className="panel">
                <Photo asset={assets.find((a) => a.id === image)} />
                <h2>{preview.title}</h2>
                <p>{preview.body}</p>
                <p>{preview.steps}</p>
                <p>{preview.details}</p>
              </div>
            )}
          </>
        )}
        {assetError && (
          <p role="alert">
            Media could not load.{' '}
            <button type="button" onClick={() => reloadAssets()}>
              Retry media
            </button>
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          <button disabled={saving || loadingAssets || !!assetError} className="btn">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="action" onClick={cancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
export default function Admin() {
  const { user } = useSite(),
    query = useQueryClient()
  const [section, choose] = useState('overview'),
    [edit, set] = useState<Row>(),
    [drawer, toggle] = useState(false)
  const [search, filter] = useState(''),
    [status, select] = useState(''),
    [page, go] = useState(0),
    [sort, order] = useState(false),
    [message, say] = useState(''),
    [error, fail] = useState('')
  const {
    data,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: ['admin', section],
    queryFn: () => api<Row[] | Overview>('admin/' + section),
    refetchInterval: section === 'media' ? 5000 : false,
  })
  const rows = Array.isArray(data)
    ? data.filter(
        (r) =>
          JSON.stringify(r).toLowerCase().includes(search.toLowerCase()) &&
          (!status || (r.deleted ? 'Trash' : r.published ? 'Published' : 'Draft') === status),
      )
    : []
  if (sort) rows.sort((a, b) => title(a).localeCompare(title(b)))
  async function change(id: string, body?: object, confirmText = '') {
    if (confirmText && !confirm(confirmText)) return
    say('')
    fail('')
    try {
      await api('admin/' + section + (id ? '/' + id : ''), body, body ? 'PATCH' : 'DELETE')
      await query.invalidateQueries()
      say('Changes saved.')
      fail('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const overview = useSite().items.find((i) => i.kind === 'pages' && i.slug === 'admin')
  const nav = (
    <nav>
      {Object.entries(sections)
        .filter(
          ([k]) =>
            !(restricted.includes(k) && user?.role === 'editor') &&
            (k !== 'staff' || user?.role === 'owner'),
        )
        .map(([k, v]) => (
          <button
            key={k}
            className={k === section ? 'current' : ''}
            onClick={() => {
              choose(k)
              toggle(false)
              filter('')
              go(0)
              select('')
              say('')
              fail('')
            }}
          >
            {v}
          </button>
        ))}
      <Link className="action" to="/account">
        My security
      </Link>
    </nav>
  )
  return (
    <div className="dashboard wrap">
      <aside>{nav}</aside>
      <div>
        <button
          className="mobile icon"
          aria-label="Dashboard sections"
          onClick={() => toggle(true)}
        >
          <Menu />
        </button>
        {drawer && (
          <Modal drawer label="Sections" close={() => toggle(false)}>
            {nav}
          </Modal>
        )}
        <div className="sectionHead">
          <h1>{section === 'overview' && overview ? overview.title : sections[section]}</h1>
          {!readOnly.includes(section) && section !== 'overview' && (
            <button className="btn" onClick={() => set({ id: '' })}>
              <Plus /> New
            </button>
          )}
        </div>
        {section === 'overview' && <PageCopy page={overview} image />}
        {section === 'pages' && (
          <p>
            Change page titles, text and images here. Use Homepage for the home page and the
            matching section for individual skills, programs, events and products. Search by page
            address or title.
          </p>
        )}
        {isLoading && <p>Loading…</p>}
        {error && <p role="alert">{error}</p>}
        {loadError && (
          <p role="alert">
            {loadError.message} <button onClick={() => refetch()}>Retry</button>
          </p>
        )}
        <p role="status">{message}</p>
        {data && !Array.isArray(data) && (
          <>
            <div className="stats">
              {Object.entries(data.counts).map(([k, v]) => (
                <div className="panel" key={k}>
                  {k}
                  <h2>{v}</h2>
                </div>
              ))}
            </div>
            {user?.role !== 'editor' && (
              <button
                className="btn"
                onClick={() => change('', { unpublish: true }, 'Unpublish all samples?')}
              >
                Unpublish all samples
              </button>
            )}
            <h2>Recent activity</h2>
            {data.recent.map((r, i) => (
              <p key={i}>
                {new Date(r.created).toLocaleString()} · {r.action}
              </p>
            ))}
          </>
        )}
        {Array.isArray(data) && (
          <>
            <div className="filters">
              <input
                aria-label="Search records"
                placeholder="Search"
                value={search}
                onChange={(e) => {
                  filter(e.target.value)
                  go(0)
                }}
              />
              <select
                aria-label="Publication"
                value={status}
                onChange={(e) => {
                  select(e.target.value)
                  go(0)
                }}
              >
                <option value="">All records</option>
                <option>Draft</option>
                <option>Published</option>
                <option>Trash</option>
              </select>
              <button onClick={() => order(!sort)}>{sort ? 'Default' : 'A–Z'}</button>
            </div>
            {!rows.length && <p>No records found.</p>}
            {rows.slice(page * 10, page * 10 + 10).map((row) => (
              <article className="adminRow" key={row.id}>
                <div>
                  {row.file && <Photo asset={row as Asset} />}
                  <strong>{title(row)}</strong>
                  {section === 'pages' && (
                    <p>
                      {row.published && !row.deleted ? (
                        <Link className="action" target="_blank" rel="noopener" to={'/' + row.slug}>
                          /{row.slug} ↗
                        </Link>
                      ) : (
                        '/' + row.slug
                      )}
                    </p>
                  )}{' '}
                  <small>
                    {row.deleted
                      ? 'Trash'
                      : row.published
                        ? 'Published'
                        : row.status || (row.kind ? 'Draft' : '')}
                  </small>
                  {readOnly.includes(section) && (
                    <details>
                      <summary>Details</summary>
                      {Object.entries(row).map(([k, v]) => (
                        <p key={k}>
                          {k} · {String(v)}
                        </p>
                      ))}
                    </details>
                  )}
                </div>
                <div className="rowActions">
                  {!readOnly.includes(section) && <button onClick={() => set(row)}>Edit</button>}
                  {row.kind &&
                    (row.deleted ? (
                      <button onClick={() => change(row.id, { deleted: false })}>Restore</button>
                    ) : (
                      <button onClick={() => change(row.id, { published: !row.published })}>
                        {row.published ? 'Unpublish' : 'Publish'}
                      </button>
                    ))}
                  {((row.kind && !row.deleted) || ['media', 'messages'].includes(section)) && (
                    <button onClick={() => change(row.id, undefined, 'Remove this record?')}>
                      Delete
                    </button>
                  )}
                  {section === 'applications' &&
                    ['Approved', 'Rejected', 'Pending'].map((v) => (
                      <button
                        key={v}
                        onClick={() =>
                          change(row.id, { status: v }, 'Set application to ' + v + '?')
                        }
                      >
                        {v}
                      </button>
                    ))}
                  {section === 'athletes' && (
                    <button onClick={() => change(row.id, { approved: !row.approved })}>
                      {row.approved ? 'Hide' : 'Approve'}
                    </button>
                  )}
                  {['staff', 'members'].includes(section) && row.id !== user?.id && (
                    <button
                      onClick={() =>
                        change(row.id, { active: !row.active }, 'Change account access?')
                      }
                    >
                      {row.active ? 'Disable' : 'Enable'}
                    </button>
                  )}
                </div>
              </article>
            ))}
            <div className="buttons">
              <button disabled={!page} onClick={() => go(page - 1)}>
                Previous
              </button>{' '}
              {page + 1}{' '}
              <button disabled={(page + 1) * 10 >= rows.length} onClick={() => go(page + 1)}>
                Next
              </button>
            </div>
          </>
        )}
        {edit && (
          <Editor
            row={edit}
            section={section}
            close={(saved) => {
              set(undefined)
              say(saved ? 'Saved.' : '')
            }}
          />
        )}
      </div>
    </div>
  )
}
