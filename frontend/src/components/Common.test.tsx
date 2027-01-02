// @vitest-environment jsdom
import { afterEach, test, expect, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Context } from '../services/api'
import { Theme } from '../layouts/Nav'
import { Photo } from './Common'
import Member, { Otp } from '../pages/Member'
import App from '../app/App'
import type { Site } from '../types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
test('theme choice persists', () => {
  render(<Theme />)
  fireEvent.click(screen.getByRole('button', { name: 'Dark theme' }))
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
        <Context.Provider value={site}>{app ? <App /> : <Member page="login" />}</Context.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
test('direct sign in has no public registration link', () => {
  show('/account', false)
  expect(screen.getByLabelText('Email')).toBeTruthy()
  const remember = screen.getByLabelText('Remember This Device') as HTMLInputElement
  expect(remember.checked).toBe(false)
  fireEvent.click(remember)
  expect(remember.checked).toBe(true)
  expect(screen.queryByText('Create account')).toBeNull()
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

test('a failed card recovers when the admin replaces its image', () => {
  const asset = {
    id: '1',
    alt: 'Cover',
    description: '',
    slot: '',
    x: 50,
    y: 50,
    file: '/large.webp',
    small: '/small.webp',
  }
  const { rerender } = render(<Photo thumbnail asset={asset} fallback="athletes" />)
  const photo = screen.getByAltText('Cover')
  expect(photo.getAttribute('loading')).toBe('lazy')
  expect(photo.getAttribute('sizes')).toMatch(/^auto,/)
  fireEvent.error(photo)
  expect(screen.getByRole('img', { name: 'Default profile avatar' })).toBeTruthy()
  rerender(<Photo thumbnail asset={{ ...asset, file: '/replacement.webp', small: '' }} />)
  expect(screen.getByAltText('Cover').getAttribute('src')).toBe('/replacement.webp')
})
