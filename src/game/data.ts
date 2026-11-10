import type { Role, Segment, Seniority, Stage, TraitId } from './types.ts'

export const START_YEAR = 2027

export interface StageDef {
  name: string
  chapter: number
  /** The next round you can raise from this stage, or null when the next step is going public. */
  next: Stage | null
  nextRaise: string
  /** MRR investors want before they'll fund the next round. */
  gateMrr: number
  founderSalary: number
  /** Employer brand bonus: funded companies attract better people. */
  brand: number
  goal: string
}

export const STAGE_ORDER: Stage[] = ['bedroom', 'garage', 'seed', 'seriesA', 'seriesB', 'growth']

export const STAGES: Record<Stage, StageDef> = {
  bedroom: { name: 'Bedroom', chapter: 1, next: 'seed', nextRaise: 'Seed round', gateMrr: 0, founderSalary: 0, brand: -10, goal: 'Build a prototype on your own, win your first paying customers, then make your first hire.' },
  garage: { name: 'Garage', chapter: 2, next: 'seed', nextRaise: 'Seed round', gateMrr: 0, founderSalary: 0, brand: 0, goal: 'Grow a small team in the garage and raise a seed round.' },
  seed: { name: 'Seed', chapter: 3, next: 'seriesA', nextRaise: 'Series A', gateMrr: 30_000, founderSalary: 9_000, brand: 10, goal: 'Find product-market fit: reach $30k MRR to raise a Series A.' },
  seriesA: { name: 'Series A', chapter: 4, next: 'seriesB', nextRaise: 'Series B', gateMrr: 150_000, founderSalary: 15_000, brand: 20, goal: 'Build a sales machine: reach $150k MRR to raise a Series B.' },
  seriesB: { name: 'Series B', chapter: 5, next: 'growth', nextRaise: 'Growth round', gateMrr: 500_000, founderSalary: 20_000, brand: 28, goal: 'Scale across markets and cities: reach $500k MRR for a growth round.' },
  growth: { name: 'Growth', chapter: 6, next: null, nextRaise: 'IPO', gateMrr: 1_500_000, founderSalary: 25_000, brand: 34, goal: 'Reach $1.5M MRR and take the company public.' },
}

/** Rough number of potential customers in each market (before the run's hidden demand). */
export const TAM: Record<Segment, number> = { smb: 30_000, mid: 5_000, ent: 700 }
/** How much support each customer needs compared with a small business. */
export const SUPPORT_LOAD: Record<Segment, number> = { smb: 1, mid: 2.5, ent: 6 }

/** Fictional firms and the partners who lead the player's rounds. */
export const INVESTORS: Record<Stage, [string, string]> = {
  bedroom: ['Northgate Ventures · Elian Voss', 'Brightwave Capital · Mara Ellery'],
  garage: ['Northgate Ventures · Elian Voss', 'Brightwave Capital · Mara Ellery'],
  seed: ['Cairnwell Partners · Tessa Arden', 'Coppervale Ventures · Niko Farrow'],
  seriesA: ['Windmere Growth · Lena Corven', 'Ashgrove Capital · Dorian Vale'],
  seriesB: ['Alderpoint Equity · Mira Fenwick', 'Stoneharbor Growth · Soren Bellamy'],
  growth: ['Brackenridge Securities · Anya Wren', 'Westhaven Advisory · Ellis Calder'],
}

export const SEGMENTS: Record<Segment, {
  name: string
  short: string
  blurb: string
  leadVolume: number
  conversion: number
  churn: number
  wtpRange: [number, number]
  leadCost: number
}> = {
  smb: {
    name: 'Small businesses',
    short: 'SMB',
    blurb: 'Lots of buyers, quick decisions, small budgets, and they churn easily.',
    leadVolume: 1.6,
    conversion: 0.3,
    churn: 0.05,
    wtpRange: [60, 180],
    leadCost: 120,
  },
  mid: {
    name: 'Mid-market',
    short: 'Mid',
    blurb: 'Fewer buyers, real budgets, they expect a solid product.',
    leadVolume: 0.75,
    conversion: 0.16,
    churn: 0.025,
    wtpRange: [400, 1100],
    leadCost: 450,
  },
  ent: {
    name: 'Enterprise',
    short: 'Ent',
    blurb: 'Few, slow, demanding buyers who pay a lot and rarely leave. They need a mature product.',
    leadVolume: 0.18,
    conversion: 0.11,
    churn: 0.012,
    wtpRange: [2500, 6000],
    leadCost: 1800,
  },
}

export const ROLE_LABEL: Record<Role, string> = {
  eng: 'Engineer',
  sales: 'Account exec',
  support: 'Support',
}

export const SALARY: Record<Role, Record<Seniority, number>> = {
  eng: { junior: 7_000, senior: 13_000 },
  sales: { junior: 6_000, senior: 11_000 },
  support: { junior: 4_500, senior: 7_000 },
}

export const TRAITS: Record<TraitId, { name: string; blurb: string }> = {
  tenx: { name: '10x', blurb: 'Very productive. Gets grumpy as the team grows.' },
  mentor: { name: 'Mentor', blurb: 'Makes every junior on the team better.' },
  flaky: { name: 'Flaky', blurb: 'Brilliant some months, absent others.' },
  loyal: { name: 'Loyal', blurb: 'Will not be poached, and morale rarely drops low.' },
  ambitious: { name: 'Ambitious', blurb: 'Works hard, but loses patience if the company stalls.' },
  perfectionist: { name: 'Perfectionist', blurb: 'Writes clean code slowly. Less tech debt, fewer features.' },
  hustler: { name: 'Hustler', blurb: 'Pushes hard; great output, burns out under pressure.' },
}

export const FIRST_NAMES = [
  'Aarav', 'Priya', 'Maya', 'Leo', 'Sofia', 'Kenji', 'Amara', 'Diego', 'Noor', 'Ethan', 'Zara', 'Ravi',
  'Chloe', 'Mateo', 'Ananya', 'Felix', 'Hana', 'Omar', 'Ines', 'Sam', 'Lin', 'Kofi', 'Elena', 'Arjun',
  'Yuki', 'Tariq', 'Grace', 'Nikhil', 'Freya', 'Jonah', 'Meera', 'Lucas', 'Aisha', 'Theo', 'Rosa', 'Dev',
]

export const LAST_INITIALS = 'ABCDEFGHJKLMNPRSTVWZ'.split('')

export const PRODUCT_IDEAS = [
  'an AI copilot for customer support teams',
  'usage-based billing for API companies',
  'a security compliance autopilot',
  'observability for background jobs',
  'a no-code internal tools builder',
  'contract management for legal teams',
  'a developer onboarding platform',
  'feature flags with built-in experiments',
]

export const NAME_PARTS = {
  a: ['Ping', 'Stack', 'Flow', 'Loop', 'Signal', 'Bright', 'Nimbus', 'Hatch', 'Quill', 'Orbit', 'Tidal', 'Kite'],
  b: ['ly', 'wise', 'base', 'works', 'hq', 'labs', 'desk', 'io', 'grid', 'path'],
}

export const RIVAL_NAMES = ['Veylora', 'Norlune', 'Avenro', 'Kelvara', 'Tervora', 'Orliven']

export const ACQUIRERS = ['Alderwick Systems', 'Cairnfield Software', 'Wrenford Technologies', 'Redhaven Group']

export const TOP_VC = INVESTORS.garage[0]
export const ANGEL_VC = INVESTORS.garage[1]
