import { PanelPages, Tabbed, Pager, Info, Paged } from './bits.tsx'
import { FounderSkills } from './FounderSkills.tsx'
import { focusPreview } from '../game/planning.ts'
import { enterpriseAllowed, headsAllowed, oneOnOne } from '../game/skills.ts'
import { useState } from 'react'
import { ROLE_LABEL, SEGMENTS } from '../game/data.ts'
import { SEGMENT_IDS, churnParts, debtDrag, runwayMonths, mrr, supportCapacity, totalCustomers } from '../game/core.ts'
import { money, runwayLabel } from '../game/format.ts'
import {
  BUILDABLE, CITIES, HEAD_BLURB, HEAD_LABEL, ROOMS, appointHead, canHead, demolishRoom, founderTime, headOf, headRoleOf,
  hq, occupants, officeById, setSiteLead, upgradeHq,
} from '../game/offices.ts'
import { FOCUS_OPTIONS, letGo, openNewOffice, setFounderFocus, setRoomSegment } from '../game/sim.ts'
import { thoughtFor } from '../game/thoughts.ts'
import type { CityId, GameState, HeadRole, RoomType, Segment } from '../game/types.ts'
import { Bar, Fold, KV } from './bits.tsx'
import { EngControls, FundingCard, MetricsGrid } from './Dashboard.tsx'
import { Traits, skillLabel } from './Team.tsx'
import { PoliciesCard } from './Policies.tsx'
import { RoadmapDraft } from './RoadmapDraft.tsx'
import { RoomEffects } from './RoomInfo.tsx'
import { EmployeeStory } from './EmployeeStory.tsx'
import { levelInfo } from '../game/people.ts'

type Update = (fn: (s: GameState) => void) => void

// ---------- the founder ----------

export function TimeBar({ s }: { s: GameState }) {
  const t = founderTime(s)
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="timebar">
        {t.items.map((i, k) => <div key={k} className="seg busy" style={{ width: `${i.pct}%` }} title={`${i.label}: ${i.pct}%`} />)}
        <div className="seg free" style={{ width: `${t.free}%` }} title={`Free: ${t.free}%`} />
      </div>
      <div className="small">
        <b>{t.free} hours/month</b> available for your focus.
        {t.items.map((i, k) => <div key={k} className="muted">• {i.label}: {i.pct}%</div>)}
        {t.items.length === 0 && <div className="muted">Nothing is eating your time. Nice delegation.</div>}
      </div>
    </div>
  )
}

export function FounderPanel({ s, update }: { s: GameState; update: Update }) {
  const free = founderTime(s).free
  const week = (
    <div className="card">
      <h3>Your week</h3>
      <TimeBar s={s} />
    </div>
  )
  const focus = (
    <div className="card">
      <div className="focus-heading"><h3>This month</h3><span className="tiny muted">{free}h available</span></div>
      <div className="focus-grid" role="group" aria-label="Monthly focus">
        {FOCUS_OPTIONS.map((o) => (
          <button key={o.id} className={`focus-option ${s.founderFocus === o.id ? 'active' : ''}`} aria-pressed={s.founderFocus === o.id} onClick={() => update((x) => setFounderFocus(x, o.id))}>
            <b>{o.label}</b>
          </button>
        ))}
      </div>
      <div className="focus-result" role="status">
        <b>{focusPreview(s)}</b>
      </div>
    </div>
  )
  const roadmap = <div aria-label="Roadmap"><RoadmapDraft s={s} update={update} /></div>
  const eng = <div className="card" aria-label="Engineering"><EngControls s={s} update={update} /></div>
  const funding = <FundingCard s={s} />
  return <Tabbed sections={[
    { label: 'Focus', content: focus },
    { label: 'Skills & items', content: <FounderSkills s={s} update={update} /> },
    { label: 'Roadmap', content: roadmap },
    { label: 'Engineering', content: eng },
    { label: 'Funding', content: funding },
    { label: 'Your week', content: week },
  ]} />
}

// ---------- rooms ----------

