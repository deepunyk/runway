import { ecosystemRival } from '../game/ecosystem.ts'
import { money } from '../game/format.ts'
import type { GameState } from '../game/types.ts'
import { monthLabel } from '../game/format.ts'
import { rivalCounterLabel, rivalMoveLabel } from '../game/rival.ts'
import './RivalCard.css'

const markets = { smb: 'Small businesses', mid: 'Mid-sized businesses', ent: 'Enterprise' }
const countdown = (months: number) => months <= 0 ? 'this month' : `in ${months} month${months === 1 ? '' : 's'}`

/** Read-only rival summary. Responses are handled by the existing inbox. */
export function RivalCard({ s }: { s: GameState }) {
  const company = ecosystemRival(s)
  const p = s.rivalPlan
  return <section className="runway-rival-card" aria-label="Rival company">
    <div className="runway-rival-heading"><strong>{s.competitor.name}</strong><span>Your rival</span></div>
    {company && <p>{company.domain} · {company.description}<br />{money(company.arr)} ARR · {money(company.valuation)} estimated valuation</p>}
    <dl className="runway-rival-facts">
      <div><dt>Strength</dt><dd>{Math.round(s.competitor.strength)} / 100</dd></div>
      <div><dt>Focus</dt><dd>{markets[s.competitor.focus]}</dd></div>
      <div><dt>Funding</dt><dd>{s.competitor.funded ? 'Funded' : 'Not funded yet'}</dd></div>
    </dl>
    {p ? <div className="runway-rival-plan">
      <p><strong>Next move:</strong> {rivalMoveLabel(p)} in {monthLabel(p.month)}</p>
      <p className="runway-rival-countdown">{countdown(p.month - s.month)}</p>
      <p><strong>Response:</strong> {rivalCounterLabel(p)}</p>
      {!p.counter && <small>Choose a response in your inbox. No answer means ignore.</small>}
    </div> : <p>The next move will be announced after End month.</p>}
  </section>
}

/** One-line HUD label, with the full line available on hover. */
export function RivalTicker({ s }: { s: GameState }) {
  const p = s.rivalPlan
  const line = `${s.competitor.name}: ${p ? `${rivalMoveLabel(p)} ${countdown(p.month - s.month)}` : 'watching for their next move'}`
  const headline = s.ecosystem?.news[0]?.text
  return <span className="runway-rival-ticker" title={[line, headline].filter(Boolean).join(" · ")}>{line}{headline && ` · ${headline}`}</span>
}
