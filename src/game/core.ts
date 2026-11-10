import { itemMonthly, skillMultiplier } from './skills.ts'
import { roadmapEffects } from './roadmap.ts'
import { scenarioEffects } from './scenarios.ts'
import { FIRST_NAMES, LAST_INITIALS, SALARY, SEGMENTS, STAGES, SUPPORT_LOAD } from './data.ts'
import { rivalEffect } from './rival.ts'
import { between, chance, clamp, pick } from './rng.ts'
import { CITIES, founderTime, hasRoom, headOf, hq, officeById, roleMultiplier } from './offices.ts'
import { policyAdd, policyMult, policyOutput } from './policies.ts'
import type { Employee, EndingId, GameState, Message, Role, Segment, Seniority, TraitId } from './types.ts'

export const SEGMENT_IDS: Segment[] = ['smb', 'mid', 'ent']

export function newId(s: GameState, prefix = 'id'): string {
  s.nextId += 1
  return `${prefix}${s.nextId}`
}

export function addMessage(s: GameState, m: Omit<Message, 'id' | 'month' | 'read'>): Message {
  const msg: Message = { ...m, id: newId(s, 'm'), month: s.month, read: false }
  s.inbox.unshift(msg)
  if (s.inbox.length > 120) s.inbox = s.inbox.filter((x, i) => i < 80 || (x.choices && !x.resolved))
  return msg
}

export function logDecision(s: GameState, text: string) {
  s.log.push({ month: s.month, text })
}

export function hasMod(s: GameState, id: string): boolean {
  return s.modifiers.some((m) => m.id === id && s.month < m.until)
}

export function addMod(s: GameState, id: string, label: string, months: number) {
  s.modifiers = s.modifiers.filter((m) => m.id !== id)
  s.modifiers.push({ id, label, until: s.month + months })
}

export function totalCustomers(s: GameState): number {
  return SEGMENT_IDS.reduce((n, id) => n + s.segments[id].customers, 0)
}

export function mrr(s: GameState): number {
  return SEGMENT_IDS.reduce((n, id) => n + (s.segments[id].customers + Math.min(s.segments[id].customers * 0.18, s.flags[`dealPremium_${id}`] ?? 0)) * s.prices[id] * roadmapEffects(s, id).revenue, 0) + s.contractMrr
}

export function founderSalary(s: GameState): number {
  return STAGES[s.stage].founderSalary
}

export function payroll(s: GameState): number {
  return s.team.reduce((n, e) => n + e.salary, 0) + founderSalary(s)
}

export function overhead(s: GameState): number {
  // Policy hooks: per-person cost (remote-first, office-first) and the whole bill (frugal).
  const perHead = 700 + policyAdd(s, 'overheadPerHead')
  // Before you pay yourself a salary, your own rent and food come out of the company's cash.
  const living = founderSalary(s) === 0 ? 800 * CITIES[s.homeCity].living : 0
  // Balance: tools and internet at home; the rent-free family garage adds a little; a real office costs real money.
  const base = s.stage === 'bedroom' ? 200 : hq(s)?.garage ? 600 : 1_500
  return (base + living + perHead * s.team.length + s.offices.reduce((n, o) => n + o.rent, 0) + s.extraOverhead + itemMonthly(s)) * policyMult(s, 'overhead') + scenarioEffects(s).costs
}

export function monthlyCosts(s: GameState): number {
  return payroll(s) + overhead(s) + s.marketing
}

export function burn(s: GameState): number {
  return monthlyCosts(s) - mrr(s)
}

export function runwayMonths(s: GameState): number {
  const b = burn(s)
  if (b <= 0) return Infinity
  return Math.max(0, s.cash / b)
}

export function avgMorale(s: GameState): number {
  if (s.team.length === 0) return 70
  return s.team.reduce((n, e) => n + e.morale, 0) / s.team.length
}

export function moraleFactor(morale: number): number {
  return 0.55 + 0.45 * (morale / 100)
}

export function ramp(e: Employee): number {
  return e.monthsIn === 0 ? 0.5 : e.monthsIn === 1 ? 0.8 : 1
}

/** One person's output this month, before tech debt. */
export function output(s: GameState, e: Employee): number {
  let skill = e.skill
  if (e.seniority === 'junior' && s.team.some((m) => m.trait === 'mentor' && m.id !== e.id && m.role === e.role)) skill += 0.2
  if (e.trait === 'flaky' && s.flags[`flaky_${e.id}`] === s.month) skill *= 0.35
  if (e.trait === 'tenx' && s.team.length > 6) skill *= 0.85
  if (hasMod(s, `rest_${e.id}`)) skill *= 0.4
  if (e.rival && s.team.some((m) => m.id === e.rival)) skill *= 0.88
  // Policy hook: remote-first, sales-led and wellbeing change output by role.
  return skill * moraleFactor(e.morale) * ramp(e) * roleMultiplier(s, e) * policyOutput(s, e.role)
}

