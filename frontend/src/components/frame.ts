import type { CSSProperties } from 'react'
import type { Asset } from '../types'

export type Frame = Pick<Asset, 'fit' | 'zoom' | 'x' | 'y'>

export function frameStyle(
  { fit, zoom = 1, x, y }: Frame,
  hero = false,
  mobile = false,
): CSSProperties {
  const automatic = !fit || fit === 'auto'
  const point =
    hero && automatic && mobile
      ? '65% 18%'
      : x + '% ' + (hero && automatic && y === 50 ? 20 : y) + '%'
  return {
    objectFit: automatic ? undefined : fit,
    objectPosition: point,
    ...(zoom > 1 && fit === 'cover' ? { scale: String(zoom), transformOrigin: point } : {}),
  }
}