export function RoomPanel({ s, update, officeId, roomId, onEmployee, onMove, onMarket, onProduct, onClose }: {
  s: GameState
  update: Update
  officeId: string
  roomId: string
  onEmployee: (id: string) => void
  onMove: (type: RoomType, roomId: string) => void
  onMarket: () => void
  /** Opens the Product panel (engineering pods). */
  onProduct?: () => void
  onClose: () => void
}) {
  const [page, setPage] = useState(0)
  const o = officeById(s, officeId)
  const r = o?.rooms.find((x) => x.id === roomId)
  if (!o || !r) return <div className="muted">This room no longer exists.</div>
  const d = ROOMS[r.type]
  const people = occupants(s, r.id)
  const peoplePage = Math.min(page, Math.max(0, Math.ceil(people.length / 5) - 1))
  return (
    <PanelPages>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{d.name}</div>
            <div className="muted small">{CITIES[o.city].name} · {d.blurb}</div>
          </div>
          {d.seats > 0 && <span className={`chip ${people.length >= d.seats ? 'warn' : 'good'}`}>{people.length}/{d.seats} seats</span>}
        </div>
        {d.seats > 0 && (
          <div className="people" style={{ marginTop: 8 }}>
            {people.length === 0 && <div className="muted small">Empty. Hire someone into this room from the Hire menu.</div>}
            {people.slice(peoplePage * 5, peoplePage * 5 + 5).map((e) => {
              const head = headRoleOf(s, e.id)
              return (
                <button key={e.id} className="person person-btn" onClick={() => onEmployee(e.id)}>
                  <div>
                    <div className="name">{e.name}</div>
                    <div className="muted small">{head ? HEAD_LABEL[head] : ROLE_LABEL[e.role]}</div>
                  </div>
                  <div className="small">{skillLabel(e.skill)}</div>
                  <div>
                    <KV k="Morale" v={Math.round(e.morale)} />
                    <Bar value={e.morale} tone={e.morale < 35 ? 'bad' : e.morale < 55 ? 'warn' : 'good'} />
                  </div>
                  <div className="small num">{money(e.salary)}/mo</div>
                </button>
              )
            })}
          </div>
        )}
        <Pager page={peoplePage} count={people.length} onChange={setPage} />
      </div>
      <div aria-label="Upgrades"><RoomEffects s={s} officeId={officeId} roomId={roomId} update={update} /></div>
      {r.type === 'eng' && (
        <>
          {onProduct && (
            <div className="card row" aria-label="Product" style={{ justifyContent: 'space-between' }}>
              <div className="small">This pod builds your product: <b>{Math.round(s.product)}% built</b>.</div>
              <button className="btn primary" onClick={onProduct}>See your product</button>
            </div>
          )}
          <Fold title="Product roadmap" meta={s.roadmap?.offer?.length ? 'Pick a feature' : undefined}>
            <div aria-label="Roadmap"><RoadmapDraft s={s} update={update} /></div>
          </Fold>
          <div className="card" aria-label="Engineering"><EngControls s={s} update={update} /></div>
          <div aria-label="Stats"><MetricsGrid s={s} only={['product', 'debt']} initial="product" /></div>
        </>
      )}
      {r.type === 'sales' && (
        <>
          <div className="card stack" style={{ gap: 8 }}>
            <label className="row" style={{ justifyContent: 'space-between' }}>
              <h3>Sells to</h3>
              <select
                className="input" style={{ width: 'auto' }} value={r.segment ?? ''} aria-label="Market this sales floor sells to"
                onChange={(e) => {
                  const v = e.target.value as Segment | ''
                  update((x) => setRoomSegment(x, r.id, v || undefined))
                }}
              >
                <option value="">Default: target market ({SEGMENTS[s.targetSegment].short})</option>
                {SEGMENT_IDS.map((id) => <option disabled={id === 'ent' && !enterpriseAllowed(s)} key={id} value={id}>{id === 'ent' && !enterpriseAllowed(s) ? 'Needs Sales 4 or a Head of Sales' : SEGMENTS[id].name}</option>)}
              </select>
            </label>
            <div className="muted small">Every rep on this floor sells to this market, at <b>{money(s.prices[r.segment ?? s.targetSegment])}/mo</b> per customer.</div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={onMarket}>Market &amp; pricing</button>
            </div>
          </div>
          <div aria-label="Stats"><MetricsGrid s={s} only={['customers', 'mrr']} initial="customers" /></div>
        </>
      )}
      {r.type === 'support' && (
        <div className="card" aria-label="Support">
          <KV k="Customers" v={totalCustomers(s)} />
          <KV k="Support capacity" v={`about ${Math.round(supportCapacity(s))}`} />
          <div className="muted small" style={{ marginTop: 6 }}>When customers outnumber capacity, churn rises.</div>
        </div>
      )}
      {r.type === 'meeting' && <div aria-label="Insight"><Insight s={s} /></div>}
      {r.type === 'server' && <div aria-label="Health"><Servers s={s} /></div>}
      {r.type === 'kitchen' && <div aria-label="Stats"><MetricsGrid s={s} only={['morale']} initial="morale" /></div>}
      <div className="row" aria-label="Manage room" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={() => onMove(r.type, r.id)}>Move room</button>
        {r.type !== 'ceo' && (
          <button
            className="btn danger" disabled={people.length > 0}
            title={people.length > 0 ? 'Move or let go of the people in it first' : undefined}
            onClick={() => { update((x) => demolishRoom(x, officeId, roomId)); onClose() }}
          >
            Demolish (refund {money(d.cost / 2)})
          </button>
        )}
        {r.type !== 'ceo' && people.length > 0 && <div className="muted tiny touch-only" style={{ flexBasis: '100%', textAlign: 'right' }}>Move or let go of the people in it before demolishing.</div>}
      </div>
    </PanelPages>
  )
}

