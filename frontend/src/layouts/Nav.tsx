import { frameStyle } from '../components/frame'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useState, useRef } from 'react'
import { Sun, Moon, Monitor, ChevronDown, Menu } from 'lucide-react'
import { Modal } from '../components/Common'
import { useSite } from '../services/api'
function Brand() {
  const { assets, name } = useSite()
  return (
    <Link className="brand" to="/">
      {assets.logo && (
        <span className="logoFrame">
          <img
            style={frameStyle(assets.logo)}
            width="38"
            height="38"
            src={assets.logo.small || assets.logo.file}
            alt=""
          />
        </span>
      )}
      {name}
    </Link>
  )
}
export function Theme() {
  const [choice, set] = useState(localStorage.getItem('theme') || 'System')
  return (
    <div className="themeSwitch" role="group" aria-label="Theme">
      {(
        [
          ['Light', Sun],
          ['System', Monitor],
          ['Dark', Moon],
        ] as const
      ).map(([name, Icon]) => (
        <button
          type="button"
          key={name}
          title={name + ' theme'}
          aria-label={name + ' theme'}
          aria-pressed={choice === name}
          onClick={() => {
            localStorage.setItem('theme', name)
            set(name)
            dispatchEvent(new Event('theme'))
          }}
        >
          <Icon size={17} />
          <span>{name}</span>
        </button>
      ))}
    </div>
  )
}
export function Nav() {
  const { items } = useSite()
  const [more, toggle] = useState(false),
    [drawer, show] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    toggle(false)
    show(false)
    scrollTo(0, 0)
  }, [pathname])
  const links = items
    .filter((x) => x.kind === 'navigation')
    .map((x) => (
      <NavLink
        key={x.id}
        to={x.link}
        onClick={() => {
          show(false)
          toggle(false)
        }}
      >
        {x.title}
      </NavLink>
    ))
  const hub = (
    <NavLink className="hubLink" to="/performance-hub" onClick={() => show(false)}>
      Performance Hub
    </NavLink>
  )
  return (
    <header>
      <div className="wrap bar">
        <Brand />
        <nav className="desktop">
          {links.slice(0, 5)}
          {hub}
          <div
            ref={menu}
            className="more"
            onKeyDown={(e) => {
              if (e.key === 'Escape') toggle(false)
            }}
            onBlur={(e) => {
              if (!menu.current?.contains(e.relatedTarget)) toggle(false)
            }}
          >
            <button aria-expanded={more} onClick={() => toggle(!more)}>
              More <ChevronDown size={15} />
            </button>
            <div hidden={!more} inert={!more}>
              {links.slice(5)}
            </div>
          </div>
        </nav>
        <div className="tools">
          <Theme />
          <button aria-label="Open menu" className="icon mobile" onClick={() => show(true)}>
            <Menu />
          </button>
        </div>
      </div>
      {drawer && (
        <Modal drawer label="Navigation" close={() => show(false)}>
          <Brand />
          <nav>
            {hub}
            {links}
          </nav>
        </Modal>
      )}
    </header>
  )
}
export function Footer() {
  const { items, tagline, name, contact, location, copyright } = useSite()
  return (
    <footer>
      <div className="wrap">
        <div className="foot">
          <div>
            <Brand />
            <p>{tagline}</p>
            <p>{location}</p>
            {contact && !contact.endsWith('.example') && <p>{contact}</p>}
          </div>
          <nav>
            {items
              .filter((x) => x.kind === 'navigation')
              .map((x) => (
                <Link key={x.id} to={x.link}>
                  {x.title}
                </Link>
              ))}
          </nav>
          <div>
            {items
              .filter((x) => x.kind === 'social')
              .map((x) => (
                <a key={x.id} href={x.link}>
                  {x.title}
                </a>
              ))}
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms of use</Link>
            <Link to="/guidelines">Community guidelines</Link>
          </div>
        </div>
        <small>
          © {new Date().getFullYear()} {copyright || name}
        </small>
      </div>
    </footer>
  )
}
