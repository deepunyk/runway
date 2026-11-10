import { CompanyIdentity } from './Leaderboard.tsx'
import { useState } from 'react'
import { avgMorale, mrr, runwayMonths, totalCustomers } from '../game/core.ts'
import { money, monthLabel, num, runwayLabel } from '../game/format.ts'
import { ENG_OPTIONS, advisorTips, setEngFocus, setMarketing } from '../game/sim.ts'
import type { GameState, MetricKey, Snapshot } from '../game/types.ts'
import { Bar, Delta, Spark, Paged, Info } from './bits.tsx'

type Update = (fn: (s: GameState) => void) => void

interface MetricDef {
  key: MetricKey
  label: string
  value: (s: GameState) => number
  hist: keyof Snapshot
  format: (n: number) => string
  reasonFormat: (n: number) => string
  goodUp: boolean
  blurb: string
}

export const METRICS: MetricDef[] = [
  { key: 'mrr', label: 'MRR', value: mrr, hist: 'mrr', format: (n) => money(n), reasonFormat: (n) => money(n, { sign: true }), goodUp: true, blurb: 'Monthly recurring revenue.' },
  { key: 'customers', label: 'Customers', value: totalCustomers, hist: 'customers', format: (n) => num(n), reasonFormat: (n) => num(n, 1, { sign: true }), goodUp: true, blurb: 'Paying customers across all segments.' },
  { key: 'cash', label: 'Cash', value: (s) => s.cash, hist: 'cash', format: (n) => money(n), reasonFormat: (n) => money(n, { sign: true }), goodUp: true, blurb: 'Money in the bank.' },
  { key: 'product', label: 'Product', value: (s) => s.product, hist: 'product', format: (n) => `${Math.round(n)}%`, reasonFormat: (n) => num(n, 1, { sign: true }), goodUp: true, blurb: 'How complete the product is. Drives conversion.' },
  { key: 'debt', label: 'Tech debt', value: (s) => s.debt, hist: 'debt', format: (n) => num(n), reasonFormat: (n) => num(n, 1, { sign: true }), goodUp: false, blurb: 'Slows engineering, causes outages and churn.' },
  { key: 'morale', label: 'Team morale', value: avgMorale, hist: 'morale', format: (n) => num(n), reasonFormat: (n) => num(n, 1, { sign: true }), goodUp: true, blurb: 'Low morale cuts output; below 35 people quit.' },
  { key: 'interest', label: 'Investor interest', value: (s) => s.interest, hist: 'interest', format: (n) => num(n), reasonFormat: (n) => num(n, 1, { sign: true }), goodUp: true, blurb: 'How keen investors are. Moves toward a target each month.' },
]

/** Metric tiles; click one to see why it changed last month. */
export function MetricsGrid({ s, only, initial }: { s: GameState; only?: MetricKey[]; initial?: MetricKey }) {
  const [open, setOpen] = useState<MetricKey | null>(initial ?? null)
  const prev = s.history[s.history.length - 2]
  const list = only ? METRICS.filter((m) => only.includes(m.key)) : METRICS
  const openDef = METRICS.find((m) => m.key === open)
  const reasons = s.report?.reasons[open ?? 'cash'] ?? []
  return (
    <div className="stack">
      <CompanyIdentity s={s} />
      <div className="metrics">
        {list.map((m) => {
          const v = m.value(s)
          const d = prev ? v - (prev[m.hist] as number) : 0
          return (
            <button key={m.key} className={`metric ${open === m.key ? 'open' : ''}`} onClick={() => setOpen(open === m.key ? null : m.key)} title="Show why it changed">
              <span className="label">
                {m.label}
                <span className="muted">why?</span>
              </span>
              <span className="value">{m.format(v)}</span>
              <Delta value={d} format={m.format} goodUp={m.goodUp} />
              <Spark values={s.history.map((h) => h[m.hist] as number)} color={m.goodUp ? 'var(--accent)' : 'var(--warn)'} />
            </button>
          )
        })}
      </div>
      {openDef && (
        <div className="card">
          <h3>Why {openDef.label.toLowerCase()} changed last month</h3>
          <div className="muted small">{openDef.blurb}</div>
          <div className="why">
            {reasons.length === 0 && <div className="muted small">Nothing yet. End your first month to see a breakdown.</div>}
            <Paged>{reasons.map((r, i) => (
              <div className="why-row" key={i}>
                <span>{r.label}</span>
                <span className={`num ${r.value >= 0 === openDef.goodUp ? 'delta up' : 'delta down'}`}>{openDef.reasonFormat(r.value)}</span>
              </div>
            ))}</Paged>
          </div>
        </div>
      )}
    </div>
  )
}

