// Company policies: permanent trade-offs the player picks when the team first reaches
// 5, 10, 20 and 40 people. Chosen ids live in `GameState.policies`; the formulas in
// core.ts, sim.ts, offices.ts and events.ts read them through the helpers below.
import { addMessage } from './core.ts'
import { rand } from './rng.ts'
import type { EventDef } from './events.ts'
import type { GameState, Role } from './types.ts'

export type PolicyId =
  | 'remote_first' | 'office_first' | 'sales_led' | 'product_led' | 'open_source' | 'frugal' | 'wellbeing'
  | 'equity_comp' | 'ship_weekly' | 'quality_bar' | 'customer_obsession' | 'move_fast' | 'security_first'

/** Multipliers (1 = no effect). Several active policies multiply together. */
export interface PolicyMults {
  /** Overhead (office and tools), whole bill. */
  overhead?: number
  /** Salary of new offers (candidates). */
  salary?: number
  /** Output of everyone / of one role. */
  output?: number
  engOutput?: number
  salesOutput?: number
  /** Monthly product progress from engineering. */
  product?: number
  /** Tech debt created by feature work. */
  debt?: number
  /** Word-of-mouth leads. */
  wom?: number
  /** Conversion per market. */
  convSmb?: number
  convMid?: number
  convEnt?: number
  /** What customers are willing to pay (price ceiling). */
  wtp?: number
  /** Base churn. */
  churn?: number
  /** Support work per customer. */
  supportLoad?: number
  /** Chance that an unhappy employee quits. */
  quit?: number
  /** Founder time spent managing teams without a head. */
  manage?: number
  /** Event weights. */
  burnout?: number
  outage?: number
}

/** Flat bonuses (0 = no effect). Several active policies add up. */
export interface PolicyAdds {
  /** Overhead per person per month ($). */
  overheadPerHead?: number
  /** Monthly morale target, everyone / engineers only. */
  morale?: number
  engMorale?: number
  /** Employer brand points. */
  brand?: number
  /** Extra candidates per office each month. */
  candidates?: number
  /** Reputation target. */
  reputation?: number
}

export interface PolicyDef {
  id: PolicyId
  name: string
  blurb: string
  /** Plain-language effects, shown on the offer and in the Team panel. */
  effects: string[]
  /** Policies that can't be combined with this one. */
  excludes?: PolicyId[]
  mult?: PolicyMults
  add?: PolicyAdds
  /** One-off effect when the policy is adopted. */
  onAdopt?(s: GameState): void
}

