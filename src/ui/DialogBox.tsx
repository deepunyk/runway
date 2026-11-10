import { Modal, Info } from './bits.tsx'
import { useEffect, useMemo, useState } from 'react'
import type { Message } from '../game/types.ts'
import { useIsPhone } from './useIsPhone.ts'

/** Game Boy–style text box for decisions: speaker tag, typed-out text, choices you can pick with arrows + Enter. */
export function DialogBox({ msg, onChoose, onClose }: { msg: Message; onChoose: (choiceId: string) => void; onClose: () => void }) {
  const [shown, setShown] = useState(0)
  const [sel, setSel] = useState(0)
  const phone = useIsPhone()
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const text = msg.resolved ? (msg.result ?? '') : msg.body
  const done = reduced || shown >= text.length
  const choices = useMemo(() => (msg.resolved ? [] : msg.choices ?? []), [msg])

  useEffect(() => {
    setShown(0)
    setSel(0)
  }, [msg.id, msg.resolved])

  useEffect(() => {
    if (done) return
    const t = setTimeout(() => setShown((n) => Math.min(text.length, n + 3)), 16)
    return () => clearTimeout(t)
  }, [shown, done, text.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('button, summary, input, [role=tab]')) return
      if (e.key === 'Escape') return onClose()
      if (!done && (e.key === 'Enter' || e.key === ' ' || e.key === 'e')) {
        e.preventDefault()
        return setShown(text.length)
      }
      if (choices.length) {
        if (e.key === 'ArrowDown' || e.key === 's') setSel((x) => (x + 1) % choices.length)
        if (e.key === 'ArrowUp' || e.key === 'w') setSel((x) => (x - 1 + choices.length) % choices.length)
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'e') {
          e.preventDefault()
          onChoose(choices[sel].id)
        }
      } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'e') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done, choices, sel, text.length, onChoose, onClose])

  return (
    <Modal blocking onClose={onClose}>
    <div
      className={`decision-content ${phone ? 'phone' : ''}`}
      onClick={(e) => {
        if (!done) setShown(text.length)
        // On phones a tap on the dimmed backdrop closes the decision (it stays in the inbox).
        else if (phone && e.target === e.currentTarget) onClose()
      }}
    >
      <div className="dialog">
        <div className="dialog-name">{msg.from} <span>· {msg.role}</span></div>

        <div className="dialog-subject">{msg.resolved ? 'Result' : msg.subject}</div>
        <div className="dialog-text">{reduced ? text : text.slice(0, shown)}{!done && <span className="caret">▌</span>}</div>
        {!done && phone && <div className="dialog-skip tiny">Tap to skip</div>}
        {done && choices.length > 0 && (
          <div className="dialog-choices" role="group" aria-label="Decision choices">
            {choices.map((c, i) => (
              <div key={c.id} className="decision-choice"><button className={`dialog-choice ${!phone && i === sel ? 'sel' : ''}`} onMouseEnter={() => !phone && setSel(i)} onClick={(e) => { e.stopPropagation(); onChoose(c.id) }}>
                {!phone && <span className="arrow">{i === sel ? '▶' : ''}</span>}
                <span>
                  <span className="t">{c.label}</span>

                </span>
              </button>{c.hint && <Info label={`${c.label} effects`}>{c.hint}</Info>}</div>
            ))}
          </div>
        )}
        {done && choices.length === 0 && (
          phone
            ? <button className="btn primary dialog-ok" onClick={(e) => { e.stopPropagation(); onClose() }}>OK</button>
            : <button className="dialog-next" onClick={(e) => { e.stopPropagation(); onClose() }}>▼</button>
        )}
      </div>
    </div>
    </Modal>
  )
}
