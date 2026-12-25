import { lazy, Suspense, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Routes, Route, useLocation, Link } from 'react-router-dom'
import { Nav, Footer } from '../layouts/Nav'
import Home from '../pages/Home'
import { Context, loadSite } from '../services/api'
const Public = lazy(() => import('../pages/Public'))
const Member = lazy(() => import('../pages/Member'))
const Admin = lazy(() => import('../pages/Admin'))
export function ErrorPage({ message }: { message: string }) {
  return (
    <section className="wrap page">
      <h1>{message}</h1>
      <Link className="action" to="/">
        Back home
      </Link>{' '}
      <button className="btn" onClick={() => location.reload()}>
        Try again
      </button>
    </section>
  )
}
export default function App() {
  const { pathname } = useLocation()
  const { data, isLoading } = useQuery({ queryKey: ['site'], queryFn: loadSite })
  useEffect(() => {
    if (data) {
      const [kind, slug] = pathname.slice(1).split('/')
      const item = data.items.find(
        (i) => (i.kind === kind && i.slug === slug) || (i.kind === 'pages' && i.slug === kind),
      )
      document.title =
        (item?.title || kind.replaceAll('-', ' ') || data.tagline) + ' | ' + data.name
    }
  }, [pathname, data])
  if (isLoading)
    return (
      <p className="wrap page" role="status">
        Loading…
      </p>
    )
  if (!data)
    return <ErrorPage message={navigator.onLine ? 'Service unavailable' : 'You are offline'} />
  return (
    <Context.Provider value={data}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route
              path="/admin"
              element={
                data.user && data.user.role !== 'member' ? (
                  <Admin />
                ) : (
                  <ErrorPage message="403 · Staff access only" />
                )
              }
            />
            {[
              'login',
              'signup',
              'verify-otp',
              'forgot-password',
              'reset-password',
              'account',
              'join',
              'contact',
            ].map((k) => (
              <Route key={k} path={'/' + k} element={<Member key={k} page={k} />} />
            ))}
            <Route path="*" element={<Public key={pathname} />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </Context.Provider>
  )
}