function Insight({ s }: { s: GameState }) {
  return (
    <div className="card">
      <h3>What you know about the market</h3>
      <div className="stack">
        <div>
          <KV k="Customer insight (raises conversion)" v={`${Math.round(s.insight)}%`} />
          <Bar value={s.insight} />
        </div>
        {SEGMENT_IDS.map((id) => (
          <div key={id}>
            <KV k={SEGMENTS[id].name} v={`${Math.round(s.segments[id].known)}% known`} />
            <Bar value={s.segments[id].known} tone="good" />
          </div>
        ))}
        <div className="muted small">Spend your time on “Talk to customers” to learn more. With a meeting room, insight doesn’t fade.</div>
      </div>
    </div>
  )
}

function Servers({ s }: { s: GameState }) {
  const drag = Math.round((1 - debtDrag(s)) * 100)
  return (
    <div className="stack">
      <div className="card">
        <h3>Health</h3>
        <div className="stack">
          <div>
            <KV k="Tech debt" v={Math.round(s.debt)} />
            <Bar value={s.debt} tone={s.debt > 60 ? 'bad' : s.debt > 35 ? 'warn' : 'good'} />
          </div>
          <KV k="Engineering slowed by" v={`${drag}%`} />
          <KV k="Extra churn from bugs" v={`${(churnParts(s, s.targetSegment).debt * 100).toFixed(1)}%/mo`} />
        </div>
      </div>
      <div aria-label="Stats"><MetricsGrid s={s} only={['debt']} initial="debt" /></div>
    </div>
  )
}

// ---------- people ----------

