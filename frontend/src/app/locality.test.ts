// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { canPrepare, idle, watchPhoto } from './locality'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('optional work respects bandwidth and visibility', () => {
  expect(canPrepare({ saveData: true })).toBe(false)
  expect(canPrepare({ effectiveType: '3g' })).toBe(false)
  expect(canPrepare({ downlink: 1 })).toBe(false)
  expect(canPrepare({ effectiveType: '4g', downlink: 5 })).toBe(true)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  expect(canPrepare({})).toBe(false)
})

test('navigation cancels pending idle work', () => {
  vi.useFakeTimers()
  const run = vi.fn()
  const stop = idle(run)
  stop()
  vi.runAllTimers()
  expect(run).not.toHaveBeenCalled()
})

test('only two adjacent frames mount per batch and leaving the page cancels the rest', () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        private callback: (entries: unknown[]) => void,
        private options: { rootMargin: string },
      ) {}
      observe() {
        if (this.options.rootMargin.startsWith('1100'))
          this.callback([
            {
              isIntersecting: true,
              boundingClientRect: { top: innerHeight + 900, bottom: innerHeight + 1200 },
            },
          ])
      }
      disconnect() {}
    },
  )
  const show = vi.fn()
  const stops = Array.from({ length: 4 }, () => watchPhoto(document.createElement('div'), show))
  vi.advanceTimersByTime(125)
  expect(show).toHaveBeenCalledTimes(2)
  stops.forEach((stop) => stop())
  vi.runAllTimers()
  expect(show).toHaveBeenCalledTimes(2)
})
