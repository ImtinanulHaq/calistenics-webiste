import type { Asset } from '../types'
import { useState } from 'react'
import { frameStyle, type Frame } from './frame'
import { placements, type Placement } from './placements'
import './image-frame.css'

export const full: Frame = { fit: 'contain', zoom: 1, x: 50, y: 50 }
export function SelectedImage({
  asset,
  placement,
  extra = false,
}: {
  asset: Asset
  placement: Placement
  extra?: boolean
}) {
  const [open, toggle] = useState(false)
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        Preview {extra ? 'extra' : 'selected'} image · {asset.alt}
      </summary>
      {open && <ImageFrame placement={placement} frame={asset} src={asset.file} />}
      <p>
        To change the crop, edit this image in Media library.{' '}
        {extra ? 'Deselect it under Extra images' : 'Select No image under Change image'} to detach
        it without deleting it.
      </p>
    </details>
  )
}
export function ImageFrame({
  placement,
  src,
  frame,
  change,
  reset,
  library = false,
}: {
  placement: Placement
  src?: string
  frame: Frame
  change?: (f: Frame) => void
  reset?: () => void
  library?: boolean
}) {
  const [preview, pick] = useState<Placement>()
  const sample = preview || placement
  const [size, measure] = useState({ width: 0, height: 0 })
  const { width, height } = size
  const { title, views, width: min } = Reflect.get(placements, sample)
  const ratio = views[0].ratio || (width ? width / height : 1)
  const fit =
    frame.fit === 'auto' || !frame.fit
      ? sample === 'about' || sample === 'logo'
        ? 'contain'
        : 'cover'
      : frame.fit
  const zoom = frame.zoom || 1
  const mismatch =
    width && views.some((v) => v.ratio && Math.abs(width / height / v.ratio - 1) > 0.001)
  const cut = fit === 'cover' && (zoom > 1 || !!mismatch)
  const controls = [
    { key: 'zoom', label: 'Zoom', value: zoom },
    { key: 'x', label: 'Horizontal', value: frame.x },
    { key: 'y', label: 'Vertical', value: frame.y },
  ]
  const dims = (w: number) => w + ' × ' + Math.round(w / ratio)
  return (
    <div className="imageGuide">
      {(library || placement === 'library') && (
        <label>
          Preview placement
          <select value={sample} onChange={(e) => pick(e.target.value as Placement)}>
            {Object.entries(placements).map(([id, p]) => (
              <option key={id} value={id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <strong>{title}</strong>
      <div>
        Display · {fit === 'cover' ? 'Cover (edges may be cropped)' : 'Contain (no cropping)'}
      </div>
      <div>
        {views
          .map((v) => v.name + (v.ratio ? ' ' + Number(v.ratio.toFixed(2)) + ':1' : ''))
          .join(' · ')}
      </div>
      {sample === 'library' && !width ? (
        <p>Any ratio. Select the intended placement for pixel sizes.</p>
      ) : (
        <p>
          Recommended {dims(min * 2)} px · Minimum for clarity {dims(min)} px at the first ratio.
          Smaller files are accepted.
        </p>
      )}
      <p>
        Portrait, square and landscape supported. Contain shows the whole photo with space around
        it. Cover trims edges to fill the frame.
      </p>
      {['hero', 'about', 'story', 'page'].includes(sample) && (
        <p>
          Examples at 1440 × 900 and 390 × 844. The frame varies with screen size and page content.
        </p>
      )}
      {src && (
        <>
          {change && (
            <label>
              Display mode
              <select
                value={frame.fit}
                onChange={(e) => change({ ...frame, fit: e.target.value as Frame['fit'], zoom: 1 })}
              >
                {frame.fit === 'auto' && <option value="auto">Layout default · {fit}</option>}
                <option value="contain">Contain · show whole image</option>
                <option value="cover">Cover · fill and crop</option>
              </select>
            </label>
          )}
          <div className="frameGrid">
            <div>
              Original {width > 0 && '· ' + width + ' × ' + height}
              <div className="sourceFrame">
                <img
                  src={src}
                  alt="Uncropped source"
                  onLoad={(e) =>
                    measure({
                      width: e.currentTarget.naturalWidth,
                      height: e.currentTarget.naturalHeight,
                    })
                  }
                  onClick={
                    change
                      ? (e) => {
                          const b = e.currentTarget.getBoundingClientRect()
                          change({
                            ...frame,
                            x: Math.round((100 * (e.clientX - b.left)) / b.width),
                            y: Math.round((100 * (e.clientY - b.top)) / b.height),
                          })
                        }
                      : undefined
                  }
                />
                {change && <i style={{ left: frame.x + '%', top: frame.y + '%' }} />}
              </div>
            </div>
            {views.map((v) => {
              const r = v.ratio || (width ? width / height : 1)
              return (
                <div key={v.name}>
                  {v.name}
                  <div className="resultFrame" style={{ aspectRatio: r, maxWidth: 240 * r }}>
                    <img
                      src={src}
                      alt={v.name + ' framing'}
                      style={{
                        ...frameStyle(frame, sample === 'hero', 'mobile' in v && v.mobile),
                        objectFit: fit,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
          <div role="status" className={cut ? 'cropWarning' : ''}>
            {cut
              ? 'Some edges are outside the frame. Check each preview or switch to Contain.'
              : mismatch
                ? 'Different proportions. The full image stays visible.'
                : 'The full image fits.'}
            {width > 0 &&
              (width / zoom < min || (fit === 'cover' && height / zoom < min / ratio)) &&
              ' This may look soft. Choose a larger photo or reduce zoom.'}
          </div>
          {change && (
            <>
              <p>
                Click the original to set the focal point or use the sliders. Choose Cover to zoom.
                Changes apply wherever this image is used.
              </p>
              <div className="cropSliders">
                {controls.map(({ key: k, label, value }) => (
                  <label key={k}>
                    {label} · {value}
                    {k === 'zoom' ? '×' : '%'}
                    <input
                      type="range"
                      min={k === 'zoom' ? 1 : 0}
                      max={k === 'zoom' ? 4 : 100}
                      step={k === 'zoom' ? 0.05 : 1}
                      disabled={k === 'zoom' && frame.fit !== 'cover'}
                      value={value}
                      onChange={(e) => change({ ...frame, [k]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
              <button className="action" type="button" onClick={() => change(full)}>
                Reset crop
              </button>
              {reset && (
                <button type="button" className="action" onClick={reset}>
                  Undo changes
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
