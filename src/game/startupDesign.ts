import { pick } from './rng.ts'
import type { RngHolder } from './rng.ts'
import type { Scenario } from './scenarios.ts'
import type { Segment, StartupAudience, StartupCategory, StartupDesign, StartupMotion } from './types.ts'

/** One of the three choices. `rules` are merged into a single Scenario for the combination. */
interface Part {
  name: string
  /** One short line shown under the choice row. */
  tagline: string
  differences: string[]
  rules: Partial<Scenario>
}

const ALL: Record<Segment, number> = { smb: 1, mid: 1, ent: 1 }
const all = (x: number): Record<Segment, number> => ({ smb: x, mid: x, ent: x })

export const CATEGORIES: Record<StartupCategory, Part & { products: Record<StartupAudience, string> }> = {
  devtool: {
    name: 'Developer tool',
    tagline: 'Developers tell their friends, but watch every dollar.',
    products: { smb: 'an error-tracking tool', mid: 'a build pipeline platform', ent: 'an internal developer platform' },
    differences: [
      'Word of mouth is 60% stronger: developers tell their friends.',
      'Buyers pay 10% less in every market. Your engineers are happier working on it.',
    ],
    rules: { wom: 1.6, price: all(0.9), engMorale: 6 },
  },
  ai: {
    name: 'AI product',
    tagline: 'Investors want in, copycats move fast, and every customer costs compute.',
    products: { smb: 'an AI support assistant', mid: 'an AI analytics copilot', ent: 'an AI knowledge assistant' },
    differences: [
      'Lead volume is 10% higher and investors are 12 points more interested for the first 18 months, but your rival raises money in month 4 and starts stronger.',
      'Every customer costs compute each month: about $8 per small business, $45 mid-market, $250 enterprise. Expect a GPU bill shock.',
    ],
    rules: { interest: 12, interestMonths: 18, rivalMonth: 4, rivalStrength: 6, leads: 1.1, customerCost: { smb: 8, mid: 45, ent: 250 } },
  },
  security: {
    name: 'Security & compliance',
    tagline: 'Big companies pay a lot, buy slowly, and want to see your SOC 2.',
    products: { smb: 'a security checklist tool', mid: 'a compliance autopilot', ent: 'a security audit platform' },
    differences: [
      'Enterprise pays 30% more and mid-market 15% more, but sales are slow: 25% fewer leads in every market.',
      'Until you get SOC 2, mid-market and enterprise deals close 30% less often. The SOC 2 offer comes early, and customers will audit you.',
    ],
    rules: { price: { mid: 1.15, ent: 1.3 }, leads: 0.75, needsSoc2: 0.7 },
  },
  salesmkt: {
    name: 'Sales & marketing tool',
    tagline: 'A huge market that everyone else is selling into too.',
    products: { smb: 'an email outreach tool', mid: 'a sales pipeline assistant', ent: 'a revenue forecasting suite' },
    differences: [
      'A big market: demand is 5% higher everywhere.',
      'It is crowded: customers leave 50% more often and your rival starts stronger.',
    ],
    rules: { demand: all(1.05), churn: 1.5, rivalStrength: 8 },
  },
  hrfin: {
    name: 'HR & finance',
    tagline: 'Hard to sell, harder to rip out. Regulators keep you busy.',
    products: { smb: 'a payroll and expenses app', mid: 'an HR and payroll platform', ent: 'a finance close suite' },
    differences: [
      'Customers rarely switch: they leave 40% less often.',
      'Leads are 15% fewer in every market, and new regulations will push work onto your roadmap.',
    ],
    rules: { churn: 0.6, leads: 0.85 },
  },
  collab: {
    name: 'Collaboration',
    tagline: 'Spreads from team to team, at a few dollars a seat.',
    products: { smb: 'a shared team notebook', mid: 'a project workspace', ent: 'a company knowledge hub' },
    differences: [
      'It spreads inside teams: word of mouth is twice as strong.',
      'Cheap per seat: buyers pay 10% less in every market.',
    ],
    rules: { wom: 2, price: all(0.9) },
  },
}

const audience = (seg: Segment, name: string, forWhom: string, tagline: string): Part & { forWhom: string } => ({
  name,
  forWhom,
  tagline,
  differences: [
    `You start out selling to ${forWhom}: demand there is 30% higher (10% lower elsewhere), you already know these buyers, and your price starts near what they will pay.`,
    seg === 'smb' ? 'Quick buying decisions bring 30% more leads in every market.' : seg === 'ent' ? 'Long procurement cycles mean 5% fewer leads in every market.' : 'A balance of buyer volume and deal size, with normal lead volume.',
  ],
  rules: { target: seg, demand: { ...all(0.9), [seg]: 1.3 }, leads: seg === 'smb' ? 1.3 : seg === 'ent' ? 0.95 : 1 },
})

