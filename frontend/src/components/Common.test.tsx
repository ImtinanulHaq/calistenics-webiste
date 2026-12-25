// @vitest-environment jsdom
import { afterEach, test, expect, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Context } from '../services/api'
import { Theme } from '../layouts/Nav'
import Member, { Otp } from '../pages/Member'
import App from '../app/App'
import type { Site } from '../types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
test('theme choice persists', () => {
  render(<Theme />)
  fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'Dark' } })
  expect(localStorage.getItem('theme')).toBe('Dark')
})
test('pasted code is numeric and six digits', () => {
  render(<Otp />)
  const input = screen.getByRole('textbox') as HTMLInputElement
  fireEvent.change(input, { target: { value: '123 4567' } })
  expect(input.value).toBe('123456')
  expect(input.autocomplete).toBe('one-time-code')
})
const site = {
  name: 'Example',
  items: [],
  assets: {},
  user: null,
  people: [],
  location: 'Local',
} as unknown as Site
function show(path: string, app = true) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Context.Provider value={site}>{app ? <App /> : <Member page="signup" />}</Context.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
test('minor must record guardian consent', () => {
  show('/signup', false)
  expect(screen.queryByLabelText(/Guardian/)).toBeNull()
  fireEvent.change(screen.getByLabelText('Age'), { target: { value: '16' } })
  expect((screen.getByLabelText(/Guardian/) as HTMLInputElement).required).toBe(true)
})
test('visitors cannot load the dashboard', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(site)),
  )
  show('/admin')
  expect(screen.getByRole('status')).toBeTruthy()
  expect(await screen.findByText(/Staff access only/)).toBeTruthy()
})
test('network failure has a recovery button', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw Error('offline')
    }),
  )
  show('/')
  expect(await screen.findByText('Try again', {}, { timeout: 4000 })).toBeTruthy()
})
