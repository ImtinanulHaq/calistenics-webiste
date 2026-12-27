// Content is visible without JS. Observe just the next entrances, once per mounted node.
export function observeSections() {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        entry.target.classList.add('entered')
      }
    },
    { rootMargin: '0px 0px 28px' },
  )
  document
    .querySelectorAll('#main :is(.strip .split, .sectionHead, .tile, .film):not(.entered)')
    .forEach((el) => observer.observe(el))
  return () => observer.disconnect()
}
