import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import '../theme/site.css'

// A tab can outlive the hashed chunks of a previous release. Never silently
// reload an editing session or retry an import indefinitely.
class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="wrap page" role="alert">
        <h1>Unable to open this page</h1>
        <p>
          Check your connection and reload to get the latest version. Check saved entries before
          retrying a change.
        </p>
        <button className="btn" onClick={() => location.reload()}>
          Reload page
        </button>
      </main>
    ) : (
      this.props.children
    )
  }
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30000, refetchOnWindowFocus: false } },
})
const initial = document.getElementById('initial-site')
if (initial?.textContent) {
  client.setQueryData(['site'], JSON.parse(initial.textContent))
  initial.remove()
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <PageBoundary>
        <App />
      </PageBoundary>
    </BrowserRouter>
  </QueryClientProvider>,
)
