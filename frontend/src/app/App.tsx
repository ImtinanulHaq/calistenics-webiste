import { PageCopy } from '../components/PageCopy'
import { useContext, lazy, Suspense, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Routes, Route, useLocation, Link } from 'react-router-dom'
import { Nav, Footer } from '../layouts/Nav'
import Home from '../pages/Home'
import { Context, loadSite } from '../services/api'
import Public from '../pages/Public'
import { observeSections } from './motion'
const Hub = lazy(() => import('../features/hub/Hub'))
const Member = lazy(() => import('../pages/Member'))
const Admin = lazy(() => import('../pages/Admin'))
export function ErrorPage({ message, code }: { message: string; code?: string }) {
  const page = useContext(Context)?.items.find((i) => i.kind === 'pages' && i.slug === code)
  return (
    <section className="wrap page">
      <h1>{page?.title || message}</h1>
      <PageCopy page={page} image />
      <Link className="action" to="/">
        Back home
      </Link>{' '}
      <button className="btn" onClick={() => location.reload()}>
        Try again
      </button>
    </section>
  )
}
function Loading() {
  return (
    <div className="wrap page routeLoading" role="status">
      <span className="sr-only">Loading…</span>
    </div>
  )
}

export default function App() {
  const { pathname } = useLocation()
  const { data, isLoading } = useQuery({ queryKey: ['site'], queryFn: loadSite })
  useEffect(() => {
    if (data && pathname !== '/admin') return observeSections()
  }, [pathname, data])
  useEffect(() => {
    if (data) {
      const [kind, slug] = pathname.slice(1).split('/')
      const item = data.items.find((i) =>
        slug ? i.kind === kind && i.slug === slug : i.kind === 'pages' && i.slug === kind,
      )
      const seo = data.items.find((i) => i.kind === 'seo' && i.slug === (kind || 'home'))
      document.title =
        (seo?.title || item?.title || kind.replaceAll('-', ' ') || data.tagline) + ' | ' + data.name
    }
  }, [pathname, data])
  if (isLoading) return <Loading />
  if (!data)
    return <ErrorPage message={navigator.onLine ? 'Service unavailable' : 'You are offline'} />
  return (
    <Context.Provider value={data}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Nav />
      <Suspense
        fallback={
          <main id="main">
            <Loading />
          </main>
        }
      >
        <main id="main">
          <Routes>
            <Route
              path="/performance-hub"
              element={
                data.user ? <Hub key={data.user.id} /> : <Navigate replace to="/login?next=hub" />
              }
            />
            <Route path="/" element={<Home />} />
            <Route
              path="/admin"
              element={
                data.user && data.user.role !== 'member' ? (
                  <Admin />
                ) : (
                  <ErrorPage code="403" message="403 · Staff access only" />
                )
              }
            />
            {['login', 'verify-otp', 'forgot-password', 'reset-password', 'account', 'contact'].map(
              (k) => (
                <Route
                  key={k}
                  path={'/' + k}
                  element={<Member key={k} page={k === 'account' && !data.user ? 'login' : k} />}
                />
              ),
            )}
            <Route path="*" element={<Public key={pathname} />} />
          </Routes>
        </main>
        <Footer />
      </Suspense>
    </Context.Provider>
  )
}
