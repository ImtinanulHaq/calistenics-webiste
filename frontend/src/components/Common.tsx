import { Badges } from './Directory'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, MapPin, Play, X, Plus } from 'lucide-react'
import type { Asset, Item } from '../types'
import { useSite } from '../services/api'
export function Photo({ asset, hero = false }: { asset?: Asset; hero?: boolean }) {
  if (!asset?.file) return null
  if (asset.file.split('?')[0].endsWith('.mp4'))
    return (
      <figure>
        <video controls preload="metadata" src={asset.file} />
        <figcaption>{asset.description}</figcaption>
      </figure>
    )
  return (
    <img
      alt={asset.alt}
      style={{ objectPosition: asset.x + '% ' + (hero && asset.y === 50 ? 20 : asset.y) + '%' }}
      loading={hero ? 'eager' : 'lazy'}
      fetchPriority={hero ? 'high' : 'auto'}
      srcSet={asset.small ? asset.small + ' 720w, ' + asset.file + ' 2000w' : undefined}
      sizes={
        hero
          ? '(max-width:500px) 320px, (max-width:760px) 100vw, 62vw'
          : '(max-width:760px) 92vw, 40vw'
      }
      src={asset.file}
    />
  )
}
export function Modal({
  children,
  close,
  label,
  drawer = false,
}: {
  children: ReactNode
  close: () => void
  label: string
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={drawer ? 'drawer' : ''}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <button type="button" className="icon close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function ButtonLink({
  to,
  children,
  outline = false,
}: {
  to: string
  children: ReactNode
  outline?: boolean
}) {
  return (
    <Link className={'btn ' + (outline ? 'outlineBtn' : '')} to={to}>
      {children}
      <ArrowUpRight size={19} />
    </Link>
  )
}
export function EventDate({ item }: { item: Item }) {
  return (
    <time dateTime={item.starts}>
      {new Date(item.starts).toLocaleString('en-PK', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Karachi',
      })}{' '}
      PKT
    </time>
  )
}
export function MapView({ item }: { item: Item }) {
  const [open, set] = useState(false)
  const { maps } = useSite()
  const query = encodeURIComponent(item.category || item.body || item.title)
  return (
    <article className="panel">
      {item.image_data && (
        <div className="thumb">
          <Photo asset={item.image_data} />
        </div>
      )}
      <h3>{item.title}</h3>
      <p>{item.body}</p>
      <p>{item.details}</p>
      <p>{item.steps}</p>
      {maps &&
        (open ? (
          <iframe
            title={item.title}
            referrerPolicy="strict-origin-when-cross-origin"
            src={
              'https://www.google.com/maps/embed/v1/place?key=' +
              encodeURIComponent(maps) +
              '&q=' +
              query
            }
          />
        ) : (
          <button className="btn" onClick={() => set(true)}>
            Load map
          </button>
        ))}{' '}
      <a
        className="action"
        href={item.link || 'https://www.google.com/maps/search/?api=1&query=' + query}
      >
        <MapPin size={18} />
        Open in Google Maps
      </a>
    </article>
  )
}
function Reel({ item }: { item: Item }) {
  const [open, set] = useState(false)
  const youtube = item.category === 'youtube'
  const clip = item.video_data?.file
  const cover =
    item.image_data?.file ||
    (youtube ? 'https://i.ytimg.com/vi/' + item.shortcode + '/hqdefault.jpg' : undefined)
  const source = youtube ? 'YouTube' : clip ? 'Video' : 'Instagram'
  return (
    <article className="film">
      <div className="player">
        {open && clip ? (
          <video controls autoPlay playsInline poster={cover} src={clip} />
        ) : open && item.link ? (
          <iframe
            title={item.title}
            allow="fullscreen; autoplay; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            src={
              youtube
                ? 'https://www.youtube-nocookie.com/embed/' + item.shortcode + '?autoplay=1'
                : item.link + 'embed/'
            }
          />
        ) : (
          <button
            type="button"
            disabled={!clip && !item.link}
            onClick={() => set(true)}
            aria-label={'Play ' + item.title}
          >
            {item.image_data ? (
              <Photo asset={item.image_data} />
            ) : cover ? (
              <img loading="lazy" alt="" src={cover} />
            ) : clip ? (
              <video preload="metadata" muted playsInline src={clip + '#t=0.1'} />
            ) : (
              <span>{source}</span>
            )}
            <Play size={44} />
          </button>
        )}
      </div>
      <div className="filmCopy">
        <small>{source}</small>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
        {item.link && (
          <a className="action" target="_blank" rel="noopener noreferrer" href={item.link}>
            Watch on {source}
            <ArrowUpRight size={17} />
          </a>
        )}
      </div>
    </article>
  )
}
export function Collection({ rows }: { rows: Item[] }) {
  const { assets } = useSite()
  return (
    <>
      <div className={'collection ' + rows[0]?.kind}>
        {rows.map((x) => {
          const content = (
            <>
              <div className="thumb">
                <Photo
                  asset={x.image_data || (x.kind === 'community' ? assets.avatar : undefined)}
                />
                {x.sample && <span>{x.kind === 'shop' ? 'Illustrative image' : 'Sample'}</span>}
              </div>
              <div className="tileText">
                <div>
                  <small>
                    {x.kind === 'events' ? (
                      <EventDate item={x} />
                    ) : x.kind === 'shop' ? (
                      (x.available ? 'In stock' : 'Out of stock') +
                      (x.price ? ' · PKR ' + x.price : '')
                    ) : (
                      x.category
                    )}
                  </small>
                  <h3>{x.title}</h3>
                  {x.kind === 'athletes' && (
                    <>
                      <p>{x.body}</p>
                      <Badges item={x} />
                    </>
                  )}
                  {x.kind === 'programs' && x.has_pdf && <small>PDF included ↓</small>}
                </div>
                {!['community', 'movements', 'activities', 'achievements'].includes(x.kind) && (
                  <ArrowUpRight />
                )}
              </div>
            </>
          )
          switch (x.kind) {
            case 'locations':
              return <MapView key={x.id} item={x} />
            case 'faq':
              return (
                <details key={x.id}>
                  <summary>
                    {x.title}
                    <Plus />
                  </summary>
                  <p>{x.body}</p>
                </details>
              )
            case 'reels':
              return <Reel key={x.id} item={x} />
            case 'community':
            case 'movements':
            case 'activities':
            case 'achievements':
              return (
                <article className="tile" key={x.id}>
                  {content}
                  <p>{x.body}</p>
                </article>
              )
            default:
              return (
                <Link className="tile" key={x.id} to={'/' + x.kind + '/' + x.slug}>
                  {content}
                </Link>
              )
          }
        })}
      </div>
    </>
  )
}
