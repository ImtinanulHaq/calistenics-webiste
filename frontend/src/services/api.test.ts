// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { api } from './api'

afterEach(() => vi.unstubAllGlobals())

test('shows field feedback without raw JSON', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ error: 'Title is required.' }, { status: 400 }),
  )
  await expect(api('test')).rejects.toThrow('Title is required.')
})

test('shows a retry delay for throttled requests', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('', { status: 429, headers: { 'Retry-After': '60' } }),
  )
  await expect(api('test')).rejects.toThrow('60 seconds')
})

test('hides raw server errors and handles broken responses', async () => {
  vi.stubGlobal('fetch', async () => new Response('<html>Proxy error</html>', { status: 502 }))
  await expect(api('test')).rejects.toThrow('temporarily unavailable')
  vi.stubGlobal('fetch', async () => new Response('not JSON'))
  await expect(api('test')).rejects.toThrow('unexpected response')
})

test('handles offline and timed-out requests', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await expect(api('test')).rejects.toThrow('Check your connection')
  vi.stubGlobal('fetch', async () => {
    throw new DOMException('timeout', 'TimeoutError')
  })
  await expect(api('test')).rejects.toThrow('timed out')
})

test('superseded admin reads cancel without surfacing a connection error', async () => {
  const pending = new AbortController()
  vi.stubGlobal(
    'fetch',
    (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(options.signal?.reason))
      }),
  )
  const result = api('admin/pages', undefined, 'GET', pending.signal)
  pending.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
})
