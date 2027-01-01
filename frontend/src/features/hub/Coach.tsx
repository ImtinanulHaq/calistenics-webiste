import { useState, useRef, useEffect } from 'react'
import { Minus, Bot, Send, Plus, Trash2, X } from 'lucide-react'
import { draft, useHub, type Row } from './model'

export function Coach({
  open,
  setOpen,
  enabled,
  consent,
  today,
  send,
  remove,
  busy,
  error,
}: {
  open: boolean
  setOpen: (value: boolean) => void
  enabled: boolean
  consent?: boolean
  today: string
  send: (r: Row) => Promise<boolean>
  remove: (thread: string) => Promise<boolean>
  busy: boolean
  error: string
}) {
  const [q, set] = useState(''),
    [selected, pick] = useState(''),
    [pending, typing] = useState('')
  const [size, resize] = useState('Default')
  const [dimensions, measure] = useState<{ width: number; height: number }>()
  async function ask(question: string) {
    if (busy || !question.trim() || !threads.data || !data) return
    set(question)
    typing(question)
    pick(thread)
    if (await send(draft('chat', today, { question, thread }))) set('')
    typing('')
  }
  const log = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null),
    close = useRef<HTMLButtonElement>(null)
  const threads = useHub<string[][]>('threads', open)
  const thread = selected || threads.data?.[0]?.[0] || 'default'
  const {
    data,
    error: failure,
    refetch,
  } = useHub<Row[]>('chat?thread=' + thread, open && !!threads.data)
  useEffect(() => {
    if (log.current) log.current.scrollTop = data?.length || pending ? log.current.scrollHeight : 0
  }, [data, open, pending, size])
  useEffect(() => {
    if (open) close.current?.focus()
  }, [open])
  function minimize() {
    setOpen(false)
    button.current?.focus()
  }
  function change(id: string) {
    pick(id)
    set('')
  }
  return (
    <aside
      className="coach"
      onKeyDown={(e) => {
        if (e.key === 'Escape') minimize()
      }}
    >
      {open && (
        <div
          id="conversation"
          className="chatPanel"
          data-size={size}
          style={dimensions}
          role="dialog"
          aria-label="AI Coach"
        >
          <div
            className="resizeCoach"
            aria-hidden="true"
            onPointerDown={(e) => {
              const box = e.currentTarget.parentElement!.getBoundingClientRect()
              e.currentTarget.setPointerCapture(e.pointerId)
              e.currentTarget.onpointermove = (m) => {
                measure({
                  width: Math.max(320, box.right - m.clientX),
                  height: Math.max(390, box.bottom - m.clientY),
                })
              }
              e.currentTarget.onlostpointercapture = () => {
                e.currentTarget.onpointermove = null
              }
            }}
          >
            ◤
          </div>
          <div className="chatTools">
            <Bot />
            <strong>AI Coach</strong>
            <button
              disabled={busy}
              onClick={() => change(crypto.randomUUID())}
              aria-label="New conversation"
            >
              <Plus />
            </button>
            <button
              disabled={busy || !data?.length}
              onClick={async () => {
                if (confirm('Delete this conversation?') && (await remove(thread)))
                  change(crypto.randomUUID())
              }}
              aria-label="Delete conversation"
            >
              <Trash2 />
            </button>
            <button ref={close} onClick={minimize} aria-label="Minimize coach">
              <Minus />
            </button>
            <button aria-label="Close chat" onClick={minimize}>
              <X />
            </button>
          </div>
          <div className="sizes">
            {['Compact', 'Default', 'Large', 'Maximize'].map((x) => (
              <button
                key={x}
                aria-pressed={!dimensions && size === x}
                onClick={() => {
                  measure(undefined)
                  resize(x)
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <select
            disabled={busy}
            value={thread}
            aria-label="Conversation history"
            onChange={(e) => change(e.target.value)}
          >
            {!threads.data?.some(([id]) => id === thread) && (
              <option value={thread}>New conversation</option>
            )}
            {threads.data?.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
          <div className="transcript" role="log" ref={log}>
            {failure || threads.error ? (
              <div role="alert">
                {failure?.message || threads.error?.message}{' '}
                <button onClick={() => (threads.error ? threads.refetch() : refetch())}>
                  Retry history
                </button>
              </div>
            ) : (
              !data && <p role="status">Loading conversation…</p>
            )}
            {enabled && consent && data && !data.length && !pending && (
              <>
                <strong>What are we working on?</strong>
                <p>
                  Ask about technique, meals or your training log. Choose a question to send it now.
                </p>
                {[
                  'What should I train tomorrow?',
                  'Compare my progress with last month',
                  'How well am I recovering?',
                  'Plan a meal around my next workout',
                ].map((x) => (
                  <button disabled={busy} key={x} onClick={() => void ask(x)}>
                    {x}
                  </button>
                ))}
              </>
            )}
            {data?.map((x) => (
              <div key={x.id}>
                <small>You</small>
                <p className="question">{x.data.question}</p>
                <small>Coach</small>
                <Reply text={x.data.answer || ''} />
                {x.created && <small>{new Date(x.created).toLocaleString()}</small>}
              </div>
            ))}
            {pending && (
              <>
                <p className="question">{pending}</p>
                <p role="status">Coach is typing…</p>
              </>
            )}
          </div>
          {!enabled ? (
            <p>
              AI Coach is unavailable because Groq is not configured. Your journal and
              recommendations still work.
            </p>
          ) : !consent ? (
            <p>Enable AI sharing under Profile → Edit assessment & goals to start chatting.</p>
          ) : (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  await ask(q)
                }}
              >
                <textarea
                  aria-label="Ask AI Coach"
                  placeholder="Ask about your training…"
                  disabled={!!pending}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  required
                  maxLength={1200}
                  value={pending ? '' : q}
                  onChange={(e) => set(e.target.value)}
                />
                <button aria-label="Send" disabled={busy || !q.trim() || !threads.data || !data}>
                  <Send />
                </button>
              </form>
              <small>AI can make mistakes. Avoid identifying medical details.</small>
            </>
          )}
          {error && <p role="alert">{error} Check the conversation before sending again.</p>}
        </div>
      )}
      <button
        className="launcher"
        aria-label={open ? 'Close coach' : 'AI Coach'}
        aria-expanded={open}
        aria-controls={open ? 'conversation' : undefined}
        ref={button}
        onClick={() => setOpen(!open)}
      >
        {open ? <X /> : <Bot size={26} />}
      </button>
    </aside>
  )
}

// Render only text nodes and a small set of formatting elements. Never parse model HTML.
function emphasis(line: string) {
  return line
    .split(/(\*\*[^*]+\*\*)/g)
    .map((s, j) => (j % 2 ? <strong key={j}>{s.slice(2, -2)}</strong> : s))
}
export function Reply({ text }: { text: string }) {
  const lines = text
    .trim()
    .split('\n')
    .map((x) => x.trim())
  const blocks = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines.at(i)!
    if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines.at(i + 1) || '')) {
      const cells = (s: string) =>
        s
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((x) => emphasis(x.trim()))
      const headers = cells(line)
      i++
      const rows = []
      while (lines.at(i + 1)?.startsWith('|')) rows.push(cells(lines.at(++i)!))
      blocks.push(
        <div className="coachTable" key={i} tabIndex={0} role="region" aria-label="Coach table">
          <table>
            <thead>
              <tr>
                {headers.map((h, j) => (
                  <th scope="col" key={j}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, j) => (
                <tr key={j}>
                  {r.map((c, k) => (
                    <td key={k}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
    } else if (/^#{1,6} /.test(line)) {
      blocks.push(<strong key={i}>{emphasis(line.replace(/^#{1,6} /, ''))}</strong>)
    } else if (line !== '---') {
      blocks.push(<div key={i}>{emphasis(line.replace(/^[-*] /, '• '))}</div>)
    }
  }
  return <div className="reply">{blocks}</div>
}
