import { useEffect, useRef, useState } from 'react'
import { mrr, runwayMonths, totalCustomers } from '../game/core.ts'
import { money, runwayLabel } from '../game/format.ts'
import { STAGES } from '../game/data.ts'
import type { GameState } from '../game/types.ts'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Copy primitives: the simulation can mutate a state between renders. */
function snapshot(s: GameState) {
  return { company: `${s.startedAt}:${s.companyName}`, month: s.month, customers: totalCustomers(s),
    team: s.team.length, stage: s.stage,
    rounds: s.raised?.length ?? 0, round: s.seedRound?.startMonth, runway: runwayMonths(s),
    rival: s.rivalPlan?.announced ?? -1, churn: s.report?.reasons.customers.some(r => r.label.startsWith('Churned') && r.value < 0) ?? false }
}

export function Moments({ s }: { s: GameState }) {
  const previous = useRef(snapshot(s))
  const [moment, setMoment] = useState<{ id: number; title: string; kind: string } | null>(null)
  const [month, setMonth] = useState<number | null>(null)
  const [danger, setDanger] = useState(false)
  useEffect(() => {
    const next = snapshot(s), prev = previous.current
    previous.current = next
    if (next.company !== prev.company || next.month < prev.month) return
    if (next.month > prev.month) setMonth(next.month)
    if (next.rounds > prev.rounds || (next.round !== undefined && next.round !== prev.round)) {
      const round = s.raised?.[s.raised.length - 1]
      const stage = round?.stage ?? s.seedRound?.stage ?? s.stage
      setMoment({ id: Date.now(), title: `${STAGES[stage as keyof typeof STAGES]?.name ?? stage} round closed: ${money(round?.amount ?? s.seedRound?.raised ?? 0)}`, kind: 'funding' })
    } else if (prev.team === 0 && next.team > 0) {
      setMoment({ id: Date.now(), title: next.stage === 'garage' && prev.stage === 'bedroom' ? `${s.team[0].name} joined. Welcome to your garage!` : `${s.team[0].name} joined. You have a team!`, kind: 'deal' })
    } else if (next.customers > prev.customers && (prev.customers === 0 || [10, 100, 1000].some(n => prev.customers < n && next.customers >= n))) {
      setMoment({ id: Date.now(), title: prev.customers === 0 ? 'First customer. This is real now!' : `${next.customers.toLocaleString()} customers. Look how far you’ve come!`, kind: 'deal' })
    }
    if (next.customers < prev.customers || (next.churn && next.month > prev.month) || next.rival > prev.rival || (next.runway < 3 && (prev.runway >= 3 || next.month > prev.month))) setDanger(true)
  }, [s])
  useEffect(() => { if (!moment) return; const t = setTimeout(() => setMoment(null), 3000); return () => clearTimeout(t) }, [moment])
  useEffect(() => { if (month === null) return; const t = setTimeout(() => setMonth(null), 600); return () => clearTimeout(t) }, [month])
  useEffect(() => { if (!danger) return; const t = setTimeout(() => setDanger(false), 950); return () => clearTimeout(t) }, [danger])
  useEffect(() => {
    const skip = () => setMonth(null)
    window.addEventListener('pointerdown', skip); window.addEventListener('keydown', skip)
    return () => { window.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', skip) }
  }, [])
  return <div className="moments" aria-live="polite" aria-atomic="true">
    {danger && <div className="danger-vignette" aria-hidden="true" />}
    {month !== null && <div key={month} className="month-flip"><span>THE NEXT CHAPTER</span><strong>Month {month}</strong></div>}
    {moment && <div key={moment.id} className={`moment-banner ${moment.kind}`}>{moment.kind === 'funding' ? '✦' : '★'} {moment.title}</div>}
  </div>
}

export function HudValue({ s, label, fallback, tone }: { s: GameState; label: string; fallback: string; tone: string }) {
  const target = label === 'Cash' ? s.cash : label === 'MRR' ? mrr(s) : label === 'Customers' ? totalCustomers(s) : label === 'Runway' && Number.isFinite(runwayMonths(s)) ? runwayMonths(s) : null
  const [value, setValue] = useState(target)
  const [flash, setFlash] = useState('')
  const current = useRef(target)
  useEffect(() => {
    if (target === null) { current.current = null; setValue(null); return }
    if (target === current.current) return
    const from = current.current ?? target
    setFlash(target > from ? 'value-up' : 'value-down')
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = reduced() ? 1 : Math.min(1, (now - start) / 650)
      current.current = from + (target - from) * (1 - (1 - t) ** 3)
      setValue(current.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const timer = setTimeout(() => setFlash(''), 800)
    return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
  }, [target])
  const urgent = label === 'Runway' && runwayMonths(s) < 3
  return <span className={`v ${tone} ${flash}${urgent ? ' runway-critical' : ''}`}>
    {target === null || value === null ? fallback : label === 'Customers' ? Math.round(value).toLocaleString() : label === 'Runway' ? runwayLabel(value) : money(value)}
  </span>
}
