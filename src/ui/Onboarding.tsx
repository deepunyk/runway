import { PanelPages } from './bits.tsx'
import { useState, type CSSProperties } from 'react'
import { SEGMENTS, STAGES } from '../game/data.ts'
import { SEGMENT_IDS, burn, debtDrag, engCapacity, mrr, runwayMonths, totalCustomers } from '../game/core.ts'
import { money, runwayLabel } from '../game/format.ts'
import { CITIES } from '../game/offices.ts'
import { chapterInfo } from '../game/sim.ts'
import { PRODUCT_MILESTONES, demandLabel, garageChecklist, monthStory, nextSteps, productStage, wtpLabel, type GuideAction, type StepView, type Suggestion } from '../game/tutorial.ts'
import type { GameState } from '../game/types.ts'
import { Bar, Fold, KV, Modal } from './bits.tsx'
import { EngControls } from './Dashboard.tsx'

type Update = (fn: (s: GameState) => void) => void

// ---------- story cards when a company starts ----------

export function IntroCards({ s, full, onDone, onSkipTutorial }: {
  s: GameState
  /** The career's first company: the full story, then the tutorial. */
  full: boolean
  onDone: () => void
  onSkipTutorial?: () => void
}) {
  const [page, setPage] = useState(0)
  const where = `${s.stage === 'bedroom' ? 'your bedroom' : 'a garage'} in ${CITIES[s.homeCity].name}`
  const goal = STAGES[s.stage].goal
  const rw = runwayMonths(s)
  const numbers = (
    <div className="intro-stats">
      <div><span className="k">Product</span><span className="v">{Math.round(s.product)}% built</span></div>
      <div><span className="k">Customers</span><span className="v">{totalCustomers(s)}</span></div>
      <div><span className="k">Cash</span><span className="v">{money(s.cash)}</span></div>
      <div><span className="k">Spending</span><span className="v">{money(burn(s))}/mo</span></div>
      <div><span className="k">Runway</span><span className="v">{Number.isFinite(rw) ? `${Math.floor(rw)} months` : 'Forever'}</span></div>
    </div>
  )
  const cards = full
    ? [
        {
          title: `Welcome to ${s.companyName}`,
          body: <><p>You start in {where} with <b>{money(s.cash)}</b> and an idea: <b>{s.productIdea}</b>.</p><p>Pick one focus, then press <b>End month</b>. Build, find your first customer, then hire a colleague. Freelance when you need cash.</p><p className="small">Your skills grow as you practice. The guide will walk you through your first decisions.</p></>,
        },
      ]
    : [
        {
          title: `${s.companyName}`,
          body: (
            <>
              <p>New company, new idea: <b>{s.productIdea}</b>. You know the drill: pick your focus each month, then press End month.</p>
              {numbers}
              <p className="small">Your job this chapter: <b>{goal}</b></p>
            </>
          ),
        },
      ]
  const last = page === cards.length - 1
  const c = cards[page]
  return (
    <div className="overlay intro-overlay" role="dialog" aria-modal aria-label="Story">
      <div className="intro-card hud-box">
        <div className="intro-head">
          <span className="pixel">{c.title}</span>
          {cards.length > 1 && (
            <span className="intro-dots" aria-label={`Card ${page + 1} of ${cards.length}`}>
              {cards.map((_, i) => <span key={i} className={i === page ? 'on' : ''} />)}
            </span>
          )}
        </div>
        <div className="intro-body">{c.body}</div>
        <div className="row intro-actions">
          {full && onSkipTutorial && last && <button className="btn ghost sm" onClick={onSkipTutorial}>Skip tutorial</button>}
          <span style={{ flex: 1 }} />
          {page > 0 && <button className="btn" onClick={() => setPage(page - 1)}>Back</button>}
          <button className="btn primary" autoFocus onClick={() => (last ? onDone() : setPage(page + 1))}>
            {last ? (full ? 'Show me how' : 'Let’s go') : 'Next ▶'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------- the guided tutorial's objective card ----------

export function ObjectiveCard({ view, onButton, onSkip, onAction, style }: {
  view: StepView
  onButton: () => void
  onSkip: () => void
  onAction: (action: GuideAction) => void
  style?: CSSProperties
}) {
  return (
    <div className={`guide-card hud-box ${view.celebrate ? 'celebrate' : ''}`} style={style} role="status" aria-live="polite">
      <div className="guide-head">
        <span className="pixel">{view.celebrate ? view.title : `Next step`}</span>
        {!view.celebrate && <span className="tiny muted">{view.title.replace('Step ', '')}</span>}
      </div>
      <div className="guide-text">{view.text}</div>
      <div className="guide-why tiny">{view.why}</div>
      <div className="row guide-actions">
        <button className="btn ghost sm guide-skip" onClick={onSkip}>Skip tutorial</button>
        {(view.action || view.hud || view.world?.kind === 'founder') && <button className="btn sm" onClick={() => onAction(view.action ?? view.hud ?? 'founder')}>{view.actionLabel ?? (view.hud === 'end' ? 'End month →' : view.hud === 'market' ? 'Open pricing' : view.hud === 'inbox' ? 'Open inbox' : view.hud === 'hire' ? 'View candidates' : view.hud === 'product' ? 'View product' : 'Choose focus')}</button>}
        {view.button && <button className="btn primary sm" onClick={onButton}>{view.button}</button>}
      </div>
    </div>
  )
}

// ---------- after the tutorial: goal, checklist and suggestions ----------

export function NextStepsCard({ s, collapsed, onToggle, onPick, style, checklist }: {
  s: GameState
  /** Show the garage checklist (phones; desktop shows it in the chapter box). */
  checklist?: boolean
  collapsed: boolean
  onToggle: () => void
  onPick: (x: Suggestion) => void
  style?: CSSProperties
}) {
  const ch = chapterInfo(s)
  const tips = nextSteps(s)
  const list = checklist && s.stage === 'garage' ? garageChecklist(s) : null
  return (
    <div className={`guide-card hud-box next-card ${collapsed ? 'collapsed' : ''}`} style={style}>
      <button className="guide-head guide-toggle" onClick={onToggle} aria-expanded={!collapsed}>
        <span className="pixel">Next steps</span>
        <span className="tiny muted guide-peek">{collapsed ? tips[0]?.text : `Ch ${ch.chapter} · ${Math.round(ch.progress * 100)}%`}</span>
        <span aria-hidden>{collapsed ? '▴' : '▾'}</span>
      </button>
      {!collapsed && (
        <>
          <div className="tiny guide-goal">{ch.goal}</div>
          {list && (
            <ol className="checklist tiny">
              {list.map((x) => <li key={x.label} className={x.done ? 'done' : ''}>{x.done ? '✓' : '○'} {x.label}</li>)}
            </ol>
          )}
          <div className="stack next-list">
            {tips.map((t) => (
              <button key={t.id} className={`next-item ${t.tone}`} onClick={() => onPick(t)}>
                <span>{t.text}</span><span aria-hidden>›</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Garage checklist in a single line (desktop chapter box). */
export function ChecklistLine({ s }: { s: GameState }) {
  if (s.stage !== 'garage') return null
  return (
    <div className="checklist-line tiny">
      {garageChecklist(s).map((x) => <span key={x.label} className={x.done ? 'done' : ''}>{x.done ? '✓' : '○'} {x.label}</span>)}
    </div>
  )
}

// ---------- product ----------

/** Always-visible product bar with milestones; opens the Product panel. */
export function ProductBar({ s, onOpen, className = '' }: { s: GameState; onOpen: () => void; className?: string }) {
  const st = productStage(s.product)
  return (
    <button className={`hud-box product-bar ${className}`} onClick={onOpen} aria-label={`Product ${Math.round(s.product)}% built. Open product details`}>
      <span className="product-line">
        <b className="product-pct">Product {Math.round(s.product)}%</b>
        <span className="tiny muted">{st.name}{st.next ? ` · next: ${st.next.label} ${st.next.at}%` : ''}</span>
      </span>
      <span className="product-track">
        <span className="product-fill" style={{ width: `${s.product}%` }} />
        {PRODUCT_MILESTONES.map((m) => <span key={m.at} className={`product-tick ${s.product >= m.at ? 'hit' : ''}`} style={{ left: `${m.at}%` }} title={`${m.label} ${m.at}%`} />)}
      </span>
    </button>
  )
}

export function ProductPanel({ s, update, onMarket }: { s: GameState; update: Update; onMarket: () => void }) {
  const engineers = s.team.filter((e) => e.role === 'eng')
  const drag = Math.round((1 - debtDrag(s)) * 100)
  const last = s.report?.reasons.product ?? []
  const st = productStage(s.product)
  return (
    <PanelPages>
      <div className="card">
        <h3>The idea</h3>
        <p style={{ margin: 0 }}>{s.companyName} is building <b>{s.productIdea}</b>. Companies pay a monthly subscription to use it.</p>
      </div>
      <div className="card" aria-label="Progress">
        <div className="kv"><span className="k"><b>Built</b> · {st.name}</span><span className="v num">{Math.round(s.product)}%</span></div>
        <div className="product-track big">
          <span className="product-fill" style={{ width: `${s.product}%` }} />
          {PRODUCT_MILESTONES.map((m) => <span key={m.at} className={`product-tick ${s.product >= m.at ? 'hit' : ''}`} style={{ left: `${m.at}%` }} />)}
        </div>
        <ul className="milestones small">
          {PRODUCT_MILESTONES.map((m) => <li key={m.at} className={s.product >= m.at ? 'done' : ''}><b>{m.label} {m.at}%</b>: {m.blurb}</li>)}
        </ul>
        <div className="muted small">The more complete it is, the more of the people you pitch actually buy.</div>
      </div>
      <Fold title="Quality" meta={`Tech debt ${Math.round(s.debt)}`}>
        <div className="card">
          <h3>Quality</h3>
          <KV k="Tech debt (shortcuts that bite later)" v={Math.round(s.debt)} />
          <Bar value={s.debt} tone={s.debt > 60 ? 'bad' : s.debt > 35 ? 'warn' : 'good'} />
          <div className="muted small" style={{ marginTop: 6 }}>Debt slows engineering by {drag}% and makes customers leave. Fix &amp; refactor pays it down.</div>
        </div>
      </Fold>
      <div className="card" aria-label="Engineering"><EngControls s={s} update={update} /></div>
      <Fold title="What moves it" meta={`${engineers.length} engineer${engineers.length === 1 ? '' : 's'}`}>
        <div className="card">
          <h3>What moves it</h3>
          <ul className="tips small">
            <li>• {engineers.length} engineer{engineers.length === 1 ? '' : 's'} building (hire more from the entrance).</li>
            <li>• Your focus: {s.founderFocus === 'build' ? 'you’re coding this month, which helps a lot.' : 'choose Build to code alongside them.'}</li>
            <li>• Tech debt: slowing things by {drag}%.</li>
            <li className="muted">Building power this month: {engCapacity(s).toFixed(1)}.</li>
          </ul>
          {last.length > 0 && (
            <div className="why">
              <div className="muted tiny">Last month</div>
              {last.map((r, i) => (
                <div key={i} className="why-row"><span>{r.label}</span><span className={`num delta ${r.value >= 0 ? 'up' : 'down'}`}>{r.value >= 0 ? '+' : ''}{r.value.toFixed(1)}%</span></div>
              ))}
            </div>
          )}
        </div>
      </Fold>
      <Fold title="Who wants it" meta={`Target: ${SEGMENTS[s.targetSegment].name}`}>
        <div className="card">
          <h3>Who wants it</h3>
          <div className="stack" style={{ gap: 6 }}>
            {SEGMENT_IDS.map((id) => (
              <div key={id} className="audience-summary">
                <div className="audience-heading"><b>{SEGMENTS[id].name}</b>{id === s.targetSegment && <span className="chip accent">Your target</span>}</div>
                {s.segments[id].known < 30 ? <p className="muted small">Not researched. Talk to customers to learn demand and pricing.</p> : <dl><div><dt>Demand</dt><dd>{demandLabel(s, id)}</dd></div><div><dt>Monthly budget</dt><dd>{wtpLabel(s, id)}</dd></div></dl>}
              </div>
            ))}
          </div>
        </div>
      </Fold>
      <Fold title="Customers" meta={`${totalCustomers(s)} · ${money(mrr(s))} MRR`}>
        <div className="card">
          <h3>Customers</h3>
          <KV k="Paying customers" v={totalCustomers(s)} />
          <KV k="MRR (monthly revenue)" v={money(mrr(s))} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
            <button className="btn" onClick={onMarket}>Market &amp; pricing</button>
          </div>
        </div>
      </Fold>
    </PanelPages>
  )
}

// ---------- the first months, explained ----------

export function MonthStory({ s, title, onClose }: { s: GameState; title: string; onClose: () => void }) {
  const lines = monthStory(s).slice(0, 2)
  const rw = runwayMonths(s)
  return (
    <Modal onClose={onClose} blocking label="Monthly report">
      <div className="muted small">Month complete</div>
      <h2>{title}</h2>
      <div className="month-results">
        <div><span>Product</span><b>{Math.round(s.product)}%</b></div>
        <div><span>Customers</span><b>{totalCustomers(s)}</b></div>
        <div><span>Monthly revenue</span><b>{money(mrr(s))}</b></div>
        <div><span>Cash remaining</span><b>{money(s.cash)}</b></div>
        <div><span>Runway</span><b>{runwayLabel(rw)}</b></div>
      </div>
      <ul className="story-lines small">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn primary" autoFocus onClick={onClose}>Continue →</button>
      </div>
    </Modal>
  )
}
