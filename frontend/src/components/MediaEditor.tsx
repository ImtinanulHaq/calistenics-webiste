import { useEffect, useRef, useState } from 'react'
import { full, ImageFrame } from './ImageFrame'
import type { Frame } from './frame'
import { placementFor, type Placement } from './placements'
import { api, upload, useSite } from '../services/api'
import type { Asset, Item } from '../types'

export function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('Could not read this file.'))
    reader.readAsDataURL(file)
  })
}

export function MediaEditor({
  label,
  existing,
  placement,
  onAttach,
  library,
  block,
  required = false,
  video = false,
  homepage = false,
}: {
  label: string
  existing?: Asset
  placement?: Placement
  onAttach?: (id: string) => void | Promise<void>
  library?: (file?: File) => void
  block: (v: boolean) => void
  required?: boolean
  video?: boolean
  homepage?: boolean
}) {
  const [url, setUrl] = useState(''),
    [file, setFile] = useState<File>(),
    [oversize, resize] = useState(false)
  const limits = useSite()?.imageLimits || { mb: 6, mp: 8 }
  const saved: Frame = existing?.file
    ? { x: existing.x, y: existing.y, fit: existing.fit || 'auto', zoom: existing.zoom || 1 }
    : full
  const [frame, adjust] = useState(saved)
  const target = placement || placementFor(existing?.placements?.[0] || '')
  const [busy, setBusy] = useState(false),
    [message, say] = useState(''),
    [alt, describe] = useState(''),
    [rights, confirm] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const isVideo = file?.type.startsWith('video')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!file) {
      setUrl('')
      return
    }
    const src = URL.createObjectURL(file)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  useEffect(() => {
    if (!url || !file || isVideo) return
    let active = true
    const img = new Image()
    img.onload = () => {
      if (!active) return
      if (file.size > limits.mb * 1e6 || img.naturalWidth * img.naturalHeight > limits.mp * 1e6) {
        resize(true)
        return
      }
      library?.(file)
      if (library) block(false)
      setReady(true)
    }
    img.onerror = () => active && say('Choose a readable JPEG, PNG or WebP.')
    img.src = url
    return () => {
      active = false
    }
  }, [url, file, isVideo, limits.mb, limits.mp, library, block])
  async function reduce() {
    setBusy(true)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const ratio = Math.min(1, 2000 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * ratio))
      canvas.height = Math.max(1, Math.round(img.height * ratio))
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.92))
      if (!blob || blob.type !== 'image/webp' || blob.size > limits.mb * 1e6) throw Error()
      setReady(false)
      library?.(undefined)
      if (library) block(true)
      resize(false)
      setUrl('')
      setFile(new File([blob], 'resized.webp', { type: blob.type }))
      say('Full-frame copy selected. Keep the original on your device.')
    } catch {
      say('Could not resize. Choose a smaller JPEG, PNG or WebP.')
    } finally {
      setBusy(false)
    }
  }
  function clear() {
    if (picker.current) picker.current.value = ''
    library?.(undefined)
    if (library) block(false)
    setUrl('')
    setFile(undefined)
    setReady(false)
    resize(false)
    adjust(saved)
    say('')
  }
  async function attach() {
    if (!file || !onAttach || busy) return
    setBusy(true)
    block(true)
    try {
      const form = new FormData()
      form.set('upload', file)
      if (!isVideo) for (const [key, value] of Object.entries(frame)) form.set(key, String(value))
      form.set('alt', alt)
      form.set('description', alt)
      form.set('permission', 'yes')
      if (homepage) form.set('homepage_loop', 'yes')
      const record = await upload('admin/media', form, (n) =>
        say(n >= 100 ? 'Processing…' : n + '% uploaded'),
      )
      let state = record.status
      for (let n = 0; n < 120 && state === 'processing'; n++) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        const rows = await api<(Asset & { status: string })[]>('admin/media')
        state = rows.find((a) => a.id === record.id)?.status || 'failed'
      }
      if (state !== 'ready')
        throw Error(
          homepage
            ? 'Use MP4 or WebM up to 20 seconds and 25 MB. Check the media library.'
            : 'Check the media library. Use a valid image or a clip up to 3 minutes and 25 MB.',
        )
      await onAttach(record.id)
      clear()
      say('Attached. Save the record to publish this change.')
    } catch (error) {
      say((error as Error).message)
    } finally {
      block(false)
      setBusy(false)
    }
  }
  return (
    <fieldset className="mediaEdit" disabled={busy}>
      {!video && !isVideo && (
        <>
          <ImageFrame
            placement={target}
            library={!!library}
            frame={frame}
            change={adjust}
            reset={existing?.file && !file ? () => adjust(saved) : undefined}
            src={
              file
                ? url
                : existing?.file?.split('?')[0].endsWith('.mp4')
                  ? undefined
                  : existing?.file
            }
          />
          <p>
            JPEG, PNG or WebP · up to {limits.mb} MB and {limits.mp} megapixels. Larger photos can
            be resized before upload.
          </p>
          {ready && file && file.type !== 'image/webp' && (
            <details>
              <summary>Storage only accepts WebP?</summary>
              <p>
                Keep your original locally. This option uploads an uncropped WebP copy up to 2000
                pixels on its longest edge instead of the original file.
              </p>
              <button type="button" className="action" onClick={reduce}>
                Use WebP copy
              </button>
            </details>
          )}
          {oversize && (
            <div className="cropWarning">
              This photo exceeds the upload limit. Keep your original locally. Only a resized,
              uncropped WebP copy will be stored if you continue.
              <button type="button" className="action" onClick={reduce}>
                Use smaller copy
              </button>
            </div>
          )}
        </>
      )}
      {library &&
        Object.entries(frame).map(([k, v]) => <input type="hidden" key={k} name={k} value={v} />)}
      <label>
        {label}
        <input
          ref={picker}
          type="file"
          required={required}
          accept={
            video
              ? 'video/mp4,video/webm'
              : library
                ? 'image/jpeg,image/png,image/webp,video/mp4,video/webm'
                : 'image/jpeg,image/png,image/webp'
          }
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) {
              clear()
              return
            }
            library?.(undefined)
            if (library) block(false)
            setUrl('')
            setFile(undefined)
            say('')
            resize(false)
            setReady(false)
            adjust(saved)
            if (
              !f.type.startsWith('video') &&
              !['image/jpeg', 'image/png', 'image/webp'].includes(f.type)
            ) {
              say('Choose JPEG, PNG or WebP.')
              e.target.value = ''
              return
            }
            if (homepage && !['video/mp4', 'video/webm'].includes(f.type)) {
              say('Choose MP4 or WebM.')
              e.target.value = ''
              setFile(undefined)
              return
            }
            if (
              f.size > (f.type.startsWith('video') ? 25000000 : Math.max(12000000, limits.mb * 1e6))
            ) {
              say(
                'Choose a smaller file. Photos up to ' +
                  Math.max(12, limits.mb) +
                  ' MB before resizing, video up to 25 MB.',
              )
              e.target.value = ''
              setFile(undefined)
              return
            }
            if (!f.type.startsWith('video')) adjust(full)
            if (library) block(!!f)
            setFile(f)
            if (f.type.startsWith('video')) library?.(f)
          }}
        />
      </label>
      {file && url && (
        <>
          {isVideo ? (
            <video
              controls
              src={url}
              onError={() => {
                setReady(false)
                say('Unable to preview this file. Choose a playable MP4 or WebM.')
                block(false)
              }}
              onLoadedMetadata={(e) => {
                if (e.currentTarget.duration > (homepage ? 20 : 180)) {
                  say(
                    homepage
                      ? 'Trim your video to 20 seconds or less.'
                      : 'Trim your video to 3 minutes or less.',
                  )
                  library?.(undefined)
                } else {
                  setReady(true)
                  if (library) block(false)
                }
              }}
            />
          ) : null}
          <button type="button" className="action" onClick={clear}>
            Cancel selection
          </button>
          {onAttach && (
            <>
              <label>
                Media description
                <input value={alt} maxLength={200} onChange={(e) => describe(e.target.value)} />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={rights}
                  onChange={(e) => confirm(e.target.checked)}
                />{' '}
                I have publication rights and guardian consent for minors.
              </label>
              <button
                className="btn"
                type="button"
                disabled={!ready || !rights || !alt.trim()}
                onClick={attach}
              >
                Upload and attach
              </button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </fieldset>
  )
}

export function VideoSource({
  row,
  assets,
  refresh,
  selectCover,
  block,
}: {
  selectCover: (id: string) => void
  row: Partial<Item>
  assets: Asset[]
  refresh: () => Promise<void>
  block: (v: boolean) => void
}) {
  const [clip, select] = useState(row.video || ''),
    [direct, choose] = useState(!!row.video)
  const [link, set] = useState(
    row.link || (row.shortcode ? 'https://www.instagram.com/reel/' + row.shortcode + '/' : ''),
  )
  const [message, say] = useState(''),
    [thumbnail, show] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!link || direct) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        say('Looking up public information…')
        const result = await api<{
          title: string
          author: string
          thumbnail: string
          image?: string
        }>('video-metadata', { url: link })
        if (!active) return
        const title = field.current?.form?.elements.namedItem('title') as HTMLInputElement
        const body = field.current?.form?.elements.namedItem('body') as HTMLTextAreaElement
        if (!title.value) title.value = result.title
        if (!body.value && result.author) body.value = result.author
        if (result.image) {
          await refresh()
          if (active) selectCover(result.image)
        }
        show(result.thumbnail)
        say(
          result.thumbnail
            ? 'You can change the title and cover below.'
            : 'Instagram may omit the cover and caption. Add them manually if needed.',
        )
      } catch (error) {
        if (active) say((error as Error).message)
      }
    }, 650)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [link, direct])
  return (
    <>
      <label>
        Video source
        <select
          value={direct ? 'upload' : 'external'}
          onChange={(e) => choose(e.target.value === 'upload')}
        >
          <option value="external">Instagram or YouTube</option>
          <option value="upload">Uploaded video</option>
        </select>
      </label>
      {direct ? (
        <>
          <MediaEditor
            video
            label="MP4 or WebM · up to 3 minutes, 25 MB"
            block={block}
            onAttach={async (id) => {
              await refresh()
              select(id)
            }}
          />
          <label>
            Video file
            <select required value={clip} onChange={(e) => select(e.target.value)}>
              <option value="">Choose a video</option>
              {assets
                .filter((a) => a.file?.split('?')[0].endsWith('.mp4'))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.alt}
                  </option>
                ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <label>
            Instagram Reel or YouTube URL
            <input
              required
              ref={field}
              type="url"
              value={link}
              onChange={(e) => {
                set(e.target.value)
                show('')
                say('')
              }}
            />
          </label>
          <p role="status">{message}</p>
          {thumbnail && <img src={thumbnail} alt="YouTube preview" />}
        </>
      )}
      <input type="hidden" name="link" value={direct ? '' : link} />
      <input type="hidden" name="video" value={direct ? clip : ''} />
    </>
  )
}
