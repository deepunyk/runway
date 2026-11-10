import { addMessage, makeEmployee } from './core.ts'
import { ensureEcosystem, playerValuation } from './ecosystem.ts'
import type { EcosystemCompany } from './ecosystem.ts'
import { money } from './format.ts'
import { freeSeat, hq } from './offices.ts'
import { acquisitionFeature, grantAcquisitionFeature } from './roadmap.ts'
import { clamp, intBetween, rand } from './rng.ts'
import type { GameState, Role, Segment } from './types.ts'

export type DealType = 'acquihire' | 'customers' | 'tech'
export type Payment = 'cash' | 'mixed' | 'stock'
export interface AcquisitionRecord {
  companyId: string
  name: string
  type: DealType
  month: number
  price: number
  cash: number
  stock: number
  staff: number
  feature?: string
  customers: Partial<Record<Segment, number>>
  integrationUntil: number
  cultureRisk: number
}
export interface AcquisitionNegotiation {
  companyId: string
  type: DealType
  payment: Payment
  month: number
  price: number
  status: 'counter' | 'rejected' | 'accepted'
}
export function acquisitionValue(s: GameState) {
  return Math.max(playerValuation(s).estimate, s.seedRound?.postMoney ?? 0)
}
export function acquisitionQuote(c: EcosystemCompany, type: DealType) {
  // Talent-only deals buy a small team, not the entire revenue stream.
  return Math.round(c.valuation * (type === 'acquihire' ? 0.22 : 1) * 1.3)
}
export function acquisitionPayment(price: number, payment: Payment) {
  const cash = payment === 'cash' ? price : payment === 'stock' ? 0 : price * 0.5
  return { cash, stock: price - cash }
}
export function acquisitionEligibility(s: GameState, c: EcosystemCompany, type: DealType, payment: Payment, price = acquisitionQuote(c, type)): string | null {
  if (s.ending) return 'This chapter has ended.'
  if (!['seriesA', 'seriesB', 'growth'].includes(s.stage)) return 'Acquisitions unlock at Series A.'
  if (c.id === 'player' || c.status !== 'active' || c.stage === 'public' || c.tier === 'giant') return 'Choose an active private startup.'
  if (c.valuation >= acquisitionValue(s)) return 'The target must be smaller than your company.'
  if (s.acquisitions?.some(a => a.integrationUntil > s.month)) return 'Finish your current integration first.'
  if (type === 'acquihire' && c.headcount > 20 && c.growth >= 0) return 'Acquihires require a small or struggling startup.'
  if (type === 'tech' && !acquisitionFeature(s, c.category)) return 'You already own the available technology in this category.'
  if (type === 'customers' && (!(s.prices[c.audience] > 0) || c.arr < s.prices[c.audience] * 12)) return 'No transferable customers at your current prices.'
  const { cash, stock } = acquisitionPayment(price, payment)
  if (cash > s.cash) return 'Not enough cash for this offer.'
  if (stock > acquisitionValue(s) * 0.2 || (stock > 0 && s.founderEquity <= 5)) return 'Stock consideration is limited to 20% of your company value.'
  return null
}
/** Seeded, saved negotiations: a rejected bid cannot be rerolled by clicking again. */
export function makeAcquisitionOffer(s: GameState, companyId: string, type: DealType, payment: Payment, acceptCounter = false): string {
  ensureEcosystem(s)
  const c = s.ecosystem!.companies.find(c => c.id === companyId)
  if (!c) return 'Company unavailable.'
  const prior = s.acquisitionNegotiations?.find(n => n.companyId === companyId && s.month - n.month < 6)
  if (prior && (!acceptCounter || prior.status !== 'counter' || prior.type !== type || prior.payment !== payment)) return prior.status === 'counter' ? `Counteroffer: ${money(prior.price)}. Accept it or wait six months.` : 'Negotiations are closed for six months.'
  if (acceptCounter && !prior) return 'No current counteroffer.'
  const price = prior?.price ?? acquisitionQuote(c, type)
  const error = acquisitionEligibility(s, c, type, payment, price)
  if (error) return error
  let negotiation = prior
  if (!negotiation) {
    const roll = rand(s.ecosystem!)
    negotiation = { companyId, type, payment, month: s.month, price, status: roll < 0.18 ? 'rejected' : roll < 0.45 ? 'counter' : 'accepted' }
    ;(s.acquisitionNegotiations ??= []).push(negotiation)
    if (negotiation.status === 'rejected') return `${c.name} rejected the offer.`
    if (negotiation.status === 'counter') {
      negotiation.price = Math.round(price * 1.18)
      return `${c.name} counters at ${money(negotiation.price)}. Review the price before accepting.`
    }
  }
  const paid = acquisitionPayment(price, payment)
  s.cash -= paid.cash
  s.founderEquity *= acquisitionValue(s) / (acquisitionValue(s) + paid.stock)
  const oldStaff = s.team.length + 1
  const record: AcquisitionRecord = { companyId, name: c.name, type, month: s.month, price, ...paid, staff: 0, customers: {}, integrationUntil: s.month + 6, cultureRisk: 0.12 }
  if (type === 'acquihire') {
    record.staff = intBetween(s.ecosystem!, 2, Math.min(6, Math.max(2, c.headcount)))
    const roles: Role[] = c.category === 'salesmkt' ? ['sales', 'sales', 'eng'] : c.category === 'hrfin' || c.category === 'collab' ? ['eng', 'support', 'eng'] : ['eng', 'eng', 'support']
    for (let i = 0; i < record.staff; i++) {
      const employee = makeEmployee(s, roles[i % roles.length], 'junior', 0, hq(s).id)
      employee.alumniOf = c.name
      s.team.push(employee)
      // Use existing desks only; office expansion keeps its normal cost.
      for (const office of s.offices) {
        const seat = freeSeat(s, office.id, employee.role)
        if (seat) { employee.officeId = office.id; employee.roomId = seat.id; break }
      }
    }
    record.cultureRisk = clamp(0.12 + record.staff / oldStaff * 0.25, 0.12, 0.5)
    record.integrationUntil = s.month + (record.staff / oldStaff > 0.3 ? 6 : 3)
  } else if (type === 'customers') {
    const count = Math.floor(c.arr / 12 / s.prices[c.audience])
    s.segments[c.audience].customers += count
    record.customers[c.audience] = count
  } else record.feature = grantAcquisitionFeature(s, c.category) ?? undefined
  if (price > acquisitionQuote(c, type) * 1.1 || price > acquisitionValue(s) * 0.15) s.boardConfidence = Math.max(0, s.boardConfidence - 8)
  ;(s.acquisitions ??= []).push(record)
  negotiation.status = 'accepted'
  c.status = 'acquired'
  if (s.ecosystem!.rivalId === c.id) {
    const peers = s.ecosystem!.companies.filter(peer => peer.status === 'active' && peer.category === c.category && peer.stage !== 'public').sort((a, b) => a.valuation - b.valuation || a.id.localeCompare(b.id))
    const replacement = peers[0] ?? s.ecosystem!.companies.find(peer => peer.status === 'active' && peer.stage !== 'public')
    if (replacement) {
      s.ecosystem!.rivalId = replacement.id
      s.competitor.name = replacement.name
      s.competitor.focus = replacement.audience
      s.competitor.funded = replacement.totalRaised > 0
      delete s.rivalPlan
      for (const message of s.inbox) if (message.eventId === 'rival_move' && !message.resolved) {
        message.resolved = 'acquired'
        message.result = 'The acquisition cancelled this rival move.'
      }
      s.ecosystem!.news.unshift({ month: s.month, companyId: replacement.id, text: `${replacement.name} emerges as your next direct competitor.` })
    }
  }
  const text = `${s.companyName} acquires ${c.name} for ${money(price)}.`
  s.ecosystem!.news.unshift({ month: s.month, companyId: c.id, text })
  s.ecosystem!.news = s.ecosystem!.news.slice(0, 100)
  s.log.push({ month: s.month, text })
  addMessage(s, { from: 'Corporate development', role: 'Acquisition closed', tone: 'good', subject: text,
    body: `${record.staff ? `${record.staff} employees join; arrange desks and budget for salaries. ` : ''}${record.feature ? `Technology unlocked: ${record.feature}. ` : ''}${type === 'customers' ? 'Customers transferred at your current prices, with retention risk for six months. ' : ''}Integration may affect morale through month ${record.integrationUntil}. Cash paid: ${money(paid.cash)}; stock issued: ${money(paid.stock)}.` })
  return text
}
/** Additional churn applies only to the acquired cohort, never the whole customer base. */
export function acquisitionTick(s: GameState, highlights: string[]) {
  for (const deal of s.acquisitions ?? []) {
    if (s.month > deal.integrationUntil || s.month <= deal.month) continue
    if (rand(s.ecosystem!) < deal.cultureRisk) {
      for (const e of s.team) e.morale = Math.max(0, e.morale - 3)
      highlights.push(`${deal.name} integration: culture friction reduced team morale by 3.`)
    }
    for (const seg of ['smb', 'mid', 'ent'] as const) {
      const remaining = Math.min(deal.customers[seg] ?? 0, s.segments[seg].customers)
      const lost = Math.min(remaining, Math.ceil(remaining * (0.02 + rand(s.ecosystem!) * 0.025)))
      s.segments[seg].customers -= lost
      deal.customers[seg] = remaining - lost
      if (lost) highlights.push(`${deal.name} integration: ${lost} ${seg} customers left.`)
    }
  }
}

