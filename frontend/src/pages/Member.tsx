import { PageCopy } from '../components/PageCopy'
import { useEffect, useState } from 'react'
import { Contacts } from '../components/Directory'
import { z } from 'zod'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, useSite } from '../services/api'
import { ButtonLink, Photo, MapView } from '../components/Common'
import type { User } from '../types'

type AdminDevice = {
  id: string
  label: string
  current: boolean
  last_used: string
  expires: string
}
type Result = { next?: string; purpose?: string; codes?: string[]; secret?: string }
type Data = Record<string, string | boolean>
type Me = User & { events: { title: string; id: string }[] }
const labels: Record<string, string> = {
  login: 'Sign in',
  'forgot-password': 'Reset password',
  'reset-password': 'Set password',
  'verify-otp': 'Verify code',
  contact: 'Contact us',

  account: 'My account',
}
const actions: Record<string, string> = {
  'forgot-password': 'reset',
  'reset-password': 'finish',
  'verify-otp': 'verify',
}
const emailSchema = z.email()
export function Otp({ totp = false }: { totp?: boolean }) {
  const [code, set] = useState('')
  return totp ? (
    <label>
      Authenticator or recovery code
      <input name="code" autoComplete="one-time-code" required />
    </label>
  ) : (
    <label>
      Verification code
      <div className="otp">
        <input
          name="code"
          value={code}
          onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 6))}
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          required
        />
        <div aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i}>{code[i]}</span>
          ))}
        </div>
      </div>
    </label>
  )
}
export default function Member({ page }: { page: string }) {
  const site = useSite(),
    { user, items } = site
  const query = useQueryClient(),
    nav = useNavigate()

  const [error, fail] = useState(''),
    [note, say] = useState(''),
    [busy, wait] = useState(false)
  const [secret, setSecret] = useState(''),
    [codes, setCodes] = useState<string[]>([])
  const [alreadySignedIn] = useState(!!user && user.role !== 'member')
  const [count, tick] = useState(60)
  const purpose = sessionStorage.getItem('purpose')
  const totp = purpose === 'totp'
  const account = page === 'account',
    contact = page === 'contact',
    verify = page === 'verify-otp'
  const devices = useQuery({
    queryKey: ['me', user?.id, 'admin-devices'],
    queryFn: () => api<{ devices: AdminDevice[] }>('auth/devices', {}),
    enabled: account && !!user && user.role !== 'member',
  })
  const { data: me } = useQuery({
    queryKey: ['me', user?.id],
    queryFn: () => api<Me>('me'),
    enabled: !!user && account,
  })
  useEffect(() => {
    if (verify && count > 0) {
      const timer = setTimeout(() => tick(count - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [verify, count])
  async function run(action: string, data: Data = {}) {
    wait(true)
    fail('')
    say('')
    try {
      if (data.email && !emailSchema.safeParse(data.email).success)
        throw Error('Enter a valid email.')
      if (action === 'cancel') await api('me/events/' + data.id, {}, 'DELETE')
      else if (action === 'profile') await api('me', data, 'PATCH')
      else if (action === 'contact') await api('contact', data)
      else {
        const result = await api<Result>('auth/' + action, data)
        if (result.purpose) {
          sessionStorage.setItem('purpose', result.purpose)
          if (result.next === 'verify-otp') tick(60)
        }
        if (result.secret) setSecret(result.secret)
        if (result.codes) {
          setSecret('')
          setCodes(result.codes)
        }
        if (result.next && action !== 'resend') {
          query.removeQueries({ queryKey: ['admin'] })
          query.removeQueries({ queryKey: ['me'] })
          await query.invalidateQueries({ queryKey: ['site'] })
          nav('/' + result.next)
          return
        }
        if (action === 'resend') tick(60)
      }
      await query.invalidateQueries({ queryKey: ['me'] })
      await query.invalidateQueries({ queryKey: ['site'] })
      say(
        action === 'contact'
          ? 'Message received.'
          : action === 'resend'
            ? 'Check your inbox.'
            : 'Saved.',
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function form(action: string, children: React.ReactNode, label: string) {
    return (
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          const data: Data = Object.fromEntries(new FormData(e.currentTarget)) as Data
          for (const field of e.currentTarget.querySelectorAll<HTMLInputElement>(
            'input[type=checkbox]',
          ))
            data[field.name] = field.checked
          if (
            ['delete', 'revoke'].includes(action) &&
            !confirm('Confirm ' + label.toLowerCase() + '?')
          )
            return
          void run(action, data)
        }}
      >
        {children}
        <button disabled={busy} className="btn">
          {label}
        </button>
      </form>
    )
  }
  const pwd = (
    <label>
      Current password
      <input
        name="password"
        type="password"
        maxLength={128}
        autoComplete="current-password"
        required
      />
    </label>
  )
  const nextPwd = (
    <label>
      New password
      <input
        type="password"
        name="new_password"
        minLength={user && user.role !== 'member' ? 15 : 12}
        maxLength={128}
        autoComplete="new-password"
        required
      />
      <small>12–128 characters · 15 minimum for staff</small>
    </label>
  )
  const email = (
    <label>
      Email
      <input type="email" name="email" autoComplete="email" maxLength={254} required />
    </label>
  )
  const name = (
    <label>
      Full name
      <input name="name" autoComplete="name" maxLength={100} defaultValue={user?.name} required />
    </label>
  )
  const honeypot = (
    <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden />
  )
  const status = (
    <>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}
    </>
  )
  const story = items.find((i) => i.kind === 'pages' && i.slug === page)
  if (page === 'login' && alreadySignedIn && user) return <Navigate replace to="/admin" />
  if (account)
    return (
      <section className="wrap page">
        <h1>{story?.title || 'My account'}</h1>
        <PageCopy page={story} image />
        {!user ? (
          <ButtonLink to="/account">Sign in</ButtonLink>
        ) : (
          <>
            {status}
            <div className="buttons">
              {user.role !== 'member' && <ButtonLink to="/admin">Staff dashboard</ButtonLink>}
              <button className="action" onClick={() => run('logout')}>
                Sign out
              </button>
              <a className="action" href="/api/v1/me/export/">
                Export my data
              </a>
            </div>
            <div className="accountGrid">
              <div>
                <h2>Profile</h2>
                {form(
                  'profile',
                  <>
                    {name}
                    <p>{user.email}</p>
                    <label>
                      Bio, skills, achievements and Instagram
                      <textarea name="bio" defaultValue={user.bio} maxLength={1000} />
                    </label>
                  </>,
                  'Save profile',
                )}
                <h2>My events</h2>
                {me?.events.length ? (
                  me.events.map((evt) => (
                    <div key={evt.id}>
                      {evt.title}{' '}
                      <button className="action" onClick={() => run('cancel', { id: evt.id })}>
                        Cancel reservation
                      </button>
                    </div>
                  ))
                ) : (
                  <Link to="/events" className="action">
                    Browse events
                  </Link>
                )}
              </div>
              <div>
                <h2>Security</h2>
                {user.role !== 'member' && (
                  <section className="panel">
                    <h3>Trusted admin devices</h3>
                    {devices.isLoading && <p>Checking devices…</p>}
                    {devices.isError && (
                      <button className="action" onClick={() => devices.refetch()}>
                        Retry loading devices
                      </button>
                    )}
                    {devices.data && !devices.data.devices.some((d) => d.current) && (
                      <p>This device is not remembered.</p>
                    )}
                    {devices.data?.devices.map((d) => (
                      <div key={d.id}>
                        <strong>
                          {d.label}
                          {d.current ? ' · This device' : ''}
                        </strong>
                        <p>
                          Last sign-in · {new Date(d.last_used).toLocaleString()}
                          <br />
                          Trust expires · {new Date(d.expires).toLocaleString()}
                        </p>
                        <button
                          className="action"
                          disabled={busy}
                          onClick={() => {
                            if (confirm('Revoke this device and end its trusted sessions?'))
                              void run('forget', { id: d.id })
                          }}
                        >
                          Revoke device
                        </button>
                      </div>
                    ))}
                    {!!devices.data?.devices.length && (
                      <button
                        className="action"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              'End all trusted admin sessions and require verification again?',
                            )
                          )
                            void run('forget-all')
                        }}
                      >
                        Revoke all trusted devices
                      </button>
                    )}
                  </section>
                )}
                {user.role !== 'member' &&
                  (user.totp ? (
                    <p>Authenticator enabled.</p>
                  ) : (
                    form(
                      'enroll',
                      <>
                        {pwd}
                        {secret && (
                          <>
                            <p>Enter this key into your authenticator app</p>
                            <code>{secret}</code>
                            <Otp totp />
                          </>
                        )}
                      </>,
                      secret ? 'Confirm authenticator' : 'Set up authenticator',
                    )
                  ))}
                {codes.length > 0 && (
                  <div className="panel">
                    Save these recovery codes now.
                    {codes.map((c) => (
                      <p key={c}>{c}</p>
                    ))}
                  </div>
                )}
                {form(
                  'password',
                  <>
                    {pwd}
                    {nextPwd}
                  </>,
                  'Change password',
                )}
                {form(
                  'email',
                  <>
                    {pwd}
                    {email}
                  </>,
                  'Change email',
                )}
                {form('revoke', pwd, 'Sign out of all devices')}
                {user.role === 'member' && form('delete', pwd, 'Delete account')}
              </div>
            </div>
          </>
        )}
      </section>
    )

  return (
    <section className="wrap page split">
      <div>
        <div className="eyebrow">{site.location}</div>
        <h1>{story?.title || labels[page]}</h1>
        <PageCopy page={story} image={contact || verify} />
        {contact && (
          <>
            <Contacts />
            {items
              .filter((i) => i.kind === 'locations')
              .map((i) => (
                <MapView key={i.id} item={i} />
              ))}
          </>
        )}
        {verify && (
          <p>
            {totp
              ? 'Use your authenticator app or a recovery code.'
              : 'Check your inbox and spam folder. Codes expire in 10 minutes.'}
          </p>
        )}
        {!contact && !verify && (
          <div className="storyPhoto">
            <Photo
              asset={
                story?.image_data ||
                items.find((i) => i.kind === 'homepage' && i.slug === 'about')?.image_data
              }
            />
          </div>
        )}
      </div>
      <div>
        {status}
        {contact
          ? form(
              'contact',
              <>
                {name}
                {email}
                {honeypot}
                <label>
                  Message
                  <textarea name="body" required maxLength={2000} />
                </label>
              </>,
              'Send message',
            )
          : form(
              actions[page] || page,
              <>
                {honeypot}

                {!verify && page !== 'reset-password' && email}
                {page === 'login' && (
                  <>
                    {pwd}
                    <label>
                      <input type="checkbox" name="remember" /> Remember This Device
                    </label>
                    <small>
                      Keep me signed in on this device and skip OTP verification on future logins.
                    </small>
                  </>
                )}
                {verify && <Otp totp={totp} />}
                {page === 'reset-password' && nextPwd}
              </>,
              page === 'forgot-password' ? 'Send code' : labels[page],
            )}
        {page === 'login' && (
          <p>
            Only remember a private device. Admin sessions still expire. Signing out keeps device
            trust until you revoke it or it expires.
          </p>
        )}
        {verify && (
          <Link
            className="action"
            to={purpose === 'reset' ? '/forgot-password' : '/login' + location.search}
          >
            Start again
          </Link>
        )}
        {verify && !totp && (
          <button className="action" disabled={busy || count > 0} onClick={() => run('resend')}>
            Resend code {count > 0 ? 'in ' + count + 's' : ''}
          </button>
        )}
        {page === 'login' && (
          <div className="flex justify-between">
            <Link className="action" to="/forgot-password">
              Forgot password?
            </Link>
          </div>
        )}
        {page === 'forgot-password' && (
          <Link className="action" to="/login">
            Back to sign in
          </Link>
        )}
      </div>
    </section>
  )
}
