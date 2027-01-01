import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Apple,
  ChartNoAxesCombined,
  CircleHelp,
  ClipboardList,
  Dumbbell,
  Lightbulb,
  Scale,
  UserRound,
  Medal,
  Settings,
  PanelLeft,
  Ellipsis,
  X,
  Target,
  CalendarDays,
  Moon,
  ArrowUpLeft,
  Bot,
} from 'lucide-react'
import { useSite } from '../../services/api'
import { useAppearance } from './Appearance'
import { Logout } from './Portal'
const groups = [
  ['Training', ['Overview', 'Programs', 'Workout', 'Skills']],
  ['Performance', ['Analytics', 'Personal records', 'Body', 'Recommendations', 'Activity']],
  ['Wellness', ['Nutrition', 'Recovery']],
  ['Personal', ['Profile', 'Settings', 'Help']],
] as const
const icons = new Map<string, typeof Activity>([
  ['Overview', Activity],
  ['Programs', ClipboardList],
  ['Workout', Dumbbell],
  ['Skills', Target],
  ['Analytics', ChartNoAxesCombined],
  ['Personal records', Medal],
  ['Body', Scale],
  ['Recommendations', Lightbulb],
  ['Nutrition', Apple],
  ['Recovery', Moon],
  ['Profile', UserRound],
  ['Settings', Settings],
  ['Help', CircleHelp],
  ['Activity', CalendarDays],
])
const primary = ['Overview', 'Workout', 'Skills', 'Analytics']
const slug = (x: string) => x.toLowerCase().replaceAll(' ', '-')
export function useSection() {
  const { hash } = useLocation()
  const [section, id] = hash.slice(1).split('/')
  const view = Array.from(icons.keys()).find((x) => slug(x) === section) || 'Overview'
  const navigate = useNavigate()
  return {
    view,
    id,
    visit: (name: string, detail?: string) =>
      navigate({ hash: '#' + slug(name) + (detail ? '/' + detail : '') }),
  }
}
export function Shell({
  children,
  anticipate,
  editing,
  onLeave,
  coach,
}: {
  children: ReactNode
  anticipate: (s: string) => void
  editing?: boolean
  onLeave?: () => void
  coach?: () => void
}) {
  const { items, user } = useSite()
  const page = items.find((i) => i.kind === 'pages' && i.slug === 'performance-hub')
  const { view, visit, id } = useSection()
  const { prefs, change } = useAppearance()
  const more = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [view, id])
  function go(x: string) {
    more.current?.close()
    if (editing && !confirm('Discard this unsaved entry and change sections?')) return
    onLeave?.()
    visit(x)
  }
  function destination(x: string) {
    const Icon = icons.get(x)!
    return (
      <button
        key={x}
        title={x}
        aria-label={x}
        aria-current={view === x ? 'page' : undefined}
        onPointerEnter={() => anticipate(x)}
        onFocus={() => anticipate(x)}
        onClick={() => go(x)}
      >
        <Icon size={18} aria-hidden />
        <span>{x}</span>
      </button>
    )
  }
  function menu(mobile: boolean) {
    return groups.map(([label, links]) => (
      <div key={label}>
        <strong>{label}</strong>
        {links.filter((x) => !mobile || !primary.includes(x)).map(destination)}
        {label === 'Personal' && coach && (
          <button
            onClick={() => {
              more.current?.close()
              coach()
            }}
            aria-label="Open training coach"
            title="AI Coach"
          >
            <Bot size={18} />
            <span>AI Coach</span>
          </button>
        )}
      </div>
    ))
  }
  return (
    <div
      className="athleteLayout"
      data-slim={prefs.compact}
      style={{ '--rail': prefs.width + 'px' } as CSSProperties}
    >
      <aside className="trainingRail">
        <a href="/" title="The Cali Crew" aria-label="The Cali Crew">
          <Activity aria-hidden />
          <span>The Cali Crew</span>
        </a>
        <nav aria-label="Training sections">{menu(false)}</nav>
        <button
          aria-label={prefs.compact ? 'Expand sidebar' : 'Collapse sidebar'}
          title="Toggle sidebar"
          onClick={() => change({ compact: !prefs.compact })}
        >
          <PanelLeft size={18} />
          <span>Collapse sidebar</span>
        </button>
      </aside>
      {!prefs.compact && (
        <div
          role="separator"
          aria-label="Sidebar width"
          aria-orientation="vertical"
          tabIndex={0}
          className="railGrip"
          aria-valuemin={210}
          aria-valuemax={336}
          aria-valuenow={prefs.width}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
            e.preventDefault()
            change({
              width:
                e.key === 'Home'
                  ? 210
                  : e.key === 'End'
                    ? 336
                    : Math.min(
                        336,
                        Math.max(210, prefs.width + (e.key === 'ArrowRight' ? 10 : -10)),
                      ),
            })
          }}
          onDoubleClick={() => change({ width: 240 })}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            const el = e.currentTarget,
              layout = el.parentElement!
            const left = layout.getBoundingClientRect().left
            let width = prefs.width
            el.setPointerCapture(e.pointerId)
            el.onpointermove = (event) => {
              width = Math.max(210, Math.min(336, Math.round(event.clientX - left)))
              layout.style.setProperty('--rail', width + 'px')
            }
            el.onlostpointercapture = () => {
              el.onpointermove = null
              el.onlostpointercapture = null
              change({ width })
            }
          }}
        />
      )}
      <div className="trainingMain">
        <div className="trainingBar">
          <div>
            <a href="/" className="smallBrand">
              <ArrowUpLeft size={15} /> The Cali Crew
            </a>
            <small>{page?.title || 'Performance Hub'}</small>
            <h1 tabIndex={-1} ref={title}>
              {view === 'Body' ? 'Body metrics' : view}
            </h1>
          </div>
          <div className="barTools">
            <button
              onClick={() => go('Settings')}
              aria-label="Appearance options"
              title="Appearance options"
            >
              <Settings size={19} />
            </button>
            <button onClick={() => go('Profile')} aria-label="Open profile" title="Profile">
              {user?.name.slice(0, 1).toUpperCase() || <UserRound size={17} />}
            </button>
            <Logout />
          </div>
        </div>
        <div className="hub">
          {view === 'Overview' && page?.body && (
            <details>
              <summary>About your Hub</summary>
              <p>{page.body}</p>
            </details>
          )}
          {children}
        </div>
      </div>
      <nav className="trainingDock" aria-label="Quick navigation">
        {primary.map(destination)}
        <button
          aria-haspopup="dialog"
          aria-current={!primary.includes(view) ? 'page' : undefined}
          onClick={() => more.current?.showModal()}
        >
          <Ellipsis size={18} />
          <span>More</span>
        </button>
      </nav>
      <dialog
        className="trainingMenu"
        ref={more}
        aria-label="More sections"
        onClick={(e) => {
          if (e.target === more.current) more.current?.close()
        }}
      >
        <div>
          <button aria-label="Close menu" onClick={() => more.current?.close()}>
            <X size={19} />
          </button>
          <nav aria-label="More destinations">{menu(true)}</nav>
        </div>
      </dialog>
    </div>
  )
}