export function founderOutput(s: GameState, kind: 'build' | 'sell'): number {
  const power = skillMultiplier(s, kind === 'build' ? 'engineering' : 'sales')
  const focus = kind === 'build' ? s.founderFocus === 'build' : s.founderFocus === 'sell'
  const distracted = hasMod(s, 'founder_distracted') ? 0.5 : 1
  const idle = s.founderFocus === 'freelance' ? 0.05 : kind === 'sell' ? 0.15 : 0.2
  return (focus ? power : power * idle) * distracted * (founderTime(s).free / 100)
}

export function debtDrag(s: GameState): number {
  return 1 - s.debt / 200
}

export function engCapacity(s: GameState): number {
  const team = s.team.filter((e) => e.role === 'eng').reduce((n, e) => n + output(s, e), 0)
  return (team + founderOutput(s, 'build')) * debtDrag(s)
}

/** Current engineering plan, shared by the monthly simulation and its preview. */
export function productWork(s: GameState) {
  const cap = engCapacity(s)
  const share = hasMod(s, 'rewrite') ? 0 : ({ ship: 0.85, balanced: 0.55, refactor: 0.15 })[s.engFocus]
  const perfectionists = s.team.filter(e => e.trait === 'perfectionist' && e.role === 'eng').length
  let beforePolicy = cap * share * 4.2 * Math.max(0, 1 - s.product / 115) * Math.pow(0.92, perfectionists)
  if (hasMod(s, 'diverted')) beforePolicy *= 0.5
  const withPolicy = beforePolicy * policyMult(s, 'product')
  const roadmapLoss = withPolicy * (1 - roadmapEffects(s).product)
  return { cap, share, perfectionists, beforePolicy, roadmapLoss, gain: withPolicy - roadmapLoss }
}

export function freelancePay(s: GameState): number {
  return Math.round((3_500 + 3_000 * Math.max(skillMultiplier(s, 'engineering'), skillMultiplier(s, 'sales'))) * (founderTime(s).free / 100) / 100) * 100
}

export function fit(s: GameState, seg: Segment): number {
  const base = s.product / 100
  const insight = 0.55 + 0.45 * (s.insight / 100)
  const quality = 1 - s.debt / 160
  let req = 1
  if (seg === 'ent') req = (s.product < 55 ? 0.35 : 1) * (s.flags.soc2 ? 1.35 : 0.8)
  if (seg === 'mid' && s.product < 35) req = 0.6
  // Balance: nobody pays for a mock-up. Fit ramps up from nothing at 5% product to full at a 20% prototype,
  // so the first paying customer comes after a few months of building (about month 4-8), not month 2.
  const prototype = clamp((s.product - 5) / 15, 0, 1)
  return clamp(Math.pow(base * insight * quality, 0.7) * req * prototype * roadmapEffects(s, seg).fit, 0, 1.3)
}

/** What this market will actually pay: the hidden willingness to pay, after policies (open source lowers it). */
export function effectiveWtp(s: GameState, seg: Segment): number {
  return s.segments[seg].wtp * policyMult(s, 'wtp')
}

export function priceFactor(s: GameState, seg: Segment): number {
  return clamp(1.5 - s.prices[seg] / effectiveWtp(s, seg), 0.03, 1.25)
}

export function supportCapacity(s: GameState): number {
  const founderHelp = 25 + (hasMod(s, 'support_contractor') ? 60 : 0) + (hasMod(s, 'founder_support') ? 40 : 0)
  return (founderHelp + s.team.filter((e) => e.role === 'support').reduce((n, e) => n + output(s, e) * 80, 0)) * (headOf(s, 'support') ? 1.2 : 1) * roadmapEffects(s).capacity
}

/** Support work, in small-business-customer units: bigger customers need more help. */
export function supportLoad(s: GameState): number {
  // Policy hook (customer obsession) plus roadmap and scenario effects on support work.
  return SEGMENT_IDS.reduce((n, id) => n + s.segments[id].customers * SUPPORT_LOAD[id] * roadmapEffects(s, id).support * scenarioEffects(s, id).support, 0) * policyMult(s, 'supportLoad')
}

export function rivalPressure(s: GameState, seg: Segment): number {
  let p = s.competitor.strength * (s.competitor.focus === seg ? 1 : 0.3)
  p += rivalEffect(s, 'pressure', seg)
  if (hasMod(s, 'matched_price')) p *= 0.5
  if (hasMod(s, 'price_war')) p *= 1.3
  if (hasMod(s, 'spinout')) p *= 1.15
  return p
}

export interface ChurnParts {
  base: number
  debt: number
  product: number
  rival: number
  support: number
  price: number
  outage: number
  roadmap: number
}

