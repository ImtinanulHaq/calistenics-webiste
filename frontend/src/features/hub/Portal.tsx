import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, LogOut, ShieldCheck } from 'lucide-react'
import { Context, api, useSite } from '../../services/api'
import type { User } from '../../types'
import { Fields, steps, assessment } from './Editor'
import type { Values } from './model'

const root = '/performance-hub',
  signin = root + '/sign-in',
  signup = root + '/sign-up'
const sessionKey = ['training-session']
export function useAccess() {
  const cache = useQueryClient()
  const user = useSite().user
  return async (action: string, body: unknown = {}) => {
    const result = await api<{ next: string }>(
      'hub/auth/' + action + (user ? '?owner=' + user.id : ''),
      body,
    )
    if (['logout', 'delete', 'revoke'].includes(action)) cache.removeQueries({ queryKey: ['hub'] })
    await cache.invalidateQueries({ queryKey: sessionKey })
    return result
  }
}
export function Portal({ children }: { children: ReactNode }) {
  const site = useSite(),
    path = useLocation().pathname.replace(/\/$/, '')
  const { data, error, refetch } = useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) =>
      api<{ user: User | null }>('hub/auth/session', undefined, 'GET', signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const user = data?.user ?? null
  return (
    <Context.Provider value={{ ...site, user }}>
      <div className="training" data-theme="Dark">
        <div className="hubTop">
          <a href="/">
            <ArrowLeft size={16} /> The Cali Crew
          </a>
          <span>
            <Activity size={18} /> Performance Hub
          </span>
          {user && <Logout />}
        </div>
        <div className="hubShell">
          {error ? (
            <div role="alert">
              {error.message} <button onClick={() => refetch()}>Retry</button>
            </div>
          ) : !data ? (
            <p role="status">Checking your training session…</p>
          ) : user ? (
            path === root ? (
              <div key={user.id}>{children}</div>
            ) : (
              <Navigate replace to={root} />
            )
          ) : path === signin || path === signup ? (
            <Access key={path} register={path === signup} />
          ) : (
            <Navigate replace to={signin} />
          )}
        </div>
      </div>
    </Context.Provider>
  )
}
function Logout() {
  const access = useAccess()
  const [error, set] = useState('')
  return (
    <div>
      <button onClick={() => access('logout').catch((e) => set(e.message))}>
        <LogOut size={16} /> Sign out
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
function Access({ register }: { register: boolean }) {
  const nav = useNavigate(),
    access = useAccess(),
    location = useLocation()
  const [step, next] = useState(0),
    [otp, verify] = useState(false),
    [seconds, tick] = useState(0)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [notice, say] = useState(
      location.state?.created ? 'Account created. Sign in to verify your device.' : '',
    )
  const [identity, change] = useState<Values>({}),
    [info, set] = useState<Values>({}),
    [strength, assess] = useState<Values>({}),
    [body, measure] = useState<Values>({})
  useEffect(() => {
    if (seconds) {
      const id = setTimeout(() => tick(seconds - 1), 1000)
      return () => clearTimeout(id)
    }
  }, [seconds])
  function input(key: string, label: string, type = 'text', complete?: string) {
    return (
      <label>
        {label}
        <input
          name={key}
          type={type}
          required
          value={String(Reflect.get(identity, key) ?? '')}
          autoComplete={complete}
          min={key === 'age' ? 13 : undefined}
          max={key === 'age' ? 120 : undefined}
          minLength={type === 'password' && register ? 12 : undefined}
          maxLength={type === 'password' ? 128 : key === 'name' ? 100 : 254}
          onChange={(e) => change({ ...identity, [key]: e.target.value })}
        />
      </label>
    )
  }
  async function submit(action: string, form?: HTMLFormElement) {
    wait(true)
    fail('')
    say('')
    try {
      if (register) {
        if (identity.password !== identity.confirmation) throw Error('Passwords do not match.')
        if (step < 2) {
          next(step + 1)
          return
        }
        const { goal, ...details } = info
        await api('hub/auth/signup', {
          ...identity,
          profile: {
            ...details,
            assessment: strength,
            goals: goal ? [{ priority: 'High', name: goal }] : [],
          },
          body,
        })
        nav(signin, { replace: true, state: { created: true } })
      } else if (action === 'verify') {
        await access('verify', {
          code: new FormData(form).get('code'),
          remember: new FormData(form).has('remember'),
        })
      } else {
        const result = await access(action, action === 'login' ? identity : {})
        if (result.next === 'account') return
        change({})
        verify(true)
        tick(60)
        say('Check your email. The code expires in 10 minutes.')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="accessGrid">
      <div className="introduction">
        <div className="eyebrow">The Cali Crew / Training</div>
        <h1>
          Performance <em>Hub</em>
        </h1>
        <p>
          Plan your week, log every session and see how your strength and skills change over time.
        </p>
        <span>
          <ShieldCheck size={18} /> Private training journal
        </span>
      </div>
      <div className="accessCard">
        {!otp && (
          <div className="switch">
            <Link aria-current={!register ? 'page' : undefined} to={signin}>
              Sign in
            </Link>
            <Link aria-current={register ? 'page' : undefined} to={signup}>
              Sign up
            </Link>
          </div>
        )}
        {register && <p className="eyebrow">Step {step + 1} / 3</p>}
        <h2>
          {otp
            ? 'Verify this device'
            : register
              ? ['Create your account', 'Training profile', 'Strength & recovery'].at(step)
              : 'Member sign in'}
        </h2>
        {notice && <p role="status">{notice}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(otp ? 'verify' : 'login', e.currentTarget)
          }}
        >
          {otp ? (
            <>
              <label>
                Verification code
                <input
                  autoComplete="one-time-code"
                  required
                  inputMode="numeric"
                  name="code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                />
              </label>
              <label>
                <input type="checkbox" name="remember" /> Remember this device
              </label>
              <small>
                Skip email codes for 90 days, even after sign out. Only use this on a private
                device.
              </small>
            </>
          ) : step === 0 ? (
            <>
              {register && (
                <>
                  {input('name', 'Full name', 'text', 'name')}
                  {input('age', 'Age', 'number')}
                </>
              )}
              {input('email', 'Email', 'email', 'email')}
              {input(
                'password',
                register ? 'Password · 12 characters minimum' : 'Password',
                'password',
                register ? 'new-password' : 'current-password',
              )}
              {register && input('confirmation', 'Confirm password', 'password', 'new-password')}
            </>
          ) : step === 1 ? (
            <>
              <p>Choose your level. Other training details are optional.</p>
              <Fields fields={[...steps[0], ['goal', 'Primary goal']]} values={info} change={set} />
              <Fields
                fields={['kg', 'height', 'waist', 'chest', 'fat'].map((x, i) => [
                  x,
                  ['Weight (kg)', 'Height (cm)', 'Waist (cm)', 'Chest (cm)', 'Body fat %'].at(i)!,
                  'number',
                ])}
                values={body}
                change={measure}
              />
            </>
          ) : (
            <>
              <p>Optional. Leave unfamiliar exercises blank. You can update these later.</p>
              <Fields
                fields={assessment.map((x) => [x, x, 'number'])}
                values={strength}
                change={assess}
              />
              <Fields
                fields={[...steps[1], ...steps[2].filter((x) => x[0] !== 'ai')]}
                values={info}
                change={set}
              />
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {step > 0 && (
            <button
              type="button"
              onClick={() => {
                next(step - 1)
                fail('')
              }}
            >
              Back
            </button>
          )}
          <button disabled={busy || (step === 1 && !info.level)} className="btn">
            {busy
              ? 'Please wait…'
              : register
                ? step < 2
                  ? 'Continue'
                  : 'Create account'
                : otp
                  ? 'Verify code'
                  : 'Sign in'}
          </button>
        </form>
        {otp ? (
          <>
            <button disabled={busy || !!seconds} onClick={() => submit('resend')}>
              Resend code {seconds ? seconds + 's' : ''}
            </button>
            <button
              onClick={() => {
                verify(false)
                fail('')
                say('')
              }}
            >
              Start again
            </button>
          </>
        ) : (
          !register && (
            <>
              <p>New devices need an email code. Sign out before leaving a shared device.</p>
              <Link to="/forgot-password">Forgot password?</Link>
            </>
          )
        )}
      </div>
    </div>
  )
}