export function AdvisorCard({ s }: { s: GameState }) {
  return (
    <div className="card">
      <h3>Advisor</h3>
      <ul className="tips">
        <Paged size={3}>{advisorTips(s).map((t, i) => (
          <li key={i} className={`tip ${t.tone}`}>{t.text}</li>
        ))}</Paged>
      </ul>
    </div>
  )
}

export function LastMonthCard({ s }: { s: GameState }) {
  return (
    <div className="card">
      <h3>Last month</h3>
      {s.report?.highlights.length ? (
        <ul className="tips">
          <Paged size={3}>{s.report.highlights.map((h, i) => (
            <li key={i} className="small">• {h}</li>
          ))}</Paged>
        </ul>
      ) : (
        <div className="muted small">Nothing yet. Use the calendar to end the month.</div>
      )}
    </div>
  )
}

export function EngControls({ s, update }: { s: GameState; update: Update }) {
  const hint = ENG_OPTIONS.find((o) => o.id === s.engFocus)!.hint
  return (
    <div>
      <div className="plan-label">Engineering priority this month</div>
      <div className="options">
        {ENG_OPTIONS.map((o) => (
          <button key={o.id} className={`option ${s.engFocus === o.id ? 'active' : ''}`} onClick={() => update((x) => setEngFocus(x, o.id))}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="hint">{hint}</div>
    </div>
  )
}

export function MarketingControl({ s, update }: { s: GameState; update: Update }) {
  return (
    <div>
      <div className="plan-label">
        <span>Marketing spend</span>
        <span className="num">{money(s.marketing)}/mo</span>
      </div>
      <input
        type="range" min={0} max={60_000} step={1_000} value={s.marketing}
        onChange={(e) => {
          const v = Number(e.target.value)
          update((x) => setMarketing(x, v))
        }}
        aria-label="Marketing spend per month"
      />
      <div className="hint">Buys leads in your target market. Cheaper per lead for small businesses, pricier for enterprise.</div>
    </div>
  )
}

export function FundingCard({ s }: { s: GameState }) {
  if (s.stage !== 'garage' && s.seedRound) {
    const r = s.seedRound
    const tone = s.boardConfidence >= 60 ? 'good' : s.boardConfidence >= 35 ? 'warn' : 'bad'
    return (
      <div className="card">
        <h3>Board <span className="chip accent">{r.investor}</span></h3>
        <div className="stack">
          <div>
            <div className="kv"><span className="k">Board confidence</span><span className="v">{s.boardConfidence}</span></div>
            <Bar value={s.boardConfidence} tone={tone} />
          </div>
          <div>
            <div className="kv"><span className="k">Target {money(r.targetMrr)} MRR by {monthLabel(r.deadline)}</span><span className="v">{money(mrr(s))}</span></div>
            <Bar value={mrr(s)} max={r.targetMrr} />
          </div>
          <Info>At confidence 10 the board replaces you. Fundraise to reassure investors.</Info>
        </div>
      </div>
    )
  }
  return (
    <div className="card">
      <h3>Seed round</h3>
      <div className="stack">
        <div>
          <div className="kv"><span className="k">Investor interest</span><span className="v">{Math.round(s.interest)}</span></div>
          <Bar value={s.interest} tone={s.interest < 25 ? 'bad' : s.interest < 50 ? 'warn' : 'good'} />
        </div>
        <div>
          <div className="kv"><span className="k">Pipeline to a term sheet</span><span className="v">{Math.round(s.raiseProgress)}%</span></div>
          <Bar value={s.raiseProgress} />
        </div>
        <span className="chip">◷ {runwayLabel(runwayMonths(s))}</span><Info>Pitching builds your funding pipeline; stopping loses progress. Interest below 25 barely moves it.</Info>
      </div>
    </div>
  )
}
