import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useSite } from '../../services/api'
const defaults = {
  mode: 'Dark',
  zone: 'Asia/Karachi',
  accent: 'Gold',
  compact: false,
  skills: true,
  activity: true,
  body: true,
  highlights: true,
  setup: true,
}
type Options = typeof defaults
const Preferences = createContext<{
  prefs: Options
  change: (patch: Partial<Options>) => void
  persistent: boolean
}>({
  prefs: defaults,
  change: () => {},
  persistent: true,
})
export const useAppearance = () => useContext(Preferences)
function read(key: string) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    const valid = { ...defaults }
    for (const name of Object.keys(defaults)) {
      const value = Reflect.get(data, name)
      if (typeof value === 'boolean' && typeof Reflect.get(defaults, name) === 'boolean')
        Reflect.set(valid, name, value)
    }
    if (['Dark', 'Light', 'System'].includes(data.mode)) valid.mode = data.mode
    if (
      typeof data.zone === 'string' &&
      (data.zone === 'Asia/Karachi' || Intl.supportedValuesOf?.('timeZone').includes(data.zone))
    )
      valid.zone = data.zone
    if (data.accent === 'Copper') valid.accent = data.accent
    return valid
  } catch {
    return defaults
  }
}
export function Appearance({ children }: { children: ReactNode }) {
  const key = 'crew.appearance.' + useSite().user!.id
  const [prefs, set] = useState(() => read(key))
  const [persistent, ok] = useState(true)
  const [system, detect] = useState(() => matchMedia('(prefers-color-scheme: light)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)')
    const sync = () => detect(media.matches)
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  function change(patch: Partial<Options>) {
    const updated = { ...prefs, ...patch }
    set(updated)
    try {
      localStorage.setItem(key, JSON.stringify(updated))
      ok(true)
    } catch {
      ok(false)
    }
  }
  return (
    <Preferences.Provider value={{ prefs, change, persistent }}>
      <div
        className="training workspace"
        data-accent={prefs.accent}
        data-theme={prefs.mode === 'System' ? (system ? 'Light' : 'Dark') : prefs.mode}
      >
        {children}
      </div>
    </Preferences.Provider>
  )
}
export function Settings() {
  const { prefs, change, persistent } = useAppearance()
  return (
    <section className="settingsPage">
      <h2>Theme & appearance</h2>
      <p>Saved for your account on this browser. Your public website theme stays separate.</p>
      {!persistent && (
        <p role="alert">Browser storage is unavailable. Changes apply for this visit.</p>
      )}
      <fieldset>
        <legend>Color mode</legend>
        <div className="hubActions">
          {['Dark', 'Light', 'System'].map((mode) => (
            <button key={mode} aria-pressed={prefs.mode === mode} onClick={() => change({ mode })}>
              {mode}
            </button>
          ))}
        </div>
        <p>System follows your device’s light or dark setting.</p>
      </fieldset>
      <fieldset>
        <legend>Accent</legend>
        <div className="hubActions">
          {['Gold', 'Copper'].map((accent) => (
            <button
              key={accent}
              aria-pressed={prefs.accent === accent}
              onClick={() => change({ accent })}
            >
              {accent}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Greeting time zone
        <select value={prefs.zone} onChange={(e) => change({ zone: e.target.value })}>
          {Array.from(
            new Set(['Asia/Karachi', ...(Intl.supportedValuesOf?.('timeZone') || [])]),
          ).map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>
      <small>Workout days and reporting periods always follow Pakistan time.</small>
      <fieldset>
        <legend>Overview sections</legend>
        {(
          [
            ['skills', 'Skill development'],
            ['activity', 'Recent activity'],
            ['body', 'Latest weight'],
            ['highlights', 'Recent bests'],
            ['setup', 'Show setup steps until complete'],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={Reflect.get(prefs, key)}
              onChange={(e) => change({ [key]: e.target.checked })}
            />{' '}
            {label}
          </label>
        ))}
      </fieldset>
      <button onClick={() => change(defaults)}>Restore defaults</button>
    </section>
  )
}
