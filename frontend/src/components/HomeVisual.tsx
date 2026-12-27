import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Asset } from '../types'
import { Photo } from './Common'
import { ContentPlaceholder } from './ContentPlaceholder'

// Allow only the most visible loop to play. No video URL is assigned before visibility.
const candidates = new Map<HTMLVideoElement, number>()
function updatePlayback() {
  let best: HTMLVideoElement | undefined
  let score = 0
  for (const [video, area] of candidates) {
    if (area > score && !document.hidden) {
      best = video
      score = area
    }
  }
  for (const video of candidates.keys()) {
    if (video !== best) video.pause()
    else if (video.paused) {
      if (!video.src) video.src = video.dataset.source!
      video.muted = true
      video.play().catch(() => {
        // Keep the poster visible when browser autoplay policy blocks playback.
      })
    }
  }
}

function Loop({ asset, hero, paused }: { asset: Asset; hero: boolean; paused: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, fail] = useState(false)
  const [posterError, hide] = useState(false)
  useEffect(() => {
    const video = ref.current
    if (!video || failed || paused || !('IntersectionObserver' in window)) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let area = 0
    function refresh() {
      if (!video) return
      const save = (navigator as Navigator & { connection?: { saveData: boolean } }).connection
        ?.saveData
      candidates.set(video, motion.matches || save ? 0 : area)
      updatePlayback()
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        area = entry.isIntersecting
          ? entry.intersectionRect.width * entry.intersectionRect.height
          : 0
        refresh()
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    )
    observer.observe(video)
    document.addEventListener('visibilitychange', refresh)
    motion.addEventListener('change', refresh)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', refresh)
      motion.removeEventListener('change', refresh)
      candidates.delete(video)
      video.pause()
      updatePlayback()
    }
  }, [failed, paused])
  return (
    <>
      {posterError ? (
        <ContentPlaceholder kind="reels" />
      ) : (
        <img
          src={asset.small}
          alt={asset.alt}
          loading={hero ? 'eager' : 'lazy'}
          fetchPriority={hero ? 'high' : 'auto'}
          onError={() => hide(true)}
        />
      )}
      {!failed && (
        <video
          ref={ref}
          aria-hidden="true"
          data-source={asset.file}
          preload="none"
          muted
          loop
          playsInline
          onPlaying={(e) => e.currentTarget.classList.add('playing')}
          onError={() => fail(true)}
        />
      )}
    </>
  )
}

export function HomeVisual({ asset, hero = false }: { asset?: Asset; hero?: boolean }) {
  const [paused, setPaused] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(() => hero || !('IntersectionObserver' in window))
  const loop = asset?.file.split('?')[0].endsWith('.mp4')
  // The story frame has a fixed CSS height. Keep distant photos out of
  // the browser's extended lazy-loading range while the hero is loading.
  useEffect(() => {
    if (near || loop || !frame.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          setNear(true)
        }
      },
      { rootMargin: '400px 0px' },
    )
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [near, loop])
  return (
    <>
      <div ref={frame} className={hero ? 'heroImage' : 'storyPhoto'}>
        {asset && loop ? (
          <Loop key={asset.file} asset={asset} paused={paused} hero={hero} />
        ) : (
          near && <Photo asset={asset} hero={hero} />
        )}
      </div>
      {loop && (
        <button
          className="loopToggle"
          aria-label={paused ? 'Resume background video' : 'Pause background video'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
      )}
    </>
  )
}