export function EmployeePanel({ id, s, update, onClose }: { id: string; s: GameState; update: Update; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [thought] = useState(() => {
    const e = s.team.find((x) => x.id === id)
    return e ? thoughtFor(s, e) : ''
  })
  const e = s.team.find((x) => x.id === id)
  if (!e) return <div className="muted">They no longer work here.</div>
  const o = officeById(s, e.officeId)!
  const head = headRoleOf(s, e.id)
  const roles = (['eng', 'sales', 'support', 'people'] as HeadRole[]).filter((r) => canHead(e, r))
  const remote = o !== hq(s)
  return (
    <PanelPages>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{e.name}</div>
            <div className="muted small">
              {head ? HEAD_LABEL[head] : ROLE_LABEL[e.role]} · {CITIES[o.city].name}{o.siteLead === e.id ? ' site lead' : ''} · {e.monthsIn} month{e.monthsIn === 1 ? '' : 's'} here
            </div>
          </div>
          <Traits e={e} />
        </div>
        <div className="speech">“{thought}”</div>
        <button className="btn" disabled={s.flags.oneOnOneMonth === s.month} onClick={() => update(x => { oneOnOne(x, e.id) })}>{s.flags.oneOnOneMonth === s.month ? 'Monthly 1:1 complete' : 'Hold a 1:1 · +12 Leadership XP, +5 morale · 5 hours'}</button>
        <div className="grid-2" style={{ marginTop: 10 }}>
          <div>
            <KV k="Skill" v={skillLabel(e.skill)} />
            <Bar value={e.skill} max={2} />
          </div>
          <div>
            <KV k="Morale" v={Math.round(e.morale)} />
            <Bar value={e.morale} tone={e.morale < 35 ? 'bad' : e.morale < 55 ? 'warn' : 'good'} />
          </div>
        </div>
        <div style={{ marginTop: 10 }}><KV k="Salary" v={`${money(e.salary)}/mo`} /></div>
        {e.morale < 35 && <div className="tip bad" style={{ marginTop: 10 }}>{e.name.split(' ')[0]} is unhappy and may quit soon.</div>}
      </div>

      <Fold title="Story and growth" meta={`Level ${levelInfo(e).level} of 4`}>
        <EmployeeStory s={s} id={e.id} />
      </Fold>
      <div className="card">
        <h3>Appoint</h3>
        <div className="stack" style={{ gap: 8 }}>
          {roles.map((r) => {
            const current = headOf(s, r)
            const isThis = current?.id === e.id
            return (
              <div key={r} className="row appoint-row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <b>{HEAD_LABEL[r]}</b>
                  <Info label={`${HEAD_LABEL[r]} responsibilities`}>{HEAD_BLURB[r]}</Info>
                </div>
                {isThis ? (
                  <button className="btn" onClick={() => update((x) => appointHead(x, r, null))}>Step down</button>
                ) : (
                  <button className="btn primary" disabled={!headsAllowed(s)} onClick={() => update((x) => appointHead(x, r, e.id))}>
                    {!headsAllowed(s) ? 'Needs Leadership 3' : current ? `Replace ${current.name.split(' ')[0]}` : 'Appoint'}
                  </button>
                )}
              </div>
            )
          })}
          {remote && (
            <div className="row appoint-row" style={{ justifyContent: 'space-between' }}>
              <div>
                <b>{CITIES[o.city].name} site lead</b>
                <div className="muted small">Runs this office so you don’t have to. Without one, the office takes 10% of your time and morale there drops.</div>
              </div>
              {o.siteLead === e.id ? (
                <button className="btn" onClick={() => update((x) => setSiteLead(x, o.id, null))}>Step down</button>
              ) : (
                <button className="btn primary" onClick={() => update((x) => setSiteLead(x, o.id, e.id))}>Appoint</button>
              )}
            </div>
          )}
          <div className="muted small">A first promotion comes with a 15% raise. Heads spend half their time managing instead of doing.</div>
        </div>
      </div>

      <div className="row" aria-label="Employment" style={{ justifyContent: 'flex-end' }}>
        {confirm ? (
          <>
            <span className="small muted">One month’s severance; the team’s morale drops.</span>
            <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
            <button className="btn danger" onClick={() => { update((x) => letGo(x, e.id)); onClose() }}>Let {e.name.split(' ')[0]} go</button>
          </>
        ) : (
          <button className="btn ghost danger" onClick={() => setConfirm(true)}>Let go…</button>
        )}
      </div>
    </PanelPages>
  )
}

export function OrgPanel({ s, update, onEmployee }: { s: GameState; update: Update; onEmployee: (id: string) => void }) {
  const [page, setPage] = useState(0)
  const rosterPage = Math.min(page, Math.max(0, Math.ceil(s.team.length / 5) - 1))
  const week = (
    <div className="card">
      <h3>Your week</h3>
      <TimeBar s={s} />
    </div>
  )
  const policies = <PoliciesCard s={s} />
  const heads = (
    <div className="card">
      <h3>Heads of department</h3>
      <div className="grid-2">
        {(['eng', 'sales', 'support', 'people'] as HeadRole[]).map((r) => {
          const head = headOf(s, r)
          const eligible = s.team.filter((e) => canHead(e, r))
          return (
            <div key={r} className={`head-card ${head ? 'filled' : ''}`}>
              <b>{HEAD_LABEL[r]}</b>
              <Info label={`${HEAD_LABEL[r]} responsibilities`}>{HEAD_BLURB[r]}</Info>
              <select
                aria-label={HEAD_LABEL[r]} className="input" style={{ width: '100%', marginTop: 6 }} value={head?.id ?? ''}
                onChange={(ev) => {
                  const v = ev.target.value || null
                  update((x) => appointHead(x, r, v))
                }}
              >
                <option value="">Nobody (you cover it)</option>
                {eligible.map((e) => <option disabled={!headsAllowed(s)} key={e.id} value={e.id}>{!headsAllowed(s) ? "Needs Leadership 3 · " : ""}{e.name}: {skillLabel(e.skill)} {ROLE_LABEL[e.role].toLowerCase()}</option>)}
              </select>
            </div>
          )
        })}
      </div>
    </div>
  )
  const offices = (
    <div className="card">
      <h3>Offices</h3>
      <div className="stack">
        {s.offices.map((o, i) => {
          const staff = s.team.filter((e) => e.officeId === o.id)
          return (
            <div key={o.id} className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <b>{CITIES[o.city].name}{i === 0 ? ' (HQ)' : ''}{o.garage ? ', garage' : ''}</b>
                <div className="muted small">{staff.length + (i === 0 ? 1 : 0)} people · rent {money(o.rent)}/mo</div>
              </div>
              {i > 0 && (
                <select aria-label={`${CITIES[o.city].name} site lead`} className="input" style={{ width: 220 }} value={o.siteLead ?? ''} onChange={(ev) => {
                  const v = ev.target.value || null
                  update((x) => setSiteLead(x, o.id, v))
                }}>
                  <option value="">No site lead (you run it)</option>
                  {staff.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
  const everyone = (
    <div className="card">
      <h3>Everyone ({s.team.length + 1})</h3>
      <div className="people">
        {s.team.slice(rosterPage * 5, rosterPage * 5 + 5).map((e) => {
          const head = headRoleOf(s, e.id)
          return (
            <button key={e.id} className="person person-btn" onClick={() => onEmployee(e.id)}>
              <div>
                <div className="name">{e.name}</div>
                <div className="muted small">{head ? HEAD_LABEL[head] : ROLE_LABEL[e.role]}</div>
              </div>
              <div className="small">{CITIES[officeById(s, e.officeId)?.city ?? s.homeCity].name}</div>
              <div>
                <KV k="Morale" v={Math.round(e.morale)} />
                <Bar value={e.morale} tone={e.morale < 35 ? 'bad' : e.morale < 55 ? 'warn' : 'good'} />
              </div>
              <div className="small num">{money(e.salary)}/mo</div>
            </button>
          )
        })}
      </div>
      <Pager page={rosterPage} count={s.team.length} onChange={setPage} />
    </div>
  )
  return <Tabbed sections={[
    { label: `People (${s.team.length + 1})`, content: everyone },
    { label: 'Heads', content: heads },
    { label: 'Policies', content: policies },
    { label: 'Offices', content: offices },
    { label: 'Your week', content: week },
  ]} />
}

// ---------- offices ----------

export function OfficesPanel({ s, update, onOpened }: { s: GameState; update: Update; onOpened: (city: CityId) => void }) {
  const home = hq(s)
  const cities = (Object.keys(CITIES) as CityId[]).filter((c) => !s.offices.some((o) => o.city === c))
  const rentFor = (c: CityId) => Math.round((CITIES[c].floor[0] * CITIES[c].floor[1] * CITIES[c].rentPerTile) / 100) * 100
  return (
    <PanelPages>
      {home.garage && (
        <div className="card">
          <h3>Move out of the garage</h3>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="small">
              A real {CITIES[home.city].name} office: {CITIES[home.city].floor[0]}×{CITIES[home.city].floor[1]} floor instead of {home.w}×{home.h}. Your rooms come with you.
              <div className="muted">Moving costs $20k, then {money(rentFor(home.city))}/mo rent.</div>
            </div>
            <button className="btn primary" disabled={s.cash < 20_000} onClick={() => update((x) => upgradeHq(x))}>Move ($20k)</button>
          </div>
        </div>
      )}
      <div className="card">
        <h3>Open a new office</h3>
        <div className="candidates compact-candidates">
          <Paged size={1}>
          {cities.map((c) => {
            const d = CITIES[c]
            return (
              <div key={c} className="candidate">
                <b style={{ fontSize: 16 }}>{d.name}</b>
                <ul className="perks">{d.perks.map((p) => <li key={p}>{p}</li>)}</ul>
                <KV k="Floor" v={`${d.floor[0]}×${d.floor[1]} tiles`} />
                <KV k="Rent" v={`${money(rentFor(c))}/mo`} />
                <KV k="Opening cost" v={money(d.openCost)} />
                <button
                  className="btn primary sm" disabled={s.cash < d.openCost}
                  onClick={() => {
                    update((x) => openNewOffice(x, c))
                    onOpened(c)
                  }}
                >
                  Open {d.name} office
                </button>
              </div>
            )
          })}
          </Paged>
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>A new office starts empty: build rooms, then hire locals. Appoint a site lead, or it takes 10% of your time.</div>
      </div>
    </PanelPages>
  )
}

export function BuildBar({ s, active, onPick, onCancel, phone }: { s: GameState; active: RoomType | null; onPick: (t: RoomType) => void; onCancel: () => void; phone?: boolean }) {
  if (phone) {
    // Phones: a single row of room chips; placing happens with the floating Place / Cancel bar.
    return (
      <div className="build-bar build-chips">
        <div className="build-list">
          {BUILDABLE.map((t) => {
            const d = ROOMS[t]
            return (
              <button key={t} className={`build-chip ${active === t ? 'active' : ''}`} disabled={s.cash < d.cost} onClick={() => onPick(t)}>
                <span className={`swatch sw-${t}`} />
                <b>{d.name}</b>
                <span className="tiny">{d.seats ? `${d.seats} seats · ` : ''}{money(d.cost)}</span>
              </button>
            )
          })}
        </div>
        <button className="btn ghost sheet-close" onClick={onCancel} aria-label="Close build">✕</button>
      </div>
    )
  }
  return (
    <div className="build-bar">
      <div className="build-head">
        <span className="pixel">Build a room</span>
        <span className="muted small">{active ? 'Click on the floor to place it · Esc to cancel' : 'Pick a room, then click on the floor'}</span>
        <button className="btn ghost sm" onClick={onCancel}>✕</button>
      </div>
      <div className="build-list">
        {BUILDABLE.map((t) => {
          const d = ROOMS[t]
          return (
            <button key={t} className={`build-item ${active === t ? 'active' : ''}`} disabled={s.cash < d.cost} onClick={() => onPick(t)}>
              <span className={`swatch sw-${t}`} />
              <b>{d.name}</b>
              <span className="small">{d.w}×{d.h}{d.seats ? ` · ${d.seats} seats` : ''} · {money(d.cost)}</span>
              <span className="tiny muted">{d.blurb}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function hudStats(s: GameState) {
  const r = runwayMonths(s)
  return [
    { k: 'Cash', v: money(s.cash), tone: s.cash < 0 ? 'bad' : '' },
    { k: 'Runway', v: runwayLabel(r), tone: r < 4 ? 'bad' : r < 8 ? 'warn' : '' },
    { k: 'MRR', v: money(mrr(s)), tone: '' },
    { k: 'Customers', v: String(totalCustomers(s)), tone: '' },
  ]
}
