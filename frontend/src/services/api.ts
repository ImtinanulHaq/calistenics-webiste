import { createContext, useContext } from 'react'
import type { Site } from '../types'
export const Context = createContext<Site | null>(null)
export function useSite() {
  return useContext(Context)!
}
export function csrf() {
  return (
    document.cookie
      .split('; ')
      .find((x) => x.startsWith('csrftoken='))
      ?.slice(10) ?? ''
  )
}
function requestError(status: number, data: unknown, retry: string | null) {
  const detail =
    typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
      ? data.error
      : ''
  if (status === 429) {
    const seconds = Number(retry)
    return Error(
      seconds > 0
        ? `Too many attempts. Try again in ${seconds} seconds.`
        : 'Too many attempts. Please wait before retrying.',
    )
  }
  if (status === 413) return Error('The upload is too large. Choose a smaller file.')
  if (status === 401 || status === 403)
    return Error('Access denied. Check your permissions or sign in again in another tab.')
  if (status >= 500 && detail.startsWith('AI Coach: ')) return Error(detail)
  if (status >= 500)
    return Error('The service is temporarily unavailable. Please try again shortly.')
  return Error(detail || 'The server could not process this request. Check the form and try again.')
}

export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/v1/' + (path.includes('?') ? path.replace('?', '/?') : path + '/'), {
      method,
      headers: { 'X-CSRFToken': csrf(), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal:
        signal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
          : AbortSignal.timeout(30000),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'TimeoutError'
    )
      throw Error('Request timed out. Check whether the change was saved before retrying.')
    throw Error('Unable to connect. Check your connection and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw requestError(res.status, data, res.headers.get('Retry-After'))
  if (data === null)
    throw Error('The server returned an unexpected response. Please refresh and try again.')
  return data
}
export async function loadSite(): Promise<Site> {
  const [config, content, session] = await Promise.all([
    api<Site>('site-config'),
    api<Site>('content'),
    api<Site>('auth/session'),
  ])
  return { ...config, ...content, ...session }
}
export function upload(path: string, data: FormData, progress: (n: number) => void) {
  return new Promise<{ id: string; status: string }>((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('POST', '/api/v1/' + path + '/')
    req.setRequestHeader('X-CSRFToken', csrf())
    req.upload.onprogress = (e) => progress(Math.round((e.loaded / e.total) * 100))
    req.responseType = 'json'
    req.onload = () =>
      req.status >= 200 && req.status < 300 && req.response
        ? resolve(req.response)
        : reject(requestError(req.status, req.response, req.getResponseHeader('Retry-After')))
    req.timeout = 300000
    req.ontimeout = () =>
      reject(Error('Upload timed out. Check the media library before retrying.'))
    req.onerror = () => reject(Error('Network unavailable.'))
    req.send(data)
  })
}
