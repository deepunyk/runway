import { useState } from 'react'
import { AcquisitionHistory, AcquisitionPanel } from './AcquisitionPanel.tsx'
import { TIER_LABELS, COMPANY_STAGE_LABELS, playerValuation, rankedCompanies } from '../game/ecosystem.ts'
import type { EcosystemCompany, RankingMetric } from '../game/ecosystem.ts'
import { SEGMENTS, TAM } from '../game/data.ts'
import { money, monthLabel, pct } from '../game/format.ts'
import { CATEGORIES } from '../game/startupDesign.ts'
import type { GameState } from '../game/types.ts'
import './Leaderboard.css'

const METRICS: { id: RankingMetric; label: string; rankLabel: string }[] = [
  { id: 'valuation', label: 'Top valuation', rankLabel: 'valuation' }, { id: 'arr', label: 'Top grossing', rankLabel: 'ARR' },
  { id: 'growth', label: 'Fastest growing', rankLabel: 'monthly growth' }, { id: 'totalRaised', label: 'Most funded', rankLabel: 'total raised' },
]
const BADGE_COLORS = ['#4263a6', '#8a4f79', '#28756d', '#916126', '#6556a5', '#a44c5c', '#34748c', '#647334', '#865d43', '#5f6395']
function Monogram({ company, player = false }: { company: Pick<EcosystemCompany, 'name'>; player?: boolean }) {
  let hash = 0
  for (const char of company.name) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
  return <span className="eco-logo" style={{ backgroundColor: player ? '#3b5bdb' : BADGE_COLORS[hash % BADGE_COLORS.length] }} aria-hidden="true">{company.name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
}
export function CompanyIdentity({ s }: { s: GameState }) {
  const value = playerValuation(s)
  return <section className="hud-box eco-identity" aria-label="Your company">
    <div className="eco-name"><Monogram company={{ name: s.companyName }} player /><div><strong>{s.companyName} <span className="eco-you-tag">You</span></strong><div>{s.companyDomain}</div></div></div>
    <p>{s.companyDescription ?? s.productIdea}</p>
    <div className="eco-values"><span>ARR valuation estimate <strong>{money(value.estimate)}</strong></span><span>Last post-money <strong>{value.lastPostMoney === null ? 'Bootstrapped' : money(value.lastPostMoney)}</strong></span></div>
    <AcquisitionHistory s={s} />
    {!!s.notableCustomers?.length && <><p className="eco-caption">Notable customer wins</p><div className="eco-customers">{s.notableCustomers.slice(-4).map(c => <span key={c.name}><b aria-hidden="true">{c.name[0]}</b>{c.name} <small>({SEGMENTS[c.segment].short})</small></span>)}</div></>}
  </section>
}
export function Leaderboard({ s, update }: { s: GameState; update: (fn: (s: GameState) => void) => void }) {
  const [metric, setMetric] = useState<RankingMetric>('valuation')
  const [filter, setFilter] = useState('category')
  const [limit, setLimit] = useState(10)
  const categoryOnly = filter === 'category'
  const [selected, setSelected] = useState<string | null>(null)
  const rows = rankedCompanies(s, metric, categoryOnly).filter(c => c.id === 'player' || filter === 'all' || filter === 'category' || (filter === 'giant' ? c.tier === 'giant' : filter === 'public' ? c.stage === 'public' : c.stage !== 'public'))
  const playerRank = rows.findIndex(c => c.id === 'player') + 1
  const visible = rows.slice(0, limit)
  if (playerRank > limit) visible.push(rows[playerRank - 1])
  const company = rankedCompanies(s, metric).find(c => c.id === selected) ?? s.ecosystem?.companies.find(c => c.id === selected)
  const exact = s.ecosystem?.companies.filter(c => c.status === 'active' && c.category === (s.design?.category ?? 'devtool') && c.audience === (s.design?.audience ?? s.targetSegment)) ?? []
  const value = (c: EcosystemCompany) => metric === 'growth' ? `${pct(c.growth)} / mo` : money(c[metric])
  return <section className="hud-box eco-board" aria-label="Startup leaderboard">
    <div className="eco-board-heading"><h3>Startup leaderboard</h3><span aria-live="polite">You · #{playerRank} of {rows.length} by {METRICS.find(m => m.id === metric)!.rankLabel}</span></div>
    <div className="eco-controls eco-rankings" role="group" aria-label="Rank companies by">{METRICS.map(m => <button className="eco-segment" key={m.id} aria-pressed={metric === m.id} onClick={() => { setMetric(m.id); setLimit(10) }}>{m.label}</button>)}</div>
    <div className="eco-controls eco-filter" role="group" aria-label="Company tier filter">{[['category', 'My category'], ['all', 'All'], ['giant', 'Giants'], ['public', 'Public'], ['private', 'Private startups']].map(([id, label]) => <button key={id} className="eco-segment" aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(10) }}>{label}</button>)}</div>
    <p className="eco-caption">{categoryOnly ? CATEGORIES[s.design?.category ?? 'devtool'].name : filter === 'giant' ? 'Megacaps + your company' : filter === 'public' ? 'Public tech + your company' : filter === 'private' ? 'Private startups' : 'All categories'} · {rows.length} companies · growth is monthly</p>
    <p className="eco-caption">{exact.length} peers sell to your audience, including {exact[0]?.name ?? 'new entrants'}. You share a market of about {TAM[s.design?.audience ?? s.targetSegment].toLocaleString()} potential buyers. Rival moves drive competitive pressure.</p>
    <ol className="eco-list">{visible.map(c => {
      const rank = rows.findIndex(r => r.id === c.id) + 1
      return <li key={c.id} className={c.id === 'player' ? 'eco-player-row' : undefined}>{rank > limit && <div className="eco-gap">…</div>}<button className={`eco-row ${c.id === 'player' ? 'eco-you' : ''}`} onClick={() => setSelected(c.id)} aria-label={`#${rank} ${c.name}, view company`} aria-expanded={selected === c.id}>
        <span className="eco-rank">#{rank}</span><Monogram company={c} player={c.id === 'player'} /><span className="eco-company"><strong>{c.name}{c.id === 'player' ? <span className="eco-you-tag">You</span> : c.id === s.ecosystem?.rivalId ? ' · Rival' : ''}</strong><span>{c.domain}</span><span className="eco-description">{c.description}</span><small className="eco-stage">{c.id === 'player' && ['bedroom', 'garage'].includes(s.stage) ? 'Pre-seed' : c.tier === 'giant' ? 'Megacap' : COMPANY_STAGE_LABELS[c.stage]}</small></span>
        <span className="eco-number"><span className="eco-primary-metric"><strong>{value(c)}</strong><small>{metric === 'arr' ? 'ARR' : metric === 'totalRaised' ? 'Raised' : metric === 'growth' ? 'Growth' : 'Est. value'}</small></span><small>{metric !== 'arr' && `${money(c.arr)} ARR`}</small><small>{metric !== 'growth' && `${pct(c.growth)} / mo`}</small></span>
      </button></li>
    })}</ol>
    {rows.length > limit && <button className="btn eco-more" onClick={() => setLimit(n => n + 10)}>Show more · next {Math.min(10, rows.length - limit)}</button>}
    <p className="eco-caption">Private valuations use ARR × 8–25. Public companies use market values. Revenue is annual; last funding prices are shown separately.</p>
    {company && <section className="eco-detail" aria-label={`${company.name} details`}>
      <div className="eco-board-heading"><h3>{company.name}</h3><button className="btn" onClick={() => setSelected(null)}>Close</button></div>
      <p>{company.domain} · {company.description}</p>
      <dl>{[['Tier', TIER_LABELS[company.tier]], ['Founded', company.founded], ['HQ', company.hq], ['Headcount', company.headcount], ['Lead investor', company.leadInvestor], ['Total raised', money(company.totalRaised)], ['Last round', `${company.lastRound.label} · ${money(company.lastRound.amount)} · ${monthLabel(company.lastRound.month)}`], ['Last post-money', company.lastRound.postMoney ? money(company.lastRound.postMoney) : 'No priced round'], [company.stage === 'public' ? 'Market cap' : 'ARR valuation estimate', money(company.valuation)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {company.id === 'player' && !!s.raised?.length && <><h4>Investors</h4><ul>{[...new Set(s.raised.map(r => r.investor))].map(investor => <li key={investor}>{investor}</li>)}</ul></>}
      {company.id !== 'player' && company.stage !== 'public' && company.status === 'active' && <AcquisitionPanel key={company.id} s={s} company={company} update={update} />}
      {company.id === 'player' && <AcquisitionHistory s={s} />}
      <h4>Recent news</h4><ul>{(s.ecosystem?.news.filter(n => n.companyId === company.id).slice(0, 4) ?? []).map((n, i) => <li key={i}>{monthLabel(n.month)} · {n.text}</li>)}</ul>
      {!s.ecosystem?.news.some(n => n.companyId === company.id) && <p>{company.id === 'player' ? s.report?.highlights.slice(0, 3).join(' ') || 'Your story is just starting.' : 'No recent announcements.'}</p>}
    </section>}
    <h3>Ecosystem wire</h3><ul className="eco-news">{s.ecosystem?.news.slice(0, 10).map((n, i) => <li key={`${n.month}-${i}`}><small>{monthLabel(n.month)}</small><button onClick={() => setSelected(n.companyId)}>{n.text}</button></li>)}</ul>
  </section>
}
