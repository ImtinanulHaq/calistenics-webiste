import { PageCopy } from '../components/PageCopy'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, useSite } from '../services/api'
import { ButtonLink, Photo, MapView } from '../components/Common'
import type { User } from '../types'
import { warning } from './Public'

type Result = { next?: string; purpose?: string; codes?: string[]; secret?: string }
type Data = Record<string, string | boolean>
type Me = User & { application?: { status: string }; events: { title: string; id: string }[] }
const labels: Record<string, string> = {
  signup: 'Create account',
  login: 'Sign in',
  'forgot-password': 'Reset password',
  'reset-password': 'Set password',
  'verify-otp': 'Verify code',
  contact: 'Contact us',
  join: 'Join us',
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
  const { register, watch } = useForm<Data>()
  const [error, fail] = useState(''),
    [note, say] = useState(''),
    [busy, wait] = useState(false)
  const [secret, setSecret] = useState(''),
    [codes, setCodes] = useState<string[]>([])
  const [count, tick] = useState(60)
  const purpose = sessionStorage.getItem('purpose')
  const totp = purpose === 'totp'
  const join = page === 'join',
    account = page === 'account',
    signup = page === 'signup',
    contact = page === 'contact',
    verify = page === 'verify-otp'
  const { data: me } = useQuery({
    queryKey: ['me', user?.id],
    queryFn: () => api<Me>('me'),
    enabled: !!user && (account || join),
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
      else if (action === 'contact' || action === 'apply')
        await api(action === 'apply' ? 'me/apply' : 'contact', data)
      else {
        const result = await api<Result>('auth/' + action, data)
        if (result.purpose) sessionStorage.setItem('purpose', result.purpose)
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
  const age = (
    <label>
      Age
      <input
        type="number"
        min={13}
        max={120}
        {...register('age')}
        defaultValue={join ? user?.age : undefined}
        readOnly={join}
        required
      />
    </label>
  )
  const guardian = Number(join ? user?.age : watch('age')) > 0 &&
    Number(join ? user?.age : watch('age')) < 18 && (
      <label>
        Guardian name, contact and consent confirmation
        <input name="guardian" required maxLength={255} />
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
  const signIn = (
    <div className="buttons">
      <ButtonLink to="/signup">Create account</ButtonLink>
      <ButtonLink to="/login" outline>
        Sign in
      </ButtonLink>
    </div>
  )
  const story = items.find((i) => i.kind === 'pages' && i.slug === page)
  if (account)
    return (
      <section className="wrap page">
        <h1>{story?.title || 'My account'}</h1>
        <PageCopy page={story} image />
        {!user ? (
          signIn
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
                    {user.age >= 18 && (
                      <label>
                        <input name="consent" type="checkbox" defaultChecked={user.consent} />{' '}
                        Publish my profile after staff approval
                      </label>
                    )}
                  </>,
                  'Save profile',
                )}
                <h2>Membership</h2>
                {me?.application ? (
                  <p>{me.application.status}</p>
                ) : (
                  <ButtonLink to="/join">Apply to join</ButtonLink>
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
        {join && (
          <p>
            Membership is separate from your account. Verify your email, then submit the
            application.
          </p>
        )}
        {contact && (
          <>
            <p>{site.contact}</p>
            {items
              .filter((i) => i.kind === 'social')
              .map((x) => (
                <a key={x.id} href={x.link}>
                  {x.title}
                </a>
              ))}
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
        {join ? (
          !user ? (
            signIn
          ) : me?.application ? (
            <p>Application · {me.application.status}</p>
          ) : (
            form(
              'apply',
              <>
                {name}
                {age}
                {guardian}
                <label>
                  Phone
                  <input name="phone" type="tel" required />
                </label>
                <label>
                  Area of Faisalabad
                  <input name="area" required />
                </label>
                <label>
                  Experience
                  <select name="level">
                    <option>Beginner</option>
                    <option>Intermediate</option>
                    <option>Advanced</option>
                  </select>
                </label>
                <label>
                  Goals
                  <textarea name="goals" required />
                </label>
                <p>{warning}</p>
                <label>
                  <input name="medical" type="checkbox" required /> I understand the health risks.
                </label>
                <label>
                  <input name="consent" type="checkbox" required /> I agree to the terms and data
                  use.
                </label>
              </>,
              'Submit application',
            )
          )
        ) : contact ? (
          form(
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
        ) : (
          form(
            actions[page] || page,
            <>
              {honeypot}
              {signup && name}
              {!verify && page !== 'reset-password' && email}
              {signup && (
                <>
                  {age}
                  {guardian}
                </>
              )}
              {page === 'login' && pwd}
              {verify && <Otp totp={totp} />}
              {page === 'reset-password' && nextPwd}
            </>,
            signup || page === 'forgot-password' ? 'Send code' : labels[page],
          )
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
            <Link className="action" to="/signup">
              Create account
            </Link>
          </div>
        )}
        {(signup || page === 'forgot-password') && (
          <Link className="action" to="/login">
            Back to sign in
          </Link>
        )}
      </div>
    </section>
  )
}
