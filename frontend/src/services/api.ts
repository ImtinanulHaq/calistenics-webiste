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
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch('/api/v1/' + path + '/', {
    method,
    headers: { 'X-CSRFToken': csrf(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({ error: 'Request failed. Refresh and try again.' }))
  if (!res.ok) throw Error(data.error || 'Unable to complete this request.')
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
  return new Promise<void>((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('POST', '/api/v1/' + path + '/')
    req.setRequestHeader('X-CSRFToken', csrf())
    req.upload.onprogress = (e) => progress(Math.round((e.loaded / e.total) * 100))
    req.responseType = 'json'
    req.onload = () =>
      req.status < 300 ? resolve() : reject(Error(req.response?.error || 'Upload failed.'))
    req.onerror = () => reject(Error('Network unavailable.'))
    req.send(data)
  })
}
