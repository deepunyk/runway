import { useState } from 'react'
import { Pager, Info } from './bits.tsx'
import { MILESTONES, activePolicies, headcount, nextMilestone } from '../game/policies.ts'
import type { GameState } from '../game/types.ts'

/** Active company policies and what they do; for the Team panel. */
export function PoliciesCard({ s }: { s: GameState }) {
  const [page, setPage] = useState(0)
  const active = activePolicies(s)
  const next = nextMilestone(s)
  return (
    <div className="card">
      <h3>Company policies</h3>
      {active.length === 0 && (
        <div className="muted small">
          No policies yet. You choose one when the team first reaches {MILESTONES.join(', ')} people.
        </div>
      )}
      <div className="stack">
        {active.slice(page * 3, page * 3 + 3).map((p) => (
          <div key={p.id}>
            <div style={{ fontWeight: 650 }}>{p.name}</div>
            <Info label={`${p.name} details`}>{p.blurb}</Info>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
              {p.effects.map((fx) => (
                <span key={fx} className="chip">{fx}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Pager page={page} count={active.length} size={3} onChange={setPage} />
      {next !== null && (
        <div className="muted small" style={{ marginTop: 8 }}>
          Next policy choice at {next} people (now {headcount(s)}).
        </div>
      )}
    </div>
  )
}