export const POLICIES: PolicyDef[] = [
  {
    id: 'remote_first', name: 'Remote-first',
    blurb: 'Hire the best person anywhere, not the best person within commuting distance.',
    effects: ['+1 candidate per office each month', 'Overhead $400 instead of $600 per person', 'Engineering output -5%', 'Managing teams without a head takes 20% more of your time', 'Employer brand +3'],
    excludes: ['office_first'],
    mult: { engOutput: 0.95, manage: 1.2 },
    add: { candidates: 1, overheadPerHead: -200, brand: 3 },
  },
  {
    id: 'office_first', name: 'Office-first culture',
    blurb: 'Everyone in the office, lunch together, whiteboards everywhere.',
    effects: ['Morale +4', 'Overhead +$250 per person', 'Employer brand +2'],
    excludes: ['remote_first'],
    add: { morale: 4, overheadPerHead: 250, brand: 2 },
  },
  {
    id: 'sales_led', name: 'Sales-led',
    blurb: 'Sales sets the roadmap. Whatever closes the deal ships next.',
    effects: ['Sales output +15%', 'Engineer morale -4', 'Tech debt grows 15% faster (promises to customers)'],
    excludes: ['product_led'],
    mult: { salesOutput: 1.15, debt: 1.15 },
    add: { engMorale: -4 },
  },
  {
    id: 'product_led', name: 'Product-led growth',
    blurb: 'Free trials and self-serve signup; the product sells itself.',
    effects: ['Word of mouth +40%', 'Small-business conversion +10%', 'Enterprise conversion -15%'],
    excludes: ['sales_led'],
    mult: { wom: 1.4, convSmb: 1.1, convEnt: 0.85 },
  },
  {
    id: 'open_source', name: 'Open source core',
    blurb: 'Give the core away; charge for hosting and the enterprise bits.',
    effects: ['Word of mouth x2', 'Reputation +8', 'Customers will pay 15% less (price ceiling -15%)', 'Employer brand +4'],
    mult: { wom: 2, wtp: 0.85 },
    add: { reputation: 8, brand: 4 },
  },
  {
    id: 'frugal', name: 'Frugal',
    blurb: 'Every dollar is runway. Used chairs, economy flights, no swag.',
    effects: ['Overhead -20%', 'New salary offers -5%', 'Employer brand -6'],
    excludes: ['office_first'],
    mult: { overhead: 0.8, salary: 0.95 },
    add: { brand: -6 },
  },
  {
    id: 'wellbeing', name: 'Unlimited PTO and wellbeing',
    blurb: 'Rest is part of the job. People actually take their vacations.',
    effects: ['Burnout much rarer', 'Morale +3', 'Output -3%', 'Employer brand +3'],
    mult: { burnout: 0.4, output: 0.97 },
    add: { morale: 3, brand: 3 },
  },
  {
    id: 'equity_comp', name: 'Equity-heavy comp',
    blurb: 'Pay a little less cash and a lot more ownership.',
    effects: ['Salaries -10% (current team and new offers)', 'Your equity -2% once', 'Unhappy people are 40% less likely to quit', 'Employer brand +2'],
    mult: { salary: 0.9, quit: 0.6 },
    add: { brand: 2 },
    onAdopt(s) {
      s.founderEquity = Math.max(0, s.founderEquity - 2)
      for (const e of s.team) e.salary = Math.round((e.salary * 0.9) / 100) * 100
    },
  },
  {
    id: 'ship_weekly', name: 'Ship weekly',
    blurb: 'A release every Friday, no matter what.',
    effects: ['Product progress +10%', 'Tech debt grows 20% faster'],
    excludes: ['quality_bar'],
    mult: { product: 1.1, debt: 1.2 },
  },
  {
    id: 'quality_bar', name: 'High quality bar',
    blurb: 'Design reviews, tests and code review before anything ships.',
    effects: ['Tech debt grows 30% slower', 'Product progress -10%'],
    excludes: ['ship_weekly', 'move_fast'],
    mult: { debt: 0.7, product: 0.9 },
  },
  {
    id: 'customer_obsession', name: 'Customer obsession',
    blurb: 'Everyone, including engineers, takes support shifts and calls customers.',
    effects: ['Base churn -20%', 'Support load +15%'],
    mult: { churn: 0.8, supportLoad: 1.15 },
  },
  {
    id: 'move_fast', name: 'Move fast and break things',
    blurb: 'Speed beats polish. Fix it in production.',
    effects: ['Product progress +12%', 'Tech debt grows 25% faster', 'Outages more likely', 'Enterprise conversion -10%'],
    excludes: ['security_first', 'quality_bar'],
    mult: { product: 1.12, debt: 1.25, outage: 1.5, convEnt: 0.9 },
  },
  {
    id: 'security_first', name: 'Security first',
    blurb: 'Threat models, audits and least privilege from day one.',
    effects: ['SOC 2 included (no audit bill)', 'Enterprise conversion +15%', 'Product progress -8%'],
    excludes: ['move_fast'],
    mult: { convEnt: 1.15, product: 0.92 },
    onAdopt(s) {
      s.flags.soc2 = 1
    },
  },
]

export const MILESTONES = [5, 10, 20, 40]

export const policyDef = (id: string) => POLICIES.find((p) => p.id === id)

export function activePolicies(s: GameState): PolicyDef[] {
  return (s.policies ?? []).map(policyDef).filter((p): p is PolicyDef => !!p)
}

