import { useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowDown, MapPin, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Photo, ButtonLink, Collection, People } from '../components/Common'
import type { Item } from '../types'
import { useSite } from '../services/api'
function Hero({ item }: { item: Item }) {
  const { location } = useSite()
  const [index, set] = useState(0)
  const images = [item.image_data, ...item.extra_data].filter(Boolean)
  const title = item.title.replace(/\.$/, '').split(' ')
  return (
    <section className="hero">
      <div className="heroImage">
        <Photo asset={images[index]} hero />
      </div>
      <div className="wrap heroInner">
        <div className="heroCopy">
          <div className="eyebrow">
            <MapPin size={17} />
            {location}
          </div>
          <h1>
            {title.slice(0, -1).join(' ')}
            <br />
            {title.at(-1)}
            <span>.</span>
          </h1>
          <p>{item.body}</p>
          <div className="buttons">
            <ButtonLink to={item.link || '/join'}>{item.details || 'Join us'}</ButtonLink>
            <Link
              className="btn outlineBtn"
              to={
                item.category.startsWith('/') && !item.category.startsWith('//')
                  ? item.category
                  : '/programs'
              }
            >
              {item.steps || 'Programs'} <ArrowRight size={19} />
            </Link>
          </div>
        </div>
        <div className="heroBase">
          <button
            className="scroll"
            onClick={(e) =>
              e.currentTarget
                .closest('section')
                ?.nextElementSibling?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                })
            }
          >
            <ArrowDown size={17} /> Scroll to explore
          </button>
          {images.length > 1 && (
            <div className="slides">
              <span aria-live="polite">0{index + 1}</span>
              <div className="track">
                <div style={{ width: (100 * (index + 1)) / images.length + '%' }} />
              </div>
              <span>0{images.length}</span>
              <button
                aria-label="Previous image"
                onClick={() => set((index + images.length - 1) % images.length)}
              >
                <ArrowLeft size={19} />
              </button>
              <button aria-label="Next image" onClick={() => set((index + 1) % images.length)}>
                <ArrowRight size={19} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
export default function Home() {
  const { items, people } = useSite()
  return (
    <>
      {items
        .filter((x) => x.kind === 'homepage')
        .map((item) => {
          const k = item.slug
          if (k === 'hero') return <Hero key={k} item={item} />
          const story =
            ['about', 'calisthenics', 'community', 'join'].includes(k) ||
            item.image_data ||
            ![
              'activities',
              'reels',
              'athletes',
              'events',
              'gallery',
              'shop',
              'locations',
              'faq',
              'skills',
              'programs',
            ].includes(k)
          const rows = items
            .filter((x) => x.kind === k && (!['skills', 'reels'].includes(k) || x.featured))
            .slice(0, 4)
          if (!story && !rows.length && !(k === 'athletes' && people.length)) return null
          const action = (
            <Link className="action" to={k === 'activities' ? '/community' : item.link || '/about'}>
              {k === 'about'
                ? 'Our story'
                : k === 'join'
                  ? 'Apply now'
                  : k === 'calisthenics'
                    ? 'Training basics'
                    : k === 'community'
                      ? 'Our community'
                      : 'View ' + k}
              <ArrowUpRight size={18} />
            </Link>
          )
          return (
            <section className={'strip ' + k} key={k}>
              <div className="wrap">
                {story && !rows.length ? (
                  <div className="split">
                    {item.image_data && (
                      <div className="storyPhoto">
                        <Photo asset={item.image_data} />
                      </div>
                    )}
                    <div>
                      <div className="eyebrow">{k === 'about' ? 'About us' : k}</div>
                      <h2>{item.title}</h2>
                      <p>{item.body}</p>
                      {action}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="sectionHead">
                      <div>
                        <h2>{item.title}</h2>
                        <p>{item.body}</p>
                      </div>
                      {action}
                    </div>
                    {k === 'athletes' ? <People /> : <Collection rows={rows} />}
                  </>
                )}
              </div>
            </section>
          )
        })}
    </>
  )
}
