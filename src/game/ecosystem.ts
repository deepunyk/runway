import { addMessage, growthRate, mrr } from './core.ts'
import { INVESTORS, SEGMENTS, START_YEAR } from './data.ts'
import { money } from './format.ts'
import { CITIES } from './offices.ts'
import { between, clamp, intBetween, pick, rand } from './rng.ts'
import { CATEGORY_IDS, CATEGORIES, designProduct } from './startupDesign.ts'
import type { GameState, Segment, StartupCategory } from './types.ts'

export type CompanyTier = 'giant' | 'public' | 'unicorn' | 'growth' | 'early'
export const TIER_SIZES = { giant: 12, public: 20, unicorn: 25, growth: 30, early: 30 } as const
export const TIER_LABELS = { giant: 'Megacap', public: 'Public tech', unicorn: 'Late-stage unicorn', growth: 'Growth', early: 'Seed / Series A' }
export type CompanyStage = 'seed' | 'seriesA' | 'seriesB' | 'growth' | 'public'
export interface EcosystemCompany {
  tier: CompanyTier
  id: string
  name: string
  domain: string
  description: string
  category: StartupCategory
  audience: Segment
  founded: number
  hq: string
  stage: CompanyStage
  totalRaised: number
  lastRound: { label: string; amount: number; postMoney: number; month: number }
  valuation: number
  arr: number
  /** Monthly revenue growth, like the player's growth metric. */
  growth: number
  headcount: number
  leadInvestor: string
  status: 'active' | 'acquired' | 'closed'
}
export interface EcosystemNews { month: number; companyId: string; text: string }
export interface Ecosystem {
  version?: number
  rng: number
  nextId: number
  rivalId: string
  companies: EcosystemCompany[]
  news: EcosystemNews[]
  ranks: Record<string, number>
  passed: string[]
  ahead?: Partial<Record<RankingMetric, string[]>>
}
export interface NotableCustomer { name: string; segment: Segment; won: number }
export const CUSTOMER_NAMES = ['Halberd Logistics', 'Marlowe Freight', 'Alderwick Health', 'Cairnfield Retail', 'Bracken Engineering', 'Wrenford Foods', 'Larkspur Manufacturing', 'Redhaven Travel']
const ROOTS = ['Lumora', 'Velmora', 'Talvora', 'Nerova', 'Caldora', 'Orynth', 'Merovia', 'Fennora', 'Veldara', 'Arlune']
const SUFFIXES = ['', ' Works', ' Cloud', ' Studio', ' Grove', ' Labs', ' Network', ' Systems']
const NAME_PARTS = ['quill', 'beam', 'nest', 'loom', 'path', 'wave', 'leaf', 'spark', 'bridge', 'crest']
// Cosmetic identities use a stable hash, never the gameplay or ecosystem RNG streams.
function identityHash(text: string) {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return hash >>> 0
}
const PRODUCT_ANGLES: Record<StartupCategory, string[]> = {
  devtool: ['Error tracking', 'Preview environments', 'Build caching', 'API contract testing', 'Feature flag management', 'Database migration reviews', 'On-call incident triage', 'Dependency update automation', 'Cloud cost monitoring', 'Test failure diagnosis', 'Developer onboarding', 'Release orchestration'],
  ai: ['AI support triage', 'Meeting summaries', 'Document extraction', 'Natural-language analytics', 'AI knowledge search', 'Product catalog enrichment', 'Support quality scoring', 'Demand forecasting', 'Contract clause analysis', 'AI translation workflows', 'Invoice data capture', 'AI research briefs'],
  security: ['SOC 2 evidence automation', 'Phishing simulation', 'Access reviews', 'Vendor risk questionnaires', 'Cloud configuration audits', 'Employee security training', 'Secrets detection', 'Endpoint compliance checks', 'Incident response playbooks', 'Data retention policies', 'Identity threat monitoring', 'Software supply chain scanning'],
  salesmkt: ['Sales call coaching', 'Lead enrichment', 'Revenue forecasting', 'Email campaign testing', 'Partner pipeline tracking', 'Customer expansion signals', 'Marketing attribution', 'Deal room analytics', 'Territory planning', 'Outbound sequence automation', 'Website conversion analysis', 'Sales proposal workflows'],
  hrfin: ['Payroll reconciliation', 'Expense policy checks', 'Employee onboarding', 'Monthly close automation', 'Cash flow forecasting', 'Benefits enrollment', 'Headcount planning', 'Invoice approval workflows', 'Compensation benchmarking', 'Time-off planning', 'Purchase order tracking', 'Revenue recognition'],
  collab: ['Async project updates', 'Shared decision logs', 'Team knowledge search', 'Cross-team planning', 'Meeting action tracking', 'Client approval workspaces', 'Internal handbook publishing', 'Design feedback collection', 'Resource scheduling', 'Team goal tracking', 'Document review workflows', 'Shift handover notes'],
}
const PRODUCT_AUDIENCES: Record<Segment, string[]> = {
  smb: ['startups', 'small businesses', 'independent teams', 'growing agencies'],
  mid: ['mid-size companies', 'multi-office teams', 'regional businesses', 'scaling organizations'],
  ent: ['enterprises', 'global organizations', 'large distributed teams', 'regulated corporations'],
}
function companyDescription(s: GameState, c: Pick<EcosystemCompany, 'id' | 'category' | 'audience'>) {
  const used = new Set(s.ecosystem!.companies.filter(peer => peer.status === 'active' && peer.id !== c.id).map(peer => peer.description))
  used.add(s.companyDescription ?? s.productIdea)
  const angles = PRODUCT_ANGLES[c.category]
  const audiences = PRODUCT_AUDIENCES[c.audience]
  const combinations = angles.length * audiences.length
  const start = identityHash(`${s.ecosystem!.rng}:${c.id}`) % combinations
  for (let offset = 0; offset < combinations; offset++) {
    const index = (start + offset) % combinations
    const description = `${angles[index % angles.length]} for ${audiences[Math.floor(index / angles.length)]}`
    if (!used.has(description)) return description
  }
  // Stable identity variations keep descriptions distinct as the world expands.
  return `${angles[start % angles.length]} for ${audiences[0]} · ${c.id}`
}
const STAGES: CompanyStage[] = ['seed', 'seriesA', 'seriesB', 'growth', 'public']
export const COMPANY_STAGE_LABELS = { seed: 'Seed', seriesA: 'Series A', seriesB: 'Series B', growth: 'Growth', public: 'Public' }
const ARR = [150_000, 1_500_000, 6_000_000, 25_000_000, 100_000_000]
const ROUND = [2_000_000, 10_000_000, 35_000_000, 100_000_000, 250_000_000]
export const companyDomain = (name: string) => {
  const stem = name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'newventure'
  return `${stem}${stem.endsWith('hq') ? '' : 'hq'}.io`
}
export const revenueMultiple = (growth: number, stage: string) => clamp(8 + Math.max(0, growth) * 150 + (stage === 'seed' ? 2 : 0), 8, 25)
export function playerValuation(s: GameState) {
  return { lastPostMoney: s.seedRound?.postMoney ?? null, estimate: Math.round(mrr(s) * 12 * revenueMultiple(growthRate(s), s.stage)) }
}
function news(s: GameState, c: EcosystemCompany, text: string) {
  s.ecosystem!.news.unshift({ month: s.month, companyId: c.id, text })
  s.ecosystem!.news = s.ecosystem!.news.slice(0, 100)
}
// Fictional household names: sector, annual revenue, market cap, employees.
const GIANTS: [string, StartupCategory, string, number, number, number][] = [
  ['Googol', 'salesmkt', 'Search and advertising across the globe', 300e9, 2e12, 180_000],
  ['Metta', 'collab', 'Social networks and virtual worlds', 130e9, 1.2e12, 75_000],
  ['Spaceward', 'devtool', 'Reusable rockets and satellite connectivity', 15e9, 300e9, 14_000],
  ['Cloudazon', 'devtool', 'Cloud infrastructure and online commerce', 400e9, 2e12, 1_500_000],
  ['Pear', 'collab', 'Phones, personal computers and connected services', 380e9, 3e12, 160_000],
  ['Nvidium', 'ai', 'Accelerators and parallel computing platforms', 100e9, 2.5e12, 30_000],
  ['Salesforge', 'salesmkt', 'Enterprise CRM and customer platforms', 35e9, 300e9, 70_000],
  ['Netflicks', 'collab', 'Streaming films and original entertainment', 40e9, 320e9, 14_000],
  ['Ubar', 'hrfin', 'Ride hailing and delivery logistics', 40e9, 300e9, 32_000],
  ['Payfriend', 'hrfin', 'Global payments and merchant services', 30e9, 300e9, 28_000],
  ['Synthetica', 'ai', 'Frontier models and AI research', 10e9, 350e9, 10_000],
  ['Macrohard', 'security', 'Enterprise software, cloud and operating systems', 240e9, 3e12, 220_000],
]
function makeGiant(s: GameState, index: number): EcosystemCompany {
  const [name, category, description, arr, valuation, headcount] = GIANTS[index]
  const c = makeCompany(s, false, 'public')
  return { ...c, name, category, description, domain: companyDomain(name), tier: 'giant', arr, valuation, headcount,
    growth: 0.003, founded: 1980 + index * 3, totalRaised: 0,
    lastRound: { label: 'Public market', amount: 0, postMoney: valuation, month: s.month }, leadInvestor: 'Public shareholders' }
}
function fillWorld(s: GameState) {
  const e = s.ecosystem!
  for (let i = e.companies.filter(c => c.tier === 'giant').length; i < TIER_SIZES.giant; i++) e.companies.push(makeGiant(s, i))
  for (const tier of ['early', 'growth', 'unicorn', 'public'] as const) {
    while (e.companies.filter(c => c.status === 'active' && c.tier === tier).length < TIER_SIZES[tier]) e.companies.push(makeCompany(s, false, tier))
  }
}
function makeCompany(s: GameState, newborn = false, tier: CompanyTier = 'early'): EcosystemCompany {
  const e = s.ecosystem!
  const id = e.nextId++
  const root = ROOTS[id % ROOTS.length]
  const name = id % 3 === 0
    ? `${root.slice(0, -1)}${NAME_PARTS[Math.floor(id / ROOTS.length) % NAME_PARTS.length]}${id >= 300 ? ` ${Math.floor(id / 300) + 1}` : ''}`
    : `${root}${SUFFIXES[Math.floor(id / ROOTS.length) % SUFFIXES.length]}${id >= 80 ? ` ${Math.floor(id / 80) + 1}` : ''}`
  const category = CATEGORY_IDS[id % CATEGORY_IDS.length]
  const audience = (['smb', 'mid', 'ent'] as const)[Math.floor(id / 6) % 3]
  const level = newborn ? 0 : tier === 'public' ? 4 : tier === 'unicorn' ? 3 : tier === 'growth' ? 2 : pick(e, [0, 1])
  const stage = STAGES[level]
  const growth = between(e, -0.015, level === 4 ? 0.035 : 0.11)
  const arr = Math.round((tier === 'public' ? 1e9 : tier === 'unicorn' ? 150e6 : tier === 'growth' ? 12e6 : ARR[level]) * between(e, tier === 'public' ? 0.25 : 0.6, tier === 'public' ? 10 : 1.8))
  const valuation = Math.round(clamp(arr * revenueMultiple(growth, stage), tier === 'public' ? 2e9 : tier === 'unicorn' ? 1e9 : 0, tier === 'public' ? 200e9 : Infinity))
  const amount = Math.round(Math.min(ROUND[level] * between(e, 0.7, 1.3), valuation * 0.3))
  return {
    tier, id: `eco-${id}`, name, domain: `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}.${pick(e, ['com', 'io', 'ai', 'co'])}`,
    category, audience, description: companyDescription(s, { id: `eco-${id}`, category, audience }),
    founded: START_YEAR + Math.floor(((s.calendarOffset ?? 0) + s.month) / 12) - (newborn ? 0 : intBetween(e, level + 1, level + 4)),
    hq: pick(e, [...Object.values(CITIES).map(c => c.name), 'Seattle', 'Berlin', 'Toronto']), stage,
    totalRaised: amount * (level + 1), lastRound: { label: COMPANY_STAGE_LABELS[stage], amount, postMoney: valuation, month: s.month },
    valuation, arr, growth, headcount: Math.max(3, Math.round(arr / between(e, 150_000, 250_000))),
    leadInvestor: pick(e, INVESTORS[stage === 'public' ? 'growth' : stage]), status: 'active',
  }
}
/** A separate saved stream keeps narrative evolution from changing gameplay rolls. */
export function ensureEcosystem(s: GameState) {
  s.companyDomain ??= companyDomain(s.companyName)
  s.companyDescription ??= s.design ? designProduct(s.design) : s.productIdea
  s.notableCustomers ??= []
  if (s.ecosystem) {
    if (s.ecosystem.version !== 2) {
      for (const c of s.ecosystem.companies) c.tier ??= c.stage === 'public' ? 'public' : c.valuation >= 1e9 ? 'unicorn' : c.stage === 'seriesB' || c.stage === 'growth' ? 'growth' : 'early'
      fillWorld(s)
      s.ecosystem.version = 2
    }
    for (const c of s.ecosystem.companies) {
      if (c.description === designProduct({ category: c.category, audience: c.audience, motion: 'sales' })) {
        c.description = companyDescription(s, c)
      }
    }
    return
  }
  s.ecosystem = { version: 2, rng: s.rng ^ 0x45ad132, nextId: 0, rivalId: 'eco-0', companies: [], news: [], ranks: {}, passed: [] }
  s.ecosystem.companies.push(makeCompany(s))
  const rival = s.ecosystem.companies[0]
  rival.name = s.competitor.name
  rival.domain = companyDomain(rival.name)
  rival.category = s.design?.category ?? 'devtool'
  rival.audience = s.competitor.focus
  rival.description = companyDescription(s, rival)
  rival.stage = 'seed'
  rival.arr = Math.round(between(s.ecosystem, 100_000, 400_000))
  rival.valuation = Math.round(rival.arr * revenueMultiple(rival.growth, rival.stage))
  rival.headcount = Math.max(3, Math.round(rival.arr / 180_000))
  rival.totalRaised = s.competitor.funded ? 2_000_000 : 0
  rival.lastRound = { label: s.competitor.funded ? 'Seed' : 'Bootstrapped', amount: rival.totalRaised, postMoney: s.competitor.funded ? rival.valuation : 0, month: s.month }
  news(s, rival, `${rival.name} expands ${CATEGORIES[rival.category].name.toLowerCase()} for ${SEGMENTS[rival.audience].name.toLowerCase()}.`)
  fillWorld(s)
  s.ecosystem.ahead = {}
  for (const metric of ['arr', 'valuation'] as const) {
    const rows = rankedCompanies(s, metric, true)
    const index = rows.findIndex(c => c.id === 'player')
    s.ecosystem.ranks[metric] = index + 1
    s.ecosystem.ahead[metric] = rows.slice(0, index).map(c => c.id)
  }
}
export function ecosystemRival(s: GameState) { return s.ecosystem?.companies.find(c => c.id === s.ecosystem!.rivalId) }
function raise(s: GameState, c: EcosystemCompany) {
  const e = s.ecosystem!
  const level = c.stage === 'public' ? 4 : c.totalRaised === 0 ? 0 : Math.min(3, STAGES.indexOf(c.stage) + 1)
  const previous = c.lastRound.postMoney
  c.stage = STAGES[level]
  c.tier = level === 4 ? 'public' : level >= 3 ? 'unicorn' : level >= 2 ? 'growth' : 'early'
  // Funding prices may fall below the previous round; the ARR estimate remains separate.
  const postMoney = Math.round(c.valuation * between(e, 0.8, 1.2))
  const amount = Math.round(Math.min(ROUND[level], postMoney * between(e, 0.15, 0.25)))
  c.totalRaised += amount
  c.leadInvestor = pick(e, INVESTORS[c.stage === 'public' ? 'growth' : c.stage])
  c.lastRound = { label: c.stage === 'public' ? 'Follow-on offering' : COMPANY_STAGE_LABELS[c.stage], amount, postMoney, month: s.month }
  news(s, c, `${c.name} raises ${money(amount)} ${c.lastRound.label} led by ${c.leadInvestor} at a ${money(postMoney)} valuation${postMoney < previous ? ' in a down round' : ''}.`)
}
/** Only completed, telegraphed rival moves change its funding/stage. */
export function ecosystemRivalMove(s: GameState, move: string) {
  ensureEcosystem(s)
  const c = ecosystemRival(s)!
  if (move === 'raise') raise(s, c)
  else if (move === 'ipo') { c.stage = 'public'; c.tier = 'public'; news(s, c, `${c.name} goes public at a ${money(c.valuation)} market value.`) }
  else if (move === 'acquire') news(s, c, `${c.name} acquires a specialist team to expand its product.`)
}
export type RankingMetric = 'valuation' | 'arr' | 'growth' | 'totalRaised'
export function rankedCompanies(s: GameState, metric: RankingMetric, categoryOnly = false) {
  const pv = playerValuation(s)
  const player: EcosystemCompany = {
    tier: s.ending?.id === 'ipo' ? 'public' : s.stage === 'growth' ? 'unicorn' : s.stage === 'seriesB' ? 'growth' : 'early',
    id: 'player', name: s.companyName, domain: s.companyDomain ?? companyDomain(s.companyName), description: s.companyDescription ?? s.productIdea,
    category: s.design?.category ?? 'devtool', audience: s.design?.audience ?? s.targetSegment,
    founded: START_YEAR + Math.floor((s.calendarOffset ?? 0) / 12), hq: CITIES[s.homeCity].name,
    stage: s.ending?.id === 'ipo' ? 'public' : s.stage === 'bedroom' || s.stage === 'garage' ? 'seed' : s.stage,
    totalRaised: (s.raised?.reduce((n, r) => n + r.amount, 0) ?? s.seedRound?.raised ?? 0) + (s.flags.startingAngels ?? 0) + (s.flags.angelRaised ? 150_000 : 0),
    lastRound: { label: s.seedRound ? COMPANY_STAGE_LABELS[s.seedRound.stage as CompanyStage] ?? 'Funding' : 'Bootstrapped', amount: s.seedRound?.raised ?? 0, postMoney: pv.lastPostMoney ?? 0, month: s.seedRound?.startMonth ?? 0 },
    valuation: pv.estimate, arr: mrr(s) * 12, growth: growthRate(s), headcount: s.team.length + 1,
    leadInvestor: s.seedRound?.investor ?? 'Bootstrapped', status: 'active',
  }
  return [...(s.ecosystem?.companies ?? []).filter(c => c.status === 'active'), player]
    .filter(c => !categoryOnly || c.category === player.category)
    .sort((a, b) => b[metric] - a[metric] || a.id.localeCompare(b.id))
}
export function ecosystemTick(s: GameState, highlights: string[]) {
  ensureEcosystem(s)
  const e = s.ecosystem!
  for (const c of e.companies.filter(c => c.status === 'active')) {
    if (c.tier === 'giant' || c.stage === 'public') {
      const giant = c.tier === 'giant'
      const change = clamp(c.growth * 0.85 + between(e, -0.002, 0.003), -0.004, 0.012)
      c.growth = change
      c.arr = Math.round(c.arr * (1 + change))
      c.valuation = Math.round(c.valuation * (1 + change + between(e, -0.01, 0.01)))
      c.headcount = Math.max(3, Math.round(c.headcount * (1 + change * 0.3)))
      const roll = rand(e)
      if (roll < 0.012) news(s, c, `${c.name} beats quarterly earnings expectations; annual revenue reaches ${money(c.arr)}.`)
      else if (roll < 0.02) {
        c.headcount = Math.round(c.headcount * 0.98)
        news(s, c, `${c.name} announces layoffs of 2% of its workforce.`)
      } else if (giant && roll < 0.026) news(s, c, `${c.name} launches a product in ${CATEGORIES[s.design?.category ?? 'devtool'].name.toLowerCase()}.`)
      continue
    }
    c.growth = clamp(c.growth * 0.9 + between(e, -0.014, 0.018) + (s.economy === 'downturn' ? -0.008 : 0), -0.08, 0.15)
    c.arr = Math.max(10_000, Math.round(c.arr * (1 + c.growth)))
    c.valuation = Math.round(c.arr * revenueMultiple(c.growth, c.stage))
    c.headcount = Math.max(3, Math.round(c.arr / 200_000))
    if (c.id === e.rivalId) continue
    const roll = rand(e)
    if (roll < 0.003) {
      c.status = 'closed'; news(s, c, `${c.name} shuts down; its board could not secure a new round.`)
    } else if (roll < 0.007) {
      const buyers = e.companies.filter(x => x.status === 'active' && x.id !== c.id && x.valuation > c.valuation * 3)
      if (buyers.length) {
        const buyer = pick(e, buyers)
        c.status = 'acquired'; news(s, c, `${buyer.name} acquires ${c.name} for ${money(c.valuation * 1.2)}.`)
      }
    } else if (roll < 0.012 && c.stage === 'growth' && c.arr > 30_000_000) {
      c.stage = 'public'; c.tier = 'public'; news(s, c, `${c.name} goes public at a ${money(c.valuation)} market value.`)
    } else if (roll < 0.03 && s.month - c.lastRound.month >= 12) raise(s, c)
  }
  while (e.companies.filter(c => c.status === 'active').length < 117) {
    const c = makeCompany(s, true); e.companies.push(c); news(s, c, `${c.name} launches ${c.description} from ${c.hq}.`)
  }
  // Keep a bounded archive, including every company mentioned by the retained feed.
  const recent = new Set(e.news.map(n => n.companyId))
  e.companies = e.companies.filter(c => c.status === 'active' || recent.has(c.id))
  e.ahead ??= {}
  for (const metric of ['arr', 'valuation'] as const) {
    const rows = rankedCompanies(s, metric, true)
    const rank = rows.findIndex(c => c.id === 'player') + 1
    const previous = e.ranks[metric]
    const priorAhead = e.ahead[metric] ?? []
    const passed = rows.slice(rank).find(c => priorAhead.includes(c.id))
    const key = `${metric}:${passed?.id}`
    let text = ''
    if (passed && !e.passed.includes(key)) {
      e.passed.push(key)
      text = `You just passed ${passed.name} in ${metric === 'arr' ? 'ARR' : 'valuation'} — #${rank} in ${CATEGORIES[s.design?.category ?? 'devtool'].name}.`
    }
    if ((previous > 10 || mrr(s) > 0) && rank <= 10 && !e.passed.includes(`top10:${metric}`)) {
      e.passed.push(`top10:${metric}`)
      text = `You entered the top 10 in your category for ${metric === 'arr' ? 'ARR' : 'valuation'} — #${rank}!`
    }
    if (text) {
      highlights.push(text)
      addMessage(s, { from: 'Market watch', role: 'Milestone', tone: 'good', subject: text, body: `${s.companyName} is earning its place in the market. Rankings use current ARR and a consistent 8–25× ARR valuation estimate.` })
    }
    e.ranks[metric] = rank
    e.ahead[metric] = rows.slice(0, rank - 1).map(c => c.id)
  }
}
/** Cosmetic customer identities never consume the gameplay RNG. */
export function recordCustomerWin(s: GameState, segment: Segment, name?: string) {
  ensureEcosystem(s)
  const names = s.notableCustomers!
  const next = name ?? CUSTOMER_NAMES.find(n => !names.some(c => c.name === n))
  if (next && !names.some(c => c.name === next)) names.push({ name: next, segment, won: s.month })
  s.notableCustomers = names.slice(-8)
}
