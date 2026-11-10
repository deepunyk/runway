import { useState } from 'react'
import { acquisitionEligibility, acquisitionPayment, acquisitionQuote, acquisitionValue, makeAcquisitionOffer } from '../game/acquisitions.ts'
import type { DealType, Payment } from '../game/acquisitions.ts'
import type { EcosystemCompany } from '../game/ecosystem.ts'
import { money, monthLabel } from '../game/format.ts'
import { FEATURES, acquisitionFeature } from '../game/roadmap.ts'
import type { GameState } from '../game/types.ts'

type Update = (fn: (s: GameState) => void) => void
export function AcquisitionPanel({ s, company, update }: { s: GameState; company: EcosystemCompany; update: Update }) {
  const [type, setType] = useState<DealType>('customers')
  const [payment, setPayment] = useState<Payment>('cash')
  const prior = s.acquisitionNegotiations?.find(n => n.companyId === company.id && s.month - n.month < 6)
  const counter = prior?.status === 'counter' && prior.type === type && prior.payment === payment
  const price = counter ? prior.price : acquisitionQuote(company, type)
  const paid = acquisitionPayment(price, payment)
  const error = acquisitionEligibility(s, company, type, payment, price)
  const closed = prior && !counter
  const feature = acquisitionFeature(s, company.category)
  const founderAfter = s.founderEquity * acquisitionValue(s) / (acquisitionValue(s) + paid.stock)
  return <section className="eco-acquisition" aria-label="Make acquisition offer">
    <h4>Acquire this startup</h4>
    <label>Deal <select value={type} onChange={e => { setType(e.target.value as DealType) }}>
      <option value="acquihire">Acquihire · 2–6 employees</option><option value="customers">Customer buy</option><option value="tech">Technology buy</option>
    </select></label>
    <label>Payment <select value={payment} onChange={e => { setPayment(e.target.value as Payment) }}>
      <option value="cash">Cash</option><option value="mixed">50% cash / 50% stock</option><option value="stock">Stock</option>
    </select></label>
    <p>{type === 'acquihire' ? 'Buy a small team at 22% of the whole-company price. Their salaries join your payroll; arrange desks after closing.' : type === 'customers' ? `Transfer about ${Math.floor(company.arr / 12 / s.prices[company.audience]).toLocaleString()} ${company.audience} customers at your prices. Extra churn of 2–4.5% a month for six months.` : `Unlock ${feature?.name ?? 'no available feature'} immediately, with no build time.`}</p>
    <p><strong>{counter ? 'Counteroffer' : 'Offer'}: {money(price)}</strong> · Cash {money(paid.cash)} · Stock {money(paid.stock)}<br />Founder stake: {s.founderEquity.toFixed(1)}% → {Number.isFinite(founderAfter) ? founderAfter.toFixed(1) : '—'}%</p>
    <p>Integration can reduce morale for 3–6 months. Overpaying costs board confidence. Offers may be accepted, countered, or rejected; negotiations lock for six months.</p>
    <button className="btn" disabled={!!error || !!closed} onClick={() => update(draft => { makeAcquisitionOffer(draft, company.id, type, payment, !!counter) })}>{counter ? 'Accept counteroffer' : 'Make offer'}</button>
    <p role="status">{error || (counter ? `Seller countered at ${money(prior.price)}. Review and accept to close.` : closed ? prior.status === 'rejected' ? 'Seller rejected your offer. Try again after six months.' : 'Negotiations closed; try again after six months.' : '')}</p>
  </section>
}
export function AcquisitionHistory({ s }: { s: GameState }) {
  if (!s.acquisitions?.length) return null
  return <section className="eco-acquisition"><h4>Acquisitions</h4><ul>{s.acquisitions.map(a => <li key={a.companyId}>
    <strong>{a.name}</strong> · {monthLabel(a.month)} · {money(a.price)} · {a.type === 'acquihire' ? `${a.staff} employees` : a.type === 'tech' ? FEATURES.find(f => f.id === a.feature)?.name : 'Customer portfolio'}
    {s.month < a.integrationUntil && ` · Integrating through ${monthLabel(a.integrationUntil)}`}
  </li>)}</ul></section>
}
