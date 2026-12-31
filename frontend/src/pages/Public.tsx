import { Contacts, Badges, DirectoryCount } from '../components/Directory'
import { PageCopy } from '../components/PageCopy'
import { lazy, Suspense, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSite, api } from '../services/api'
import { Collection, Photo, MapView, EventDate } from '../components/Common'
import { ErrorPage } from '../app/App'
import type { Item } from '../types'
import { EntryPicture } from '../components/Illustration'
import { openGuide } from '../app/locality'
const Guide = lazy(openGuide)
function Reading({ item }: { item?: Item }) {
  return item?.has_guide ? (
    <Suspense fallback={<p>Loading guide…</p>}>
      <Guide item={item} />
    </Suspense>
  ) : null
}
export const warning =
  'Training carries a risk of injury. Practise within your ability, use a spotter for advanced skills and stop if you feel pain.'
function Event({ item }: { item: Item }) {
  const { user, items } = useSite()
  const [status, set] = useState('')
  const location = items.find((i) => i.id === item.location)
  return (
    <>
      <EventDate item={item} />
      <p>{item.capacity} places</p>
      {location && <MapView item={location} />}
      <p>{warning}</p>
      {!item.sample &&
        Date.parse(item.starts) > Date.now() &&
        (user ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await api('me/events/' + item.id, { medical: true })
                set('Registered. Manage your place in Account.')
              } catch (e) {
                set((e as Error).message)
              }
            }}
          >
            <label>
              <input type="checkbox" required /> I understand the risks
            </label>
            <button className="btn">Register</button>
            <p role="status">{status}</p>
          </form>
        ) : (
          <Contacts />
        ))}
    </>
  )
}
export default function Public() {
  const { items, location } = useSite()
  const { pathname } = useLocation()
  const [kind, slug, extra] = pathname.slice(1).replace(/\/$/, '').split('/')
  const [search, set] = useState(''),
    [category, choose] = useState('')
  const [movement, changeMovement] = useState('')
  const rows = items.filter((i) => i.kind === kind && (slug || kind!=='shop' || !i.sample || !i.image_data?.slot?.startsWith('shop-')))
  const level = (x: Item) => (kind === 'skills' ? x.category.split(' · ')[0] : x.category)
  const discipline = (x: Item) => x.category.split(' · ')[1] || ''
  const page = items.find((i) => i.kind === 'pages' && i.slug === kind)
  const item = rows.find((i) => i.slug === slug)
  const filtered = rows.filter(
    (i) =>
      (!category || level(i) === category) &&
      (!movement || discipline(i) === movement) &&
      (i.title + ' ' + i.body).toLowerCase().includes(search.toLowerCase()),
  )
  const error = <ErrorPage code="404" message="404 · Page not found" />
  if (extra !== undefined) return error
  if (['offline', '403', '500'].includes(kind))
    return (
      <ErrorPage
        code={kind}
        message={
          kind === 'offline'
            ? 'You are offline'
            : kind === '403'
              ? '403 · Access denied'
              : '500 · Something went wrong'
        }
      />
    )
  if (slug)
    return item && ['skills', 'programs', 'events', 'shop', 'athletes'].includes(kind) ? (
      <section className="wrap page">
        <div className="split detailIntro">
          <div>
            <Link className="eyebrow" to={'/' + kind}>
              ← {kind}
            </Link>
            <h1>{item.title}</h1>
            {item.sample && <small>{kind === 'shop' ? 'Illustrative image' : 'Sample'}</small>}
            <p>{item.body}</p>
            {kind === 'athletes' && (
              <>
                {item.category && <div className="eyebrow">{item.category}{item.category==='Professional-level' && ' · community description'}</div>}
                {item.steps && <Badges item={item} />}
              </>
            )}
            {kind === 'programs' && item.has_pdf && (
              <a className="btn" href={'/api/v1/programs/' + item.slug + '/pdf/'}>
                Download program PDF ↓
              </a>
            )}
            {item.steps && kind !== 'athletes' && !(item.has_guide && kind === 'programs') && (
              <>
                <h2>{kind === 'skills' ? 'Progression ladder' : 'Weekly plan'}</h2>
                <ol className={kind === 'skills' ? 'progression' : 'ladder'}>
                  {item.steps.split('\n').map((s, i) => (
                    <li key={i}>
                      {kind === 'skills' && <span>{String(i + 1).padStart(2, '0')}</span>}
                      {s}
                    </li>
                  ))}
                </ol>
              </>
            )}
            <p>{item.details}</p>
            {item.price && <p>PKR {item.price}</p>}
            {kind === 'athletes' && <Contacts athlete={item} />}
            {kind === 'shop' && (
              <>
                <div className="stock">
                  {item.available ? 'Available to order' : 'Out of stock'}
                </div>
                {item.available && <Contacts product={item} />}
              </>
            )}
            {item.link && (
              <a className="action" href={item.link}>
                Watch demonstration
              </a>
            )}
            {kind === 'events' && <Event item={item} />}
            {['programs', 'skills'].includes(kind) && <p>{warning}</p>}
          </div>
          <div className={'feature ' + kind}>
            <EntryPicture item={item} />
            {item.extra_data.map((a) => (
              <Photo key={a.id} asset={a} />
            ))}
          </div>
        </div>
        <Reading item={item} />
      </section>
    ) : (
      error
    )
  const title =
    page?.title ||
    new Map(
      Object.entries({
        skills: 'Skills library',
        programs: 'Training programs',
        shop: 'Equipment shop',
      }),
    ).get(kind)
  if (!title) return error
  const emptyShop = kind === 'shop' && rows.length === 0
  const [emptyHeading, ...message] = (page?.steps || 'The shop is not stocked yet').split('\n')
  const levels = rows.filter((x) => x.category !== 'Goal')
  const goals = rows.filter((x) => x.category === 'Goal')
  return (
    <section className="wrap page">
      <div className={kind === 'calisthenics' ? 'guide' : page?.image_data ? 'split' : ''}>
        <div>
          <div className="eyebrow">{kind}</div>
          <h1>{title}</h1>
          <PageCopy page={kind === 'shop' && page ? { ...page, details: '' } : page} />
        </div>
        {page?.image_data && (
          <div className="storyPhoto">
            <Photo asset={page.image_data} />
          </div>
        )}
      </div>
      <Reading item={page} />
      {kind === 'shop' && (
        <>
          {emptyShop && (
            <div className="panel">
              <h2>{emptyHeading}</h2>
              <p>{message.join('\n')}</p>
              <Contacts />
            </div>
          )}
          {page?.details && (
            <div className="reading">
              <h2>How to order</h2>
              <p>{page.details}</p>
            </div>
          )}
        </>
      )}
      {kind === 'calisthenics' && <Collection rows={items.filter((i) => i.kind === 'movements')} />}
      {kind === 'community' && (
        <>
          <Collection rows={items.filter((i) => ['activities', 'achievements'].includes(i.kind))} />
          <h2>Train with us</h2>
          <p>{location}</p>
          <Link className="action" to="/locations">
            Training location →
          </Link>
          <Contacts />
          <Link className="action" to="/athletes">
            Meet our athletes →
          </Link>
          <DirectoryCount count={rows.length} />
        </>
      )}

      {((!emptyShop && ['skills', 'faq', 'shop'].includes(kind)) ||
        (kind === 'community' && rows.length > 20)) && (
        <div className="filters">
          <input
            aria-label="Search"
            placeholder={'Search ' + kind}
            type="search"
            value={search}
            onChange={(e) => set(e.target.value)}
          />
          {!['faq', 'community'].includes(kind) && (
            <select aria-label="Category" value={category} onChange={(e) => choose(e.target.value)}>
              <option value="">All {kind === 'skills' ? 'levels' : 'categories'}</option>
              {[...new Set(rows.map(level))].filter(Boolean).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          {kind === 'skills' && rows.some(discipline) && (
            <select
              aria-label="Movement"
              value={movement}
              onChange={(e) => changeMovement(e.target.value)}
            >
              <option value="">All movements</option>
              {[...new Set(rows.map(discipline))].filter(Boolean).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {kind === 'programs' && goals.length ? (
        <>
          <h2>By training level</h2>
          <Collection rows={levels} />
          <h2>By goal</h2>
          <Collection rows={goals} />
          <Link className="action" to="/nutrition">
            Explore nutrition and diet plans →
          </Link>
        </>
      ) : kind === 'community' ? (
        <ol className="crewNames">
          {filtered.map((x) => (
            <li key={x.id} value={rows.indexOf(x) + 1}>
              {x.title}
            </li>
          ))}
          {!search &&
            Array.from({ length: Math.max(0, 6 - rows.length) }, (_, i) => (
              <li key={i}>Open for a future member</li>
            ))}
        </ol>
      ) : kind === 'events' ? (
        ['Upcoming', 'Past'].map((label, i) => {
          const list = filtered.filter((x) => Date.parse(x.starts) < Date.now() === !!i)
          return list.length ? (
            <div key={label}>
              <h2>{label}</h2>
              <Collection rows={list} />
            </div>
          ) : null
        })
      ) : (
        <Collection rows={filtered} />
      )}
      {!emptyShop &&
      !filtered.length &&
      (rows.length || ['programs', 'shop', 'skills'].includes(kind)) ? (
        <p>No entries to show.</p>
      ) : null}
      {['calisthenics', 'skills', 'programs'].includes(kind) && <p>{warning}</p>}
    </section>
  )
}