export function hasPolicy(s: GameState, id: PolicyId): boolean {
  return (s.policies ?? []).includes(id)
}

/** Product of one multiplier over all active policies (1 when none apply). */
export function policyMult(s: GameState, key: keyof PolicyMults): number {
  if (!s.policies?.length) return 1
  return activePolicies(s).reduce((n, p) => n * (p.mult?.[key] ?? 1), 1)
}

/** Sum of one flat bonus over all active policies (0 when none apply). */
export function policyAdd(s: GameState, key: keyof PolicyAdds): number {
  if (!s.policies?.length) return 0
  return activePolicies(s).reduce((n, p) => n + (p.add?.[key] ?? 0), 0)
}

/** Output multiplier for one person's role. */
export function policyOutput(s: GameState, role: Role): number {
  if (!s.policies?.length) return 1
  return policyMult(s, 'output') * (role === 'eng' ? policyMult(s, 'engOutput') : role === 'sales' ? policyMult(s, 'salesOutput') : 1)
}

/** Employer-brand lines for active policies that move it. */
export function policyBrand(s: GameState): [string, number][] {
  return activePolicies(s).filter((p) => p.add?.brand).map((p) => [`Policy: ${p.name}`, p.add!.brand!])
}

/** Headcount as the game shows it: the team plus the founder. */
export const headcount = (s: GameState) => s.team.length + 1

/** Policies that could still be adopted: not chosen and not ruled out by a chosen one. */
export function availablePolicies(s: GameState): PolicyDef[] {
  const chosen = activePolicies(s)
  return POLICIES.filter((p) => !hasPolicy(s, p.id) && !chosen.some((c) => c.excludes?.includes(p.id) || p.excludes?.includes(c.id)))
}

/** Draws up to `n` distinct policies to offer, with the game's seeded RNG. */
export function policyOffer(s: GameState, n = 3): PolicyDef[] {
  const pool = availablePolicies(s)
  const out: PolicyDef[] = []
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand(s) * pool.length), 1)[0])
  return out
}

/** Next milestone not yet offered, or null. */
export function nextMilestone(s: GameState): number | null {
  return MILESTONES.find((m) => m > (s.flags.policyMilestone ?? 0)) ?? null
}

const pendingOffer = (s: GameState) => s.inbox.some((m) => m.eventId === 'policy' && m.choices && !m.resolved)

/** Called once a month from advanceMonth: offers policies when a headcount milestone is first reached. */
export function policyTick(s: GameState) {
  if (s.ending || pendingOffer(s)) return
  const m = nextMilestone(s)
  if (m === null || headcount(s) < m) return
  s.flags.policyMilestone = m
  POLICY_EVENT.fire(s)
}

export const POLICY_EVENT: EventDef = {
  id: 'policy',
  weight: () => 0,
  fire(s) {
    const offer = policyOffer(s)
    if (offer.length === 0) return
    const n = s.flags.policyMilestone ?? headcount(s)
    const params: Record<string, string | number> = { milestone: n }
    offer.forEach((p, i) => (params[`p${i}`] = p.id))
    addMessage(s, {
      from: 'Your leadership team', role: 'Company policy', tone: 'info',
      subject: `${n} people: how do we want to work?`,
      body: `${s.companyName} has grown to ${headcount(s)} people. What worked around one table needs to be written down now. Pick one policy to adopt; it is permanent and shapes everything that follows.\n\n${offer.map((p) => `${p.name}: ${p.blurb}`).join('\n')}`,
      eventId: 'policy', params,
      choices: [
        ...offer.map((p) => ({ id: p.id, label: p.name, hint: p.effects.join('; ') })),
        { id: 'none', label: 'Keep things as they are', hint: 'No policy this time' },
      ],
    })
  },
  resolve(s, choice) {
    const p = policyDef(choice)
    if (!p || hasPolicy(s, p.id)) return 'You decide not to change how the company works, for now.'
    s.policies = [...(s.policies ?? []), p.id]
    p.onAdopt?.(s)
    return `${p.name} is now company policy. ${p.blurb}`
  },
}