export const AUDIENCES: Record<StartupAudience, Part & { forWhom: string }> = {
  smb: audience('smb', 'Small businesses', 'small businesses', 'Lots of buyers, quick decisions, small budgets.'),
  mid: audience('mid', 'Mid-market', 'mid-size companies', 'Fewer buyers with real budgets. They expect a solid product.'),
  ent: audience('ent', 'Enterprise', 'enterprises', 'Few, slow, demanding buyers who pay a lot and rarely leave.'),
}

export const MOTIONS: Record<StartupMotion, Part & { sold: string }> = {
  selfserve: {
    name: 'Self-serve',
    sold: 'sold self-serve',
    tagline: 'Customers sign up on their own. The product has to sell itself.',
    differences: [
      'Lead volume is 25% higher, marketing leads cost 40% less and word of mouth is 20% stronger.',
      'Support work is 30% higher, and deals close 30% less often until the product reaches 40.',
    ],
    rules: { marketingCost: 0.6, wom: 1.2, support: 1.3, leads: 1.25, earlyProduct: { below: 40, conversion: 0.7 } },
  },
  sales: {
    name: 'Sales-led',
    sold: 'sold by a sales team',
    tagline: 'Fewer, bigger deals, closed in person. Slower to get going.',
    differences: [
      'Deals are 30% bigger and customers leave 15% less often, but there are 30% fewer leads.',
      'Your own selling brings in 60% more leads.',
    ],
    rules: { price: all(1.3), churn: 0.85, leads: 0.7, founderSell: 1.6 },
  },
}

export const CATEGORY_IDS = Object.keys(CATEGORIES) as StartupCategory[]
export const AUDIENCE_IDS = Object.keys(AUDIENCES) as StartupAudience[]
export const MOTION_IDS = Object.keys(MOTIONS) as StartupMotion[]

export function allDesigns(): StartupDesign[] {
  return CATEGORY_IDS.flatMap((category) => AUDIENCE_IDS.flatMap((audience) => MOTION_IDS.map((motion) => ({ category, audience, motion }))))
}

export function randomDesign(holder: RngHolder): StartupDesign {
  return { category: pick(holder, CATEGORY_IDS), audience: pick(holder, AUDIENCE_IDS), motion: pick(holder, MOTION_IDS) }
}

/** Guards against hand-edited or imported saves. */
export function validDesign(d: StartupDesign | null | undefined): d is StartupDesign {
  return !!d && CATEGORY_IDS.includes(d.category) && AUDIENCE_IDS.includes(d.audience) && MOTION_IDS.includes(d.motion)
}

/** "an AI knowledge assistant for enterprises" */
export function designProduct(d: StartupDesign): string {
  return `${CATEGORIES[d.category].products[d.audience]} for ${AUDIENCES[d.audience].forWhom}`
}

/** The full pitch stored as productIdea: "an AI knowledge assistant for enterprises, sold by a sales team". */
export function designPitch(d: StartupDesign): string {
  return `${designProduct(d)}, ${MOTIONS[d.motion].sold}`
}

function merge(parts: Partial<Scenario>[]): Partial<Scenario> {
  const out: Partial<Scenario> = {}
  const mult = (a: number | undefined, b: number | undefined) => (a === undefined && b === undefined ? undefined : (a ?? 1) * (b ?? 1))
  const bySeg = (a?: Partial<Record<Segment, number>>, b?: Partial<Record<Segment, number>>) => {
    if (!a && !b) return undefined
    const r = { ...ALL }
    for (const seg of ['smb', 'mid', 'ent'] as const) r[seg] = (a?.[seg] ?? 1) * (b?.[seg] ?? 1)
    return r
  }
  for (const p of parts) {
    out.demand = bySeg(out.demand, p.demand)
    out.price = bySeg(out.price, p.price)
    for (const k of ['wom', 'support', 'leads', 'churn', 'founderSell', 'marketingCost'] as const) out[k] = mult(out[k], p[k])
    for (const k of ['interest', 'engMorale', 'rivalStrength'] as const) if (p[k] !== undefined) out[k] = (out[k] ?? 0) + p[k]
    for (const k of ['interestMonths', 'rivalMonth', 'needsSoc2', 'target'] as const) if (p[k] !== undefined) (out as Record<string, unknown>)[k] = p[k]
    if (p.customerCost) out.customerCost = p.customerCost
    if (p.earlyProduct) out.earlyProduct = p.earlyProduct
  }
  return out
}

const cache = new Map<string, Scenario>()

/** The rule changes for one combination, in the same shape as the older per-idea scenarios. */
export function designScenario(d: StartupDesign | null | undefined): Scenario | undefined {
  if (!validDesign(d)) return undefined
  const key = `${d.category}|${d.audience}|${d.motion}`
  let scenario = cache.get(key)
  if (!scenario) {
    const parts = [CATEGORIES[d.category], AUDIENCES[d.audience], MOTIONS[d.motion]]
    scenario = {
      ...merge(parts.map((p) => p.rules)),
      blurb: `${CATEGORIES[d.category].tagline} ${MOTIONS[d.motion].tagline}`,
      differences: parts.flatMap((p) => p.differences),
    }
    cache.set(key, scenario)
  }
  return scenario
}
