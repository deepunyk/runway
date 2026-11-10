import { Leaderboard } from './Leaderboard.tsx'
import { enterpriseAllowed } from '../game/skills.ts'
import { useEffect, useState } from 'react'
import { SEGMENTS } from '../game/data.ts'
import { SEGMENT_IDS, churnRate, fit, hasMod } from '../game/core.ts'
import { pct } from '../game/format.ts'
import { setPrice, setTarget } from '../game/sim.ts'
import { demandLabel, wtpLabel } from '../game/tutorial.ts'
import type { GameState, Segment } from '../game/types.ts'
import { Bar, KV, SheetTabs, Info } from './bits.tsx'

type Update = (fn: (s: GameState) => void) => void

function priceVerdict(s: GameState, id: Segment) {
  const seg = s.segments[id]
  if (seg.known < 30) return { tone: 'accent', text: 'You don’t know what this market will pay yet. Talk to customers to find out.' }
  const r = s.prices[id] / seg.wtp
  if (r < 0.6) return { tone: 'warn', text: 'Cheap. Easy to sell, but you are leaving money on the table.' }
  if (r < 0.95) return { tone: 'good', text: 'Fair. A good balance of conversion and revenue.' }
  if (r < 1.1) return { tone: 'warn', text: 'Pushing it. Conversion drops noticeably.' }
  return { tone: 'bad', text: 'Too expensive. Weak conversion and extra churn, including existing customers.' }
}

const VERDICT_WORD: Record<string, string> = { accent: 'Unknown', good: 'Fair', warn: 'Check', bad: 'Too high' }

function PriceControl({ s, update, seg }: { s: GameState; update: Update; seg: Segment }) {
  const price = s.prices[seg]
  const [priceText, setPriceText] = useState(String(price))
  useEffect(() => setPriceText(String(price)), [price])
  const commit = (v: number) => {
    if (Number.isFinite(v) && v > 0) update((x) => setPrice(x, v, seg))
    else setPriceText(String(price))
  }
  const verdict = priceVerdict(s, seg)
  return (
    <div className="price-control">
      <div className="kv tiny" style={{ alignItems: 'center' }}><span className="k">Price / month</span><span className={`chip ${verdict.tone}`}>{VERDICT_WORD[verdict.tone]}</span></div>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => commit(Math.round(price * 0.9))} aria-label={`Lower ${SEGMENTS[seg].name} price by 10%`}>−10%</button>
        <label className="row price-input" style={{ gap: 4, flexWrap: 'nowrap' }}>
          <span className="muted">$</span>
          <input
            className="input num" inputMode="numeric" value={priceText} aria-label={`${SEGMENTS[seg].name} price per customer per month`}
            onChange={(e) => setPriceText(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => commit(Number(priceText))}
            onKeyDown={(e) => e.key === 'Enter' && commit(Number(priceText))}
          />
        </label>
        <button className="btn sm" onClick={() => commit(Math.round(price * 1.1))} aria-label={`Raise ${SEGMENTS[seg].name} price by 10%`}>+10%</button>
      </div>
      <Info label="Price advice">{verdict.text}</Info>
    </div>
  )
}

export function Market({ s, update }: { s: GameState; update: Update }) {
  const lastTarget = SEGMENT_IDS[s.flags.lastTarget ?? 0]
  const pivoting = s.month > 0 && lastTarget !== s.targetSegment
  const [view, setView] = useState<'pricing' | 'leaderboard' | 'competition'>('pricing')
  const [shown, setShown] = useState<Segment>(s.targetSegment)
  const segs = [shown]

  return (
    <div className="stack">
      <SheetTabs value={view} onChange={setView} tabs={[{ id: 'pricing', label: 'Markets & pricing' }, { id: 'leaderboard', label: 'Leaderboard' }, { id: 'competition', label: 'Competition' }]} />
      {view === 'leaderboard' ? <Leaderboard s={s} update={update} /> : view === 'competition' ? (      <div className="card">
        <h3>Competition</h3>
        <div className="grid-2">
          <div className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h4>{s.competitor.name}</h4>
              {s.competitor.funded ? <span className="chip bad">VC-funded</span> : <span className="chip">Bootstrapped</span>}
            </div>
            <KV k="Focus" v={SEGMENTS[s.competitor.focus].name} />
            <div>
              <div className="kv small"><span className="k">Strength</span><span className="v">{Math.round(s.competitor.strength)}</span></div>
              <Bar value={s.competitor.strength} tone={s.competitor.strength > 60 ? 'bad' : s.competitor.strength > 35 ? 'warn' : undefined} />
            </div>
          </div>
          <div className="small muted">
            A strong rival in your target market lowers conversion and raises churn. They hurt you less in other markets.
            {hasMod(s, 'matched_price') && <div className="chip good" style={{ marginTop: 8 }}>Price matched: their pressure is halved</div>}
            {hasMod(s, 'price_war') && <div className="chip bad" style={{ marginTop: 8 }}>Price war: their pressure is up</div>}
          </div>
        </div>
      </div>
) : <>
      <div className="card">
        <h3>
          Markets
          {pivoting && <span className="chip warn">Pivot at month end: some customer insight will be lost</span>}
        </h3>
        {(
          <SheetTabs
            value={shown} onChange={setShown}
            tabs={SEGMENT_IDS.map((id) => ({ id, label: <>{SEGMENTS[id].short}{s.targetSegment === id && <span className="tab-dot accent" aria-label="target" />}</> }))}
          />
        )}
        <div className="grid-3">
          {segs.map((id) => {
            const meta = SEGMENTS[id]
            const sg = s.segments[id]
            const target = s.targetSegment === id
            return (
              <div key={id} className={`segment ${target ? 'target' : ''}`}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h4>{meta.name}</h4>
                  {target && <span className="chip accent">Target</span>}
                </div>
                <Info label={`${meta.name} details`}>{meta.blurb}</Info>
                <KV k="Demand" v={demandLabel(s, id)} />
                <KV k="Will pay" v={wtpLabel(s, id)} />
                <KV k="Product fit" v={pct(fit(s, id), 0)} />
                <KV k="Churn if sold" v={`${pct(churnRate(s, id))}/mo`} />
                <KV k="Your customers" v={sg.customers} />
                <PriceControl s={s} update={update} seg={id} />
                <div>
                  <div className="kv tiny"><span className="k">What you know</span><span className="v">{Math.round(sg.known)}%</span></div>
                  <Bar value={sg.known} />
                </div>
                {(!target || (id === 'ent' && !enterpriseAllowed(s))) && (
                  <button className="btn sm" disabled={id === 'ent' && !enterpriseAllowed(s)} onClick={() => update((x) => setTarget(x, id))}>
                    {id === 'ent' && !enterpriseAllowed(s) ? 'Needs Sales 4 or a Head of Sales' : `Target ${meta.short}`}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <Info label="How markets work">
        <div className="muted small" style={{ marginTop: 10 }}>
          Each market has its own price per customer per month; changing it also affects customers you already have there. Your own selling and your marketing go to your target market. Sales floors sell to the market you pick for each one (open a sales floor in the office). Customer interviews (Your focus → Talk to customers) reveal demand and price. One market is usually much hotter than the others.
        </div>
        </Info>
      </div>


      </>}
    </div>
  )
}
