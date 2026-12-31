import type { Item } from '../types'

type Connection = { saveData?: boolean; effectiveType?: string; downlink?: number }

export function canPrepare(
  network = (navigator as Navigator & { connection?: Connection }).connection,
) {
  return (
    !document.hidden &&
    !network?.saveData &&
    (!network?.effectiveType || network.effectiveType === '4g') &&
    (network?.downlink == null || network.downlink >= 2)
  )
}

// Optional work must never delay routing or keep running on a departed page.
export function idle(task: () => void) {
  if (!canPrepare()) return () => {}
  const run = () => {
    if (canPrepare()) task()
  }
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run)
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(run, 250)
  return () => clearTimeout(id)
}

export const openHub = () => import('../features/hub/Hub')
export const openGuide = () => import('../components/Guide')
export const openMember = () => import('../pages/Member')
const next = new Map([
  ['/', 'about'],
  ['/about', 'programs'],
  ['/programs', 'skills'],
  ['/skills', 'community'],
])

export function prepareLinks(path: string, items: Item[]) {
  if (path.startsWith('/performance-hub') || path.startsWith('/admin')) return
  let delay: number | undefined
  let cancel = () => {}
  let image: HTMLImageElement | undefined
  function prepare(slug: string) {
    if (!canPrepare()) return
    if (slug === 'performance-hub') return void openHub().catch(() => {})
    if (slug === 'contact') return void openMember().catch(() => {})
    const page = items.find((i) => i.kind === 'pages' && i.slug === slug)
    if (
      !page ||
      ![
        'about',
        'programs',
        'community',
        'skills',
        'athletes',
        'calisthenics',
        'shop',
        'events',
      ].includes(slug)
    )
      return
    if (page.has_guide || slug === 'programs') void openGuide().catch(() => {})
    // Only one same-origin, reduced-size cover per visit. Never warm video or embeds.
    const cover = page.image_data || items.find((i) => i.kind === slug && i.image_data)?.image_data
    if (!cover?.small || image || cover.file.split('?')[0].endsWith('.mp4')) return
    const url = new URL(cover.small, location.href)
    if (
      url.origin === location.origin &&
      !Array.from(document.images).some((img) => img.currentSrc === url.href)
    ) {
      image = new Image()
      image.fetchPriority = 'low'
      image.src = url.href
    }
  }
  function intent(e: Event) {
    const link = e.target instanceof Element && e.target.closest('a')
    if (!link || link.origin !== location.origin || link.pathname === path) return
    const slug = link.pathname.split('/')[1]
    clearTimeout(delay)
    if (e.type === 'pointerover') delay = window.setTimeout(() => prepare(slug), 90)
    else prepare(slug)
  }
  function leave() {
    clearTimeout(delay)
  }
  function loaded() {
    const likely = next.get(path)
    if (likely) cancel = idle(() => prepare(likely))
  }
  if (document.readyState === 'complete') loaded()
  else window.addEventListener('load', loaded, { once: true })
  document.addEventListener('pointerover', intent)
  document.addEventListener('pointerout', leave)
  document.addEventListener('focusin', intent)
  document.addEventListener('pointerdown', intent)
  return () => {
    leave()
    cancel()
    window.removeEventListener('load', loaded)
    document.removeEventListener('pointerover', intent)
    document.removeEventListener('pointerout', leave)
    document.removeEventListener('focusin', intent)
    document.removeEventListener('pointerdown', intent)
  }
}

// Share a queue across story frames. Visible images bypass the speculative budget.
const nearby = new Map<Element, () => void>()
let schedule: number | undefined
function drain() {
  schedule = undefined
  if (!canPrepare()) return
  for (const show of Array.from(nearby.values()).slice(0, 2)) show()
  if (nearby.size) schedule = window.setTimeout(drain, 300)
}
export function watchPhoto(frame: Element, mount: () => void) {
  const show = () => {
    stop()
    mount()
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) nearby.delete(frame)
      else if (
        entry.boundingClientRect.top < innerHeight + 400 &&
        entry.boundingClientRect.bottom > -400
      )
        show()
      else {
        nearby.set(frame, show)
        if (schedule === undefined) schedule = window.setTimeout(drain, 120)
      }
    },
    { rootMargin: '1100px 0px' },
  )
  const immediate = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) show()
    },
    { rootMargin: '400px 0px' },
  )
  function stop() {
    nearby.delete(frame)
    observer.disconnect()
    immediate.disconnect()
  }
  if (canPrepare()) observer.observe(frame)
  immediate.observe(frame)
  return stop
}
