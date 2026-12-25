import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useState, useRef } from 'react'
import { Sun, Moon, Monitor, ChevronDown, Menu, ArrowUpRight } from 'lucide-react'
import { Modal } from '../components/Common'
import { useSite } from '../services/api'
function Brand() {
  const { assets, name } = useSite()
  return (
    <Link className="brand" to="/">
      {assets.logo && <img src={assets.logo.file} alt="" />}
      {name}
    </Link>
  )
}
export function Theme() {
  const [choice, set] = useState(localStorage.getItem('theme') || 'System')
  const Icon = choice === 'System' ? Monitor : choice === 'Dark' ? Moon : Sun
  return (
    <label className="icon theme" title={'Theme · ' + choice}>
      <Icon size={20} />
      <select
        aria-label="Theme"
        value={choice}
        onChange={(e) => {
          localStorage.setItem('theme', e.target.value)
          set(e.target.value)
          dispatchEvent(new Event('theme'))
        }}
      >
        {['Light', 'Dark', 'System'].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  )
}
export function Nav() {
  const { items, user } = useSite()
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
  return (
    <header>
      <div className="wrap bar">
        <Brand />
        <nav className="desktop">
          {links.slice(0, 7)}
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
            {more && <div>{links.slice(7)}</div>}
          </div>
        </nav>
        <div className="tools">
          <Theme />
          <Link className="signin" to={user ? '/account' : '/login'}>
            {user ? 'Account' : 'Sign in'}
          </Link>
          <Link to="/join" className="btn join">
            Join <ArrowUpRight size={18} />
          </Link>
          <button aria-label="Open menu" className="icon mobile" onClick={() => show(true)}>
            <Menu />
          </button>
        </div>
      </div>
      {drawer && (
        <Modal drawer label="Navigation" close={() => show(false)}>
          <Brand />
          <nav>
            {links}
            <Link to={user ? '/account' : '/login'}>{user ? 'Account' : 'Sign in'}</Link>
            <Link to="/join">Join us</Link>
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
            <p>{contact}</p>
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