export function churnParts(s: GameState, seg: Segment): ChurnParts {
  const load = supportLoad(s) / Math.max(1, supportCapacity(s))
  return {
    base: SEGMENTS[seg].churn * policyMult(s, 'churn') * roadmapEffects(s, seg).churn * scenarioEffects(s, seg).churn, // policy: customer obsession; roadmap features
    roadmap: roadmapEffects(s, seg).churnSwing,
    debt: (s.debt / 100) * 0.05 * (hasRoom(s, 'server') ? 0.75 : 1),
    product: Math.max(0, 1 - s.product / 100) * 0.025,
    rival: (rivalPressure(s, seg) / 100) * 0.02 + rivalEffect(s, 'churn', seg),
    support: load > 1 ? Math.min(0.06, (load - 1) * 0.05) : 0,
    price: Math.max(0, s.prices[seg] / effectiveWtp(s, seg) - 1) * 0.12,
    outage: hasMod(s, 'outage_fallout') ? 0.03 : 0,
  }
}

export function churnRate(s: GameState, seg: Segment): number {
  const p = churnParts(s, seg)
  return clamp(p.base + p.debt + p.product + p.rival + p.support + p.price + p.outage + p.roadmap, 0.003, 0.5)
}

export function mrrAt(s: GameState, monthsAgo: number): number {
  const h = s.history
  if (h.length === 0) return mrr(s)
  const idx = Math.max(0, h.length - 1 - monthsAgo)
  return h[idx].mrr
}

/** Average month-over-month MRR growth over the last few months. */
export function growthRate(s: GameState, months = 3): number {
  const now = mrr(s)
  const then = Math.max(1_000, mrrAt(s, months))
  if (now <= 0) return -1
  return Math.pow(Math.max(now, 1) / then, 1 / months) - 1
}

export function valuation(s: GameState): number {
  const arr = mrr(s) * 12
  const g = growthRate(s, 6)
  const multiple = clamp(4 + g * 80, 2, 25) * (0.7 + 0.3 * (s.product / 100)) * (1 - s.debt / 300)
  return Math.round(arr * multiple)
}

export function makeEmployee(s: GameState, role: Role, seniority: Seniority, quality = 0, officeId = s.offices[0]?.id ?? ''): Employee {
  const traits: TraitId[] = ['tenx', 'mentor', 'flaky', 'loyal', 'ambitious', 'perfectionist', 'hustler']
  const trait = chance(s, 0.55) ? pick(s, traits) : null
  let skill = (seniority === 'senior' ? between(s, 1.05, 1.5) : between(s, 0.6, 1.0)) + quality
  if (trait === 'tenx') skill += 0.35
  if (trait === 'flaky') skill += 0.15
  if (trait === 'hustler' || trait === 'ambitious') skill += 0.1
  const base = SALARY[role][seniority]
  const cityMult = CITIES[officeById(s, officeId)?.city ?? s.homeCity].salary
  // Policy hook: frugal and equity-heavy comp lower salary offers.
  const salary = Math.round((base * cityMult * between(s, 0.9, 1.15) * (0.75 + skill * 0.25) * policyMult(s, 'salary')) / 100) * 100
  return {
    id: newId(s, 'e'),
    name: `${pick(s, FIRST_NAMES)} ${pick(s, LAST_INITIALS)}.`,
    role,
    seniority,
    skill: Math.round(skill * 100) / 100,
    salary,
    morale: Math.round(between(s, 62, 80)),
    trait,
    monthsIn: 0,
    officeId,
    roomId: null,
  }
}

export function endGame(s: GameState, id: EndingId, valuationOverride?: number) {
  const titles: Record<EndingId, [string, string]> = {
    bankrupt: ['Out of runway', 'The bank account hit zero. You sent the last all-hands email and turned off the servers.'],
    acquired: ['Acquired', 'You signed the deal. Your company becomes a product line inside a bigger one.'],
    acquihire: ['Acqui-hired', 'The product is shut down, but the team lands jobs at the acquirer.'],
    fired: ['Replaced as CEO', 'The board lost confidence and brought in a "seasoned operator". You keep your shares, not your company.'],
    hotSeriesA: ['Hot Series A', 'Investors competed for your round. You are now officially a rocket ship.'],
    seriesA: ['Series A raised', 'You raised a solid Series A. The next chapter begins.'],
    lifestyle: ['Lifestyle business', 'Not venture scale, but a real business that pays its bills.'],
    zombie: ['Zombie startup', 'Still alive, not growing, and not fundable. It happens to most startups.'],
    ipo: ['IPO', 'You rang the bell. The company is public, and your shares are now worth real money.'],
    woundDown: ['Wound down', 'You closed the company on your own terms, paid everyone, and returned what was left.'],
  }
  let value = valuationOverride ?? valuation(s)
  if (id === 'bankrupt') value = 0
  if (id === 'lifestyle') value = Math.round(mrr(s) * 12 * 2.5)
  if (id === 'zombie') value = Math.round(mrr(s) * 12 * 1)
  if (id === 'woundDown') value = Math.max(0, Math.round(s.cash))
  const founderValue = Math.round(value * (s.founderEquity / 100) * (id === 'fired' ? 0.6 : 1))
  const [title, summary] = titles[id]
  s.ending = {
    id,
    title,
    summary,
    valuation: value,
    founderValue,
    score: Math.round(founderValue / 1000),
    month: s.month,
  }
}
