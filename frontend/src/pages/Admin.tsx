import { placementFor } from '../components/placements'
import { SelectedImage } from '../components/ImageFrame'
import { MediaEditor, VideoSource, readFile } from '../components/MediaEditor'
import { PageCopy } from '../components/PageCopy'
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Menu, Plus } from 'lucide-react'
import { api, upload, useSite } from '../services/api'
import { Modal, Photo } from '../components/Common'
import type { Asset, Item } from '../types'
const Importer = lazy(() =>
  import('../components/Importer').then(({ Importer }) => ({ default: Importer })),
)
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
  imports: 'Add Data Using Code',
  homepage: 'Homepage',
  pages: 'Pages',
  settings: 'Brand settings',
  skills: 'Skills',
  movements: 'Movements',
  programs: 'Programs',
  athletes: 'Athletes',
  community: 'Community members',
  members: 'Existing accounts',
  events: 'Events',
  registrations: 'Registrations',

  reels: 'Reels & videos',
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
  'imports members community registrations messages settings social navigation seo audit athletes'.split(
    ' ',
  )
const readOnly = 'members registrations messages audit'.split(' ')
const fields: Record<string, string> = {
  skills: 'Prerequisites',
  events: 'Description',
  locations: 'Address',
  faq: 'Answer',
  settings: 'Setting value',
  athletes: 'Introduction',
  community: 'Experience or achievements (optional)',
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
  const [replacement, setReplacement] = useState<File>()
  const [useVideo, setVideoMode] = useState(!!row.video)
  const [clip, setClip] = useState(row.video || '')
  const [order, setOrder] = useState(row.slide_order || [])
  const [extra, addExtra] = useState<string[]>(row.extras || [])
  const [attaching, block] = useState(false)
  const [skills, unlock] = useState(row.steps || '')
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
    queryFn: ({ signal }) =>
      api<(Asset & { status: string })[]>('admin/media', undefined, 'GET', signal),
    enabled: !media && !staff,
  })
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const directory = section === 'athletes' || section === 'community'
  const pictures = assets.filter(
    (a) => a.status === 'ready' && a.file?.split('?')[0].endsWith('.webp'),
  )
  const slides = [...new Set([useVideo ? clip : '', image, ...extra].filter(Boolean))]
  const ordered = [
    ...order.filter((id) => slides.includes(id)),
    ...slides.filter((id) => !order.includes(id)),
  ]
  function chooseClip(id: string) {
    setClip(id)
    setOrder([id, ...ordered.filter((key) => key !== id && key !== clip)])
    setDirty(true)
  }
  const refresh = async () => {
    await reloadAssets()
    setDirty(true)
  }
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
    if (saving || attaching || loadingAssets || assetError) return
    setSaving(true)
    fail('')
    const form = new FormData(e.currentTarget)
    const path = 'admin/' + section + (row.id ? '/' + row.id : '')
    try {
      if (media) {
        if (!form.get('x')) form.set('x', '50')
        if (!form.get('y')) form.set('y', '50')
        if (replacement) form.set('upload', replacement)
        else if (!row.id) throw Error('Choose a valid file and wait for preview.')
        form.set('hidden', String(form.has('hidden')))
        await upload(path, form, update)
      } else {
        const data: Data = Object.create(null)
        for (const [k, v] of form.entries()) data[k] = String(v)
        for (const c of e.currentTarget.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
          data[c.name] = c.checked
        if (!staff) {
          data.image = image || null
          data.extras = extra
          if (section === 'homepage') {
            if (useVideo && !clip) throw Error('Attach a homepage loop or choose Image.')
            data.video = useVideo ? clip : null
            if (row.slug === 'hero') data.slide_order = ordered
          }
          if (section === 'reels') data.video = data.video || null
          if (section === 'programs') {
            const file = form.get('document') as File
            delete data.document
            if (file?.size) {
              if (file.size > 5000000 || !file.name.toLowerCase().endsWith('.pdf'))
                throw Error('Choose a PDF up to 5 MB.')
              data.pdf = await readFile(file)
            } else if (form.has('remove_pdf')) data.pdf = ''
            delete data.remove_pdf
          }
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
            {row.file?.split('?')[0].endsWith('.mp4') && <Photo asset={row as Asset} />}
            {input('alt', 'Alternative text', 'text', true)}
            {input('description', 'Description', 'textarea')}
            {input('category', 'Category')}
            {check('hidden', 'Hide from public pages')}
            <MediaEditor
              label="Upload or replace"
              existing={row as Asset}
              block={block}
              library={setReplacement}
              required={!row.id}
            />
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
            {section === 'reels' && (
              <VideoSource
                selectCover={(id) => select((current) => current || id)}
                row={row}
                assets={assets}
                refresh={refresh}
                block={block}
              />
            )}
            {input('title', directory ? 'Name' : 'Title', 'text', true)}
            {section === 'programs' && (
              <fieldset className="mediaEdit">
                <label>
                  Program PDF · optional, up to 5 MB
                  <input name="document" type="file" accept="application/pdf,.pdf" />
                </label>
                {row.has_pdf && check('remove_pdf', 'Remove attached PDF')}
              </fieldset>
            )}
            {directory && (
              <label>
                Calisthenics level
                <select
                  required={section === 'athletes' && (!row.id || !!row.category)}
                  name="category"
                  defaultValue={row.category || ''}
                >
                  <option value="">Select level</option>
                  {[
                    'Beginner',
                    'Intermediate',
                    'Advanced',
                    'Experienced',
                    'Professional-level',
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {section === 'athletes' && (
              <>
                <label>
                  Unlocked skills · one per line
                  <textarea name="steps" value={skills} onChange={(e) => unlock(e.target.value)} />
                </label>
                <div className="skillTags">
                  {items
                    .filter((i) => i.kind === 'skills')
                    .map((i) => (
                      <button
                        type="button"
                        key={i.id}
                        aria-pressed={skills.split('\n').includes(i.title)}
                        onClick={() => {
                          setDirty(true)
                          const list = skills.split('\n').filter(Boolean)
                          unlock(
                            (list.includes(i.title)
                              ? list.filter((x) => x !== i.title)
                              : [...list, i.title]
                            ).join('\n'),
                          )
                        }}
                      >
                        {i.title}
                      </button>
                    ))}
                </div>
                {input('instagram', 'Instagram URL (optional)', 'url')}
                {input('facebook', 'Facebook URL (optional)', 'url')}
                {input('whatsapp', 'WhatsApp with country code (optional)')}
              </>
            )}
            {(isPage || section === 'settings') && row.id ? (
              <p>
                {section === 'settings'
                  ? 'Setting key · ' + row.slug
                  : 'Page address · /' + row.slug}
              </p>
            ) : (
              input('slug', 'Slug · use lowercase letters and hyphens')
            )}
            {input('body', fields[section] || 'Description', 'textarea')}
            {isPage &&
              row.slug === 'shop' &&
              input(
                'steps',
                'Empty shop heading and message · separate with a new line',
                'textarea',
              )}
            {(isPage || section === 'programs' || section === 'skills') && (
              <label>
                Detailed guide · use ## for headings, ### for expandable entries and | between a
                label and its text
                <textarea
                  name="guide"
                  rows={row.guide ? 14 : 3}
                  maxLength={64000}
                  defaultValue={row.guide || ''}
                />
              </label>
            )}
            {!isPage && !directory && !['settings', 'reels'].includes(section) && (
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
            {!['settings', 'community', 'reels'].includes(section) &&
              input(
                'details',
                labels
                  ? 'Primary button'
                  : section === 'skills'
                    ? 'Common mistakes'
                    : isPage
                      ? 'Page content · separate sections with a blank line'
                      : section === 'athletes'
                        ? 'About the athlete'
                        : 'Details or badge',
                'textarea',
              )}
            {!isPage &&
              !directory &&
              !['reels', 'settings'].includes(section) &&
              input('link', section === 'locations' ? 'Google Maps link' : 'Link')}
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
                {check('available', 'Available for orders')}
              </>
            )}
            {input('position', 'Display order', 'number')}
            {section === 'homepage' && (
              <>
                <label>
                  Media type
                  <select
                    value={useVideo ? 'video' : 'image'}
                    onChange={(e) => setVideoMode(e.target.value === 'video')}
                  >
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                  </select>
                </label>
                {useVideo && (
                  <div className="panel">
                    <p>
                      Silent loop · MP4 or WebM · up to 20 seconds and 25 MB. For best results use a
                      short landscape clip.
                    </p>
                    <MediaEditor
                      video
                      homepage
                      label="Upload homepage video"
                      block={block}
                      onAttach={async (id) => {
                        await refresh()
                        chooseClip(id)
                      }}
                    />
                    <label>
                      Homepage video
                      <select value={clip} onChange={(e) => chooseClip(e.target.value)}>
                        <option value="">Select a processed loop</option>
                        {assets
                          .filter(
                            (a) =>
                              a.status === 'ready' &&
                              a.small &&
                              a.file?.split('?')[0].endsWith('.mp4'),
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.alt}
                            </option>
                          ))}
                      </select>
                    </label>
                    {clip && (
                      <>
                        <Photo asset={assets.find((a) => a.id === clip)} />
                        <button
                          className="action"
                          type="button"
                          onClick={() => {
                            setClip('')
                            setVideoMode(false)
                            setDirty(true)
                          }}
                        >
                          Remove video
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
            <MediaEditor
              placement={placementFor(section + '/' + row.slug)}
              label={section === 'reels' ? 'Upload custom cover' : 'Upload image'}
              block={block}
              onAttach={async (id) => {
                await refresh()
                select(id)
              }}
            />
            {pictures
              .filter((a) => a.id === image)
              .map((a) => (
                <SelectedImage
                  key={a.id}
                  asset={a}
                  placement={placementFor(section + '/' + row.slug)}
                />
              ))}
            <label>
              Find media
              <input value={filter} onChange={(e) => search(e.target.value)} />
            </label>
            <label>
              Change image
              <select value={image} onChange={(e) => select(e.target.value)}>
                <option value="">No image</option>
                {pictures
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
            {section === 'shop' && (
              <MediaEditor
                label="Upload another product image"
                placement="product"
                block={block}
                onAttach={async (id) => {
                  await refresh()
                  addExtra((old) => [...old, id])
                }}
              />
            )}
            <label>
              Extra images
              <select
                name="extras"
                multiple
                value={extra}
                onChange={(e) => addExtra(Array.from(e.target.selectedOptions, (o) => o.value))}
              >
                {pictures.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.alt}
                  </option>
                ))}
              </select>
            </label>
            {pictures
              .filter((a) => extra.includes(a.id))
              .map((a) => (
                <SelectedImage
                  extra
                  key={a.id}
                  asset={a}
                  placement={placementFor(section + '/' + row.slug)}
                />
              ))}
            {labels && ordered.length > 1 && (
              <fieldset className="slideOrder">
                <legend>Hero slide order</legend>
                {ordered.map((id, i) => (
                  <div key={id}>
                    <span>
                      {i + 1}. {assets.find((a) => a.id === id)?.alt}
                    </span>
                    {[-1, 1].map((step) => (
                      <button
                        key={step}
                        className="action"
                        type="button"
                        disabled={!ordered[i + step]}
                        onClick={() => {
                          const next = [...ordered]
                          next.splice(i, 1)
                          next.splice(i + step, 0, id)
                          setOrder(next)
                          setDirty(true)
                        }}
                      >
                        {step < 0 ? 'Earlier' : 'Later'}
                      </button>
                    ))}
                  </div>
                ))}
              </fieldset>
            )}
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
                <Photo
                  asset={assets.find(
                    (a) => a.id === (section === 'homepage' && useVideo ? clip : image),
                  )}
                />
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
          <button disabled={saving || attaching || loadingAssets || !!assetError} className="btn">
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
    enabled: section !== 'imports',
    queryKey: ['admin', section],
    queryFn: ({ signal }) => api<Row[] | Overview>('admin/' + section, undefined, 'GET', signal),
    refetchInterval: section === 'media' ? 5000 : false,
  })
  const rows = Array.isArray(data)
    ? data.filter(
        (r) =>
          Object.values(r).some(
            (value) =>
              typeof value === 'string' &&
              value.toLowerCase().includes(search.trim().toLowerCase()),
          ) &&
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
          {!readOnly.includes(section) && section !== 'overview' && section !== 'imports' && (
            <button className="btn" onClick={() => set({ id: '' })}>
              <Plus /> New
            </button>
          )}
        </div>
        {section === 'imports' && (
          <Suspense fallback={<p role="status">Loading importer…</p>}>
            <Importer labels={sections} />
          </Suspense>
        )}
        {section === 'overview' && <PageCopy page={overview} image />}
        {section === 'settings' && (
          <p>
            Edit WhatsApp, contact email and social profiles here. Replace sample addresses before
            opening orders. Keep the setting keys unchanged.
          </p>
        )}
        {section === 'pages' && (
          <p>
            Change page titles, text and images here. Use Homepage for the home page and the
            matching section for individual skills, programs, events and products. Search by page
            address or title.
          </p>
        )}
        {isLoading && (
          <div className="routeLoading" role="status">
            <span className="sr-only">Loading…</span>
          </div>
        )}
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
                  {row.file && <Photo thumbnail asset={row as Asset} />}
                  <strong>{title(row)}</strong>
                  {section === 'settings' && <p>{row.body || row.slug}</p>}
                  {(row.image_data ||
                    [
                      'athletes',
                      'community',
                      'shop',
                      'events',
                      'locations',
                      'reels',
                      'skills',
                      'programs',
                      'movements',
                      'activities',
                      'achievements',
                    ].includes(section)) && (
                    <Photo
                      thumbnail
                      asset={row.image_data || row.extra_data?.[0]}
                      fallback={section}
                    />
                  )}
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
