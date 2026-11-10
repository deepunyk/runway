import { designProduct, designScenario, validDesign } from './startupDesign.ts'
import type { GameState, Segment } from './types.ts'

export interface Scenario {
  blurb: string
  differences: string[]
  demand?: Partial<Record<Segment, number>>
  price?: Partial<Record<Segment, number>>
  earlyEnterprise?: number
  wom?: number
  support?: number
  interest?: number
  /** How long the investor bonus lasts (default 12 months). */
  interestMonths?: number
  rivalMonth?: number
  // ----- used by designed startups (startupDesign.ts) -----
  /** Starting target market; it also starts better known and priced near willingness to pay. */
  target?: Segment
  /** Lead volume in every market, for the whole run. */
  leads?: number
  /** Base churn in every market. */
  churn?: number
  /** Leads from the founder's own selling. */
  founderSell?: number
  /** Cost of a marketing lead. */
  marketingCost?: number
  /** Added to every engineer's morale target. */
  engMorale?: number
  /** Monthly running cost per customer (compute). */
  customerCost?: Partial<Record<Segment, number>>
  /** Mid-market and enterprise conversion until the company has SOC 2. */
  needsSoc2?: number
  /** Conversion while the product is below a level. */
  earlyProduct?: { below: number; conversion: number }
  /** Added to the rival's starting strength. */
  rivalStrength?: number
}
/** Keys deliberately match PRODUCT_IDEAS and career saves. */
export const SCENARIOS: Record<string, Scenario> = {
  'an AI copilot for customer support teams': {
    blurb: 'Investors want in, but competitors are moving quickly.',
    differences: ['Investor interest target starts 12 points higher for the first year.', 'Your rival raises money in month 4.', 'Mid-market demand starts 20% higher.'],
    interest: 12, rivalMonth: 4, demand: { mid: 1.2 },
  },
  'usage-based billing for API companies': {
    blurb: 'Growing software companies need billing that keeps up.',
    differences: ['Mid-market demand starts 40% higher.', 'Mid-market prices and willingness to pay start 20% higher.', 'Small-business demand starts 20% lower.'],
    demand: { mid: 1.4, smb: 0.8 }, price: { mid: 1.2 },
  },
  'a security compliance autopilot': {
    blurb: 'Large companies pay well, but take time to buy.',
    differences: ['Enterprise demand starts 50% higher.', 'Enterprise prices and willingness to pay start 30% higher.', 'Enterprise lead volume is 45% lower in the first year.'],
    demand: { ent: 1.5 }, price: { ent: 1.3 }, earlyEnterprise: 0.55,
  },
  'observability for background jobs': {
    blurb: 'Developers tell their friends, but watch every dollar.',
    differences: ['Word of mouth is 60% stronger.', 'Prices and willingness to pay start 25% lower in every market.'],
    wom: 1.6, price: { smb: 0.75, mid: 0.75, ent: 0.75 },
  },
  'a no-code internal tools builder': {
    blurb: 'Small teams want to build their own tools and need help getting started.',
    differences: ['Small-business demand starts 40% higher.', 'Customer support work is 25% higher.'],
    demand: { smb: 1.4 }, support: 1.25,
  },
  'contract management for legal teams': {
    blurb: 'Legal teams have budget, but buying takes patience.',
    differences: ['Enterprise demand starts 35% higher.', 'Enterprise prices and willingness to pay start 25% higher.', 'Enterprise lead volume is 30% lower in the first year.'],
    demand: { ent: 1.35 }, price: { ent: 1.25 }, earlyEnterprise: 0.7,
  },
  'a developer onboarding platform': {
    blurb: 'Growing engineering teams want new hires to become productive sooner.',
    differences: ['Mid-market demand starts 35% higher.', 'Word of mouth is 25% stronger.', 'Small-business willingness to pay and prices start 20% lower.'],
    demand: { mid: 1.35 }, wom: 1.25, price: { smb: 0.8 },
  },
  'feature flags with built-in experiments': {
    blurb: 'Product teams pay for safer releases, in a crowded market.',
    differences: ['Mid-market prices and willingness to pay start 25% higher.', 'Word of mouth is 30% stronger.', 'Your rival raises money in month 6.'],
    price: { mid: 1.25 }, wom: 1.3, rivalMonth: 6,
  },
}

/** Designed companies use their combination's rules; older ones use their product-idea sentence. */
export function scenarioOf(s: GameState): Scenario | undefined {
  return designScenario(s.design) ?? SCENARIOS[s.productIdea]
}

/** The product without the "sold by..." part, for sentences that mention it mid-flow. */
export function productName(s: GameState): string {
  return validDesign(s.design) ? designProduct(s.design) : s.productIdea
}

/** Startup changes are idempotent. Old saves stay neutral until explicitly applied. */
export function applyScenario(s: GameState) {
  if (s.scenarioApplied) return
  const scenario = scenarioOf(s)
  if (!scenario) return
  s.scenarioApplied = true
  for (const seg of ['smb', 'mid', 'ent'] as const) {
    s.segments[seg].demand *= scenario.demand?.[seg] ?? 1
    const price = scenario.price?.[seg] ?? 1
    s.segments[seg].wtp = Math.round(s.segments[seg].wtp * price)
    s.prices[seg] = Math.round(s.prices[seg] * price)
  }
  if (scenario.rivalMonth) s.flags.rivalFundMonth = scenario.rivalMonth
  if (scenario.rivalStrength) s.competitor.strength += scenario.rivalStrength
  if (scenario.target) {
    const seg = s.segments[scenario.target]
    s.targetSegment = scenario.target
    seg.known = Math.min(100, seg.known + 30)
    // Two significant digits, a little under what these buyers will pay.
    const raw = seg.wtp * 0.8
    const step = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 1)
    s.prices[scenario.target] = Math.round(raw / step) * step
  }
}

/** Read-only formula hooks: previews never change state or the seeded RNG. */
export function scenarioEffects(s: GameState, seg: Segment = s.targetSegment) {
  const scenario = s.scenarioApplied ? scenarioOf(s) : undefined
  const early = scenario?.earlyProduct
  const soc2 = scenario?.needsSoc2 !== undefined && seg !== 'smb' && !s.flags.soc2 ? scenario.needsSoc2 : 1
  let costs = 0
  if (scenario?.customerCost) {
    for (const id of ['smb', 'mid', 'ent'] as const) costs += s.segments[id].customers * (scenario.customerCost[id] ?? 0)
    // The GPU bill event can cut this for good.
    if (s.flags.computeTuned) costs *= 0.7
  }
  return {
    leads: (scenario?.leads ?? 1) * (seg === 'ent' && s.month < 12 ? scenario?.earlyEnterprise ?? 1 : 1),
    wom: scenario?.wom ?? 1,
    support: scenario?.support ?? 1,
    interest: s.month < (scenario?.interestMonths ?? 12) ? scenario?.interest ?? 0 : 0,
    conversion: soc2 * (early && s.product < early.below ? early.conversion : 1),
    churn: scenario?.churn ?? 1,
    founderSell: scenario?.founderSell ?? 1,
    marketingCost: scenario?.marketingCost ?? 1,
    engMorale: scenario?.engMorale ?? 0,
    costs: Math.round(costs),
  }
}
