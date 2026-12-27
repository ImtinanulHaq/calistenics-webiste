import { useEffect, useRef, useState } from 'react'
import { api, upload } from '../services/api'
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
  onAttach,
  library,
  block,
  required = false,
  video = false,
  homepage = false,
}: {
  label: string
  onAttach?: (id: string) => void | Promise<void>
  library?: (file?: File) => void
  block: (v: boolean) => void
  required?: boolean
  video?: boolean
  homepage?: boolean
}) {
  const [url, setUrl] = useState(''),
    [file, setFile] = useState<File>(),
    [ratio, aspect] = useState(0),
    [x, horizontal] = useState(50),
    [y, vertical] = useState(50),
    [zoom, scale] = useState(1)
  const [busy, setBusy] = useState(false),
    [message, say] = useState(''),
    [alt, describe] = useState(''),
    [rights, confirm] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null),
    picker = useRef<HTMLInputElement>(null)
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
    if (!url || isVideo !== false) return
    setReady(false)
    if (library) block(true)
    let mounted = true
    const img = new Image()
    img.onload = () => {
      const el = canvas.current
      if (!mounted || !el) return
      const target = ratio || img.width / img.height
      const width = Math.min(img.width, img.height * target) / zoom,
        height = width / target
      const factor = Math.min(1, 2000 / Math.max(width, height))
      el.width = Math.round(width * factor)
      el.height = Math.round(height * factor)
      el.getContext('2d')!.drawImage(
        img,
        ((img.width - width) * x) / 100,
        ((img.height - height) * y) / 100,
        width,
        height,
        0,
        0,
        el.width,
        el.height,
      )
      el.toBlob(
        (blob) => {
          if (!mounted) return
          if (!blob) {
            say('Could not crop this image.')
            return
          }
          const result = new File([blob], 'photo.webp', { type: 'image/webp' })
          library?.(result)
          if (library) block(false)
          setReady(true)
        },
        'image/webp',
        0.9,
      )
    }
    img.onerror = () => mounted && say('Choose a readable JPEG, PNG or WebP.')
    img.src = url
    return () => {
      mounted = false
    }
  }, [url, isVideo, ratio, zoom, x, y, library, block])
  async function attach() {
    if (!file || !onAttach || busy) return
    setBusy(true)
    block(true)
    try {
      const form = new FormData()
      const body = isVideo
        ? file
        : await new Promise<Blob>((resolve, reject) =>
            canvas.current?.toBlob(
              (b) => (b ? resolve(b) : reject(Error('Cannot crop this file.'))),
              'image/webp',
              0.9,
            ),
          )
      form.set('upload', body, isVideo ? file.name : 'photo.webp')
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
      setFile(undefined)
      if (picker.current) picker.current.value = ''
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
            library?.(undefined)
            if (library) block(false)
            say('')
            setReady(false)
            scale(1)
            horizontal(50)
            vertical(50)
            aspect(0)
            if (homepage && f && !['video/mp4', 'video/webm'].includes(f.type)) {
              say('Choose MP4 or WebM.')
              e.target.value = ''
              setFile(undefined)
              return
            }
            if (f && f.size > (f.type.startsWith('video') ? 25000000 : 12000000)) {
              say('Choose a smaller file. Photos up to 12 MB before cropping, video up to 25 MB.')
              e.target.value = ''
              setFile(undefined)
              return
            }
            if (library) block(!!f)
            setFile(f)
            if (f?.type.startsWith('video')) library?.(f)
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
          ) : (
            <>
              <canvas ref={canvas} aria-label="Crop preview" />
              <label>
                Crop
                <select value={ratio} onChange={(e) => aspect(Number(e.target.value))}>
                  <option value={0}>Original</option>
                  <option value={1}>Square · 1:1</option>
                  <option value={4 / 5}>Portrait · 4:5</option>
                  <option value={4 / 3}>Landscape · 4:3</option>
                  <option value={16 / 9}>Video · 16:9</option>
                </select>
              </label>
              <div className="cropSliders">
                <label>
                  Zoom
                  <input
                    type="range"
                    min="1"
                    max="4"
                    step=".05"
                    value={zoom}
                    onChange={(e) => scale(Number(e.target.value))}
                  />
                </label>
                <label>
                  Horizontal
                  <input
                    type="range"
                    value={x}
                    onChange={(e) => horizontal(Number(e.target.value))}
                  />
                </label>
                <label>
                  Vertical
                  <input
                    type="range"
                    value={y}
                    onChange={(e) => vertical(Number(e.target.value))}
                  />
                </label>
              </div>
            </>
          )}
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
