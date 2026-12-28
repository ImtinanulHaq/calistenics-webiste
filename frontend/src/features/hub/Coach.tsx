import { useState, useRef, useEffect } from 'react'
import { draft, useHub, type Row } from './model'
export function Coach({
  enabled,
  consent,
  today,
  send,
  clear,
  busy,
  error,
}: {
  enabled: boolean
  consent?: boolean
  today: string
  send: (r: Row) => Promise<boolean>
  clear: () => void
  busy: boolean
  error: string
}) {
  const [q, set] = useState('')
  const { data, error: failure } = useHub<Row[]>('chat')
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [data])
  return (
    <>
      <h3>AI Coach</h3>
      <div className="transcript" role="log" ref={log}>
        {failure?.message}
        {data?.map((x) => (
          <div key={x.id}>
            <b>{x.data.question}</b>
            <p>{x.data.answer}</p>
          </div>
        ))}
      </div>
      {data?.length ? (
        <button disabled={busy} onClick={clear}>
          Clear history
        </button>
      ) : null}
      {!enabled ? (
        <p>AI is unavailable. Recommendations and tracking still work.</p>
      ) : !consent ? (
        <p>Turn on AI sharing under Profile to ask a question.</p>
      ) : (
        <>
          <p>Answers may be inaccurate. For medical concerns, consult a professional.</p>
          {[
            'What should I train tomorrow?',
            'Review my progress this week',
            'How is my protein intake?',
          ].map((x) => (
            <button key={x} onClick={() => set(x)}>
              {x}
            </button>
          ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await send(draft('chat', today, { question: q }))) set('')
            }}
          >
            <textarea
              aria-label="Ask AI Coach"
              required
              maxLength={1200}
              value={q}
              onChange={(e) => set(e.target.value)}
            />
            <button disabled={busy}>{busy ? 'Thinking…' : 'Send'}</button>
          </form>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
