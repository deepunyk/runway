import { useState } from 'react'
import { ROLE_LABEL, TRAITS } from '../game/data.ts'
import { monthlyCosts, runwayMonths } from '../game/core.ts'
import { money, runwayLabel } from '../game/format.ts'
import { CITIES, HEAD_LABEL, ROOMS, freeSeat, headOf, officeById, seatCount } from '../game/offices.ts'
import { employerBrand, hire, rejectCandidate } from '../game/sim.ts'
import type { Employee, GameState, Role } from '../game/types.ts'
import { Bar, Pager, Info, Tabbed, Paged } from './bits.tsx'

type Update = (fn: (s: GameState) => void) => void

export function skillLabel(skill: number) {
  if (skill >= 1.5) return 'Exceptional'
  if (skill >= 1.2) return 'Strong'
  if (skill >= 0.95) return 'Solid'
  if (skill >= 0.75) return 'Learning'
  return 'Green'
}

export function Traits({ e, candidate }: { e: Employee; candidate?: boolean }) {
  return (
    <span className="row" style={{ gap: 4 }}>
      <span className="chip">{e.seniority}</span>
      {e.trait && <span className="chip accent" title={TRAITS[e.trait].blurb}>{TRAITS[e.trait].name}</span>}
      {!candidate && e.monthsIn < 2 && <span className="chip warn" title="New hires are at 50% in their first month and 80% in their second.">ramping</span>}
    </span>
  )
}

const ROLES: Role[] = ['eng', 'sales', 'support']

export function SeatSummary({ s, officeId }: { s: GameState; officeId: string }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      {ROLES.map((r) => {
        const c = seatCount(s, officeId, r)
        return (
          <span key={r} className={`chip ${c.total === 0 ? '' : c.used >= c.total ? 'warn' : 'good'}`}>
            {ROLE_LABEL[r]} seats {c.used}/{c.total}
          </span>
        )
      })}
    </div>
  )
}

/** Candidates waiting at one office (or a single candidate). */
export function Candidates({ s, update, officeId, only, onBuild, onRejected }: {
  s: GameState
  update: Update
  officeId: string
  only?: string
  onBuild?: (role: Role) => void
  onRejected?: () => void
}) {
  const [page, setPage] = useState(0)
  const o = officeById(s, officeId)
  const list = s.candidates.filter((c) => (only ? c.id === only : c.officeId === officeId))
  const currentPage = Math.min(page, Math.max(0, list.length - 1))
  const people = headOf(s, 'people')
  const context = !only && o && (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <SeatSummary s={s} officeId={officeId} />
          <span className="muted small">
            {people ? `${people.name} (${HEAD_LABEL.people}) runs interviews.` : 'No Head of People: each hire takes some of your time this month.'}
          </span>
        </div>
      </div>
      <BrandCard s={s} />
    </>
  )
  const browsing = (
    <div className="stack">

      {!only && <span className="chip">♙ {list.length} waiting</span>}
      <div className="candidates compact-candidates">
        {list.length === 0 && <div className="muted small">Nobody is waiting. New candidates arrive every month.</div>}
        {list.slice(currentPage, currentPage + 1).map((c) => {
          const seat = freeSeat(s, c.officeId, c.role)
          const projected = structuredClone(s)
          hire(projected, c.id)
          const canHire = projected.team.some(e => e.id === c.id)
          const runwayAfter = runwayMonths(projected)
          return (
            <div className="candidate" key={c.id}>
              <div>
                <div style={{ fontWeight: 650 }}>{c.name}</div>
                <div className="muted small">{ROLE_LABEL[c.role]} · {CITIES[officeById(s, c.officeId)?.city ?? s.homeCity].name}</div>
              </div>
              {c.alumniOf && <span className="chip good">Followed you from {c.alumniOf}</span>}
              <Traits e={c} candidate />
              {c.trait && <Info label="Trait details">{TRAITS[c.trait].blurb}</Info>}
              <div className="kv small"><span className="k">Skill</span><span className="v">{skillLabel(c.skill)}</span></div>
              <Bar value={c.skill} max={2} />
              <div className="kv small"><span className="k">Salary</span><span className="v">{money(c.salary)}/mo</span></div>
              {canHire && <><div className="kv small"><span className="k">Added monthly costs</span><span className="v">{money(monthlyCosts(projected) - monthlyCosts(s))}/mo</span></div><div className="kv small"><span className="k">Runway after</span><span className="v">{runwayLabel(runwayAfter)}</span></div><div className="tiny muted">Includes salary, overhead and any move to the garage. Assumes current revenue.</div></>}
              {seat ? (
                <button className="btn primary sm" onClick={() => update((x) => hire(x, c.id))}>Hire into {ROOMS[seat.type].name.toLowerCase()}</button>
              ) : s.stage === 'bedroom' ? (
                <button className="btn primary sm" onClick={() => update((x) => hire(x, c.id))} title="Your first hire: you move into the family garage (free) so you have somewhere to work together">
                  Hire and move into a garage
                </button>
              ) : (
                <button className="btn sm" onClick={() => onBuild?.(c.role)} title="Every seat for this role is taken in this office">
                  No free seat: build {/^[aeiou]/i.test(ROOMS[c.role].name) ? 'an' : 'a'} {ROOMS[c.role].name.toLowerCase()}
                </button>
              )}
              <button className="btn ghost sm" onClick={() => { update(x => { rejectCandidate(x, c.id) }); onRejected?.() }}>Reject candidate</button>
            </div>
          )
        })}
      </div>
      <Pager page={currentPage} count={list.length} size={1} onChange={setPage} />
    </div>
  )
  return only ? browsing : <Tabbed sections={[
    { label: 'Candidates', content: browsing },
    { label: 'Seats & brand', content: context },
  ]} />
}

/** How attractive the company is to job seekers, and why. */
export function BrandCard({ s }: { s: GameState }) {
  const b = employerBrand(s)
  const tone = b.score >= 55 ? 'good' : b.score >= 35 ? undefined : b.score >= 20 ? 'warn' : 'bad'
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>Employer brand</b>
        <span className={`chip ${tone ?? 'accent'}`}>{b.label} · {Math.round(b.score)}</span>
      </div>
      <Bar value={b.score} tone={tone} />
      <div className="muted small" style={{ marginTop: 6 }}>Better brand → more and stronger candidates.</div>
      <ul className="brand-reasons tiny">
        <Paged>{b.reasons.map((r) => (
          <li key={r.label}>
            <span>{r.label}</span>
            <span className={`num ${r.value > 0 ? 'good-text' : 'bad-text'}`}>{r.value > 0 ? '+' : '−'}{Math.abs(Math.round(r.value))}</span>
          </li>
        ))}</Paged>
      </ul>
    </div>
  )
}
