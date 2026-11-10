import { Pager, Info } from './bits.tsx'
import { useState } from 'react'
import { resolveChoice } from '../game/events.ts'
import { monthLabel } from '../game/format.ts'
import type { GameState, Message } from '../game/types.ts'

type Update = (fn: (s: GameState) => void) => void

export function Inbox({ s, update }: { s: GameState; update: Update }) {
  const [page, setPage] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const pending = s.inbox.filter((m) => m.choices && !m.resolved)
  const rest = s.inbox.filter((m) => !(m.choices && !m.resolved))
  const messages = [...pending, ...rest]
  const currentPage = Math.min(page, Math.max(0, Math.ceil(messages.length / 5) - 1))
  const unread = s.inbox.filter((m) => !m.read).length
  const effectiveOpen = openId ?? null

  const toggle = (m: Message) => {
    setOpenId(effectiveOpen === m.id ? '' : m.id)
    if (!m.read) update((x) => {
      const msg = x.inbox.find((y) => y.id === m.id)
      if (msg) msg.read = true
    })
  }

  return (
    <aside className="card inbox">
      <div className="inbox-head">
        <h3 style={{ margin: 0 }}>Inbox</h3>
        <span className="row" style={{ gap: 6 }}>
          {pending.length > 0 && <span className="chip warn">{pending.length} to decide</span>}
          {unread > 0 && <span className="chip">{unread} unread</span>}
          {unread > 0 && (
            <button className="btn ghost sm" onClick={() => update((x) => x.inbox.forEach((m) => (m.read = true)))}>Mark all read</button>
          )}
        </span>
      </div>
      {effectiveOpen && <button className="btn sm" onClick={() => setOpenId(null)}>← Messages</button>}
      <div className="inbox-list">
        {(effectiveOpen ? messages.filter(m => m.id === effectiveOpen) : messages.slice(currentPage * 5, currentPage * 5 + 5)).map((m) => {
          const isOpen = effectiveOpen === m.id
          const needs = !!m.choices && !m.resolved
          return (
            <div key={m.id} className={`msg ${m.read ? '' : 'unread'} ${needs ? 'needs' : ''}`}>
              <button className="msg-head" onClick={() => toggle(m)} aria-expanded={isOpen}>
                <span className="from">
                  <span>{m.from} · {m.role}</span>
                  <span>{monthLabel(m.month)}</span>
                </span>
                <span className="subject">
                  <span className={`dot ${m.tone}`} />
                  {m.subject}
                  {needs && <span className="chip warn">Decide</span>}
                </span>
              </button>
              {isOpen && (
                <div className="msg-body">
                  {m.body}
                  {needs && (
                    <div className="choices">
                      {m.choices!.map((c) => (
                        <div key={c.id} className="inbox-choice"><button className="choice" onClick={() => update((x) => resolveChoice(x, m.id, c.id))}>
                          <div className="t">{c.label}</div>

                        </button>{c.hint && <Info label={`${c.label} effects`}>{c.hint}</Info>}</div>
                      ))}
                    </div>
                  )}
                  {m.resolved && (
                    <div className="result">
                      <b>You chose:</b> {m.choices?.find((c) => c.id === m.resolved)?.label}
                      <div>{m.result}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {!effectiveOpen && <Pager page={currentPage} count={messages.length} onChange={setPage} />}
    </aside>
  )
}
