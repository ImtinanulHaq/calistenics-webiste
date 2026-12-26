import { Contacts, Badges, DirectoryCount } from '../components/Directory'
import { PageCopy } from '../components/PageCopy'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSite, api } from '../services/api'
import { Collection, Photo, MapView, EventDate } from '../components/Common'
import { ErrorPage } from '../app/App'
import type { Item } from '../types'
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
  const { items } = useSite()
  const { pathname } = useLocation()
  const [kind, slug, extra] = pathname.slice(1).replace(/\/$/, '').split('/')
  const [search, set] = useState(''),
    [category, choose] = useState('')
  const rows = items.filter((i) => i.kind === kind)
  const page = items.find((i) => i.kind === 'pages' && i.slug === kind)
  const item = rows.find((i) => i.slug === slug)
  const filtered = rows.filter(
    (i) =>
      (!category || i.category === category) &&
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
      <section className="wrap page split">
        <div>
          <Link className="eyebrow" to={'/' + kind}>
            ← {kind}
          </Link>
          <h1>{item.title}</h1>
          {item.sample && <small>{kind === 'shop' ? 'Illustrative image' : 'Sample'}</small>}
          <p>{item.body}</p>
          {kind === 'athletes' && (
            <>
              {item.category && <div className="eyebrow">{item.category}</div>}
              {item.steps && <Badges item={item} />}
            </>
          )}
          {kind === 'programs' && item.has_pdf && (
            <a className="btn" href={'/api/v1/programs/' + item.slug + '/pdf/'}>
              Download program PDF ↓
            </a>
          )}
          {item.steps && kind !== 'athletes' && (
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
              <div className="stock">{item.available ? 'Available to order' : 'Out of stock'}</div>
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
          <Photo asset={item.image_data} fallback={item.extra_data.length ? undefined : kind} />
          {item.extra_data.map((a) => (
            <Photo key={a.id} asset={a} />
          ))}
        </div>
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
  return (
    <section className="wrap page">
      <div className={kind === 'calisthenics' ? 'guide' : page?.image_data ? 'split' : ''}>
        <div>
          <div className="eyebrow">{kind}</div>
          <h1>{title}</h1>
          <PageCopy page={page} />
        </div>
        {page?.image_data && (
          <div className="storyPhoto">
            <Photo asset={page.image_data} />
          </div>
        )}
      </div>
      {kind === 'calisthenics' && <Collection rows={items.filter((i) => i.kind === 'movements')} />}
      {kind === 'community' && (
        <>
          <Collection rows={items.filter((i) => ['activities', 'achievements'].includes(i.kind))} />
          <Contacts />
          <DirectoryCount count={rows.length} />
        </>
      )}

      {['skills', 'faq', 'shop'].includes(kind) && (
        <div className="filters">
          <input
            aria-label="Search"
            placeholder={'Search ' + kind}
            type="search"
            value={search}
            onChange={(e) => set(e.target.value)}
          />
          {kind !== 'faq' && (
            <select aria-label="Category" value={category} onChange={(e) => choose(e.target.value)}>
              <option value="">All {kind === 'skills' ? 'levels' : 'categories'}</option>
              {[...new Set(rows.map((i) => i.category))].filter(Boolean).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {kind === 'events' ? (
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
      {!filtered.length && (rows.length || ['programs', 'shop', 'skills'].includes(kind)) ? (
        <p>No entries to show.</p>
      ) : null}
      {['calisthenics', 'skills', 'programs'].includes(kind) && <p>{warning}</p>}
    </section>
  )
}
