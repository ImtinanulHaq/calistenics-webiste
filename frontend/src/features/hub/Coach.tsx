import { useState, useRef, useEffect } from 'react'
import { Bot, Send, Plus, Trash2, X } from 'lucide-react'
import { draft, useHub, type Row } from './model'

export function Coach({
  enabled,
  consent,
  today,
  send,
  remove,
  busy,
  error,
}: {
  enabled: boolean
  consent?: boolean
  today: string
  send: (r: Row) => Promise<boolean>
  remove: (thread: string) => Promise<boolean>
  busy: boolean
  error: string
}) {
  const [open, setOpen] = useState(false),
    [q, set] = useState(''),
    [selected, pick] = useState(''),
    [pending, typing] = useState('')
  const log = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null),
    close = useRef<HTMLButtonElement>(null)
  const threads = useHub<string[][]>('threads', open)
  const thread = selected || threads.data?.[0]?.[0] || 'default'
  const { data, error: failure } = useHub<Row[]>('chat?thread=' + thread, open && !!threads.data)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [data, open, pending])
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
        <div id="conversation" className="chatPanel" role="dialog" aria-label="AI Coach">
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
              <X />
            </button>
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
            {failure?.message || threads.error?.message}
            {data?.map((x) => (
              <div key={x.id}>
                <p className="question">{x.data.question}</p>
                <p>{x.data.answer}</p>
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
              {!data?.length &&
                !pending &&
                [
                  'What should I train tomorrow?',
                  'Compare my progress with last month',
                  'How well am I recovering?',
                ].map((x) => (
                  <button key={x} onClick={() => set(x)}>
                    {x}
                  </button>
                ))}
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (busy || !q.trim()) return
                  typing(q)
                  pick(thread)
                  if (await send(draft('chat', today, { question: q, thread }))) set('')
                  typing('')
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
                <button aria-label="Send" disabled={busy || !q.trim() || !threads.data}>
                  <Send />
                </button>
              </form>
              <small>AI can make mistakes. Avoid identifying medical details.</small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      <button
        className="launcher"
        aria-label={open ? 'Close coach' : 'AI Coach'}
        aria-expanded={open}
        ref={button}
        onClick={() => setOpen(!open)}
      >
        {open ? <X /> : <Bot size={26} />}
      </button>
    </aside>
  )
}
