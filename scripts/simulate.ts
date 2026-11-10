import { acquisitionEligibility, acquisitionQuote, makeAcquisitionOffer } from '../src/game/acquisitions.ts'
import { acquisitionFeature } from '../src/game/roadmap.ts'
import { baseSkills, buyItem, effectiveSkill, enterpriseAllowed, type Skills } from '../src/game/skills.ts'
import { FOUNDER_PRESETS } from '../src/game/founderPresets.ts'
import { sensibleSpot, upgradeWithSpareCash } from './layoutBot.ts'
import { pickFeature, roadmapOffer } from '../src/game/roadmap.ts'
// Balance check: plays many runs with simple bot strategies and prints outcome stats.
// Run: node --experimental-strip-types scripts/simulate.ts [runs]
// City balance: CITIES=1 node --experimental-strip-types scripts/simulate.ts [runs per city]
import { STAGES, TAM } from '../src/game/data.ts'
import { SEGMENT_IDS, totalCustomers, burn, monthlyCosts, mrr, runwayMonths, supportCapacity, supportLoad } from '../src/game/core.ts'
import { pendingDecisions, resolveChoice } from '../src/game/events.ts'
import { advanceMonth, hire, newGame, openNewOffice, setPrice, setTarget } from '../src/game/sim.ts'
import { CITIES, appointHead, buildRoom, findSpot, founderTime, freeSeat, hq, setSiteLead, upgradeHq } from '../src/game/offices.ts'
import type { CityId, GameState, Stage, StartupDesign } from '../src/game/types.ts'

type Bot = (s: GameState) => void

function decide(s: GameState, prefer: Record<string, string>) {
  for (const m of pendingDecisions(s)) {
    const want = prefer[m.eventId!] ?? m.choices![0].id
    const choice = m.choices!.find((c) => c.id === want) ? want : m.choices![0].id
    resolveChoice(s, m.id, choice)
  }
}

const passive: Bot = (s) => decide(s, { bridge: 'take', acquisition: 'decline', acquihire: 'decline', term_sheet: 'a', office: 'stay' })

// Policy heuristic: a fixed preference order, adjusted for the market the company sells to.
// Frugal first while money is tight; people policies once the company can afford them.
function pickPolicy(s: GameState, offered: string[]): string {
  const upmarket = s.targetSegment !== 'smb'
  const tight = runwayMonths(s) < 12
  const order = [
    ...(tight ? ['frugal', 'equity_comp'] : []),
    'customer_obsession', upmarket ? 'security_first' : 'product_led', 'quality_bar', 'equity_comp', 'wellbeing',
    upmarket ? 'sales_led' : 'ship_weekly', 'frugal', 'remote_first', 'office_first', 'product_led', 'security_first',
    'sales_led', 'ship_weekly',
  ]
  return order.find((id) => offered.includes(id)) ?? 'none'
}

/** Rough one-off cost of a choice, read from its label and hint ("$12k", "$1.5M"); gains ("+$2k MRR") don't count. */
function choiceCost(text: string): number {
  let cost = 0
  for (const m of text.matchAll(/(\+?)\$([\d.]+)([kM]?)/g)) {
    if (m[1] === '+') continue
    const v = Number(m[2]) * (m[3] === 'k' ? 1_000 : m[3] === 'M' ? 1_000_000 : 1)
    if (!/a month|\/mo/.test(text.slice(m.index!, m.index! + 20))) cost = Math.max(cost, v)
  }
  return cost
}

// Storyline steps: the choices a thoughtful founder makes when the company can afford them.
const STORY_PREFER = [
  'middle', 'scope', 'generous', 'counter', 'pool', 'finish', 'settle_late', 'niche', 'importer', 'independent', 'scale', 'apologise',
  'thanks', 'onboard', 'white_glove', 'expand', 'negotiate', 'bounty', 'pentest', 'disclose', 'own', 'retain', 'relocate', 'fixit',
  'blameless', 'partial', 'settle', 'cash',
]

/** Answers a storyline step: a preferred, affordable choice; otherwise the free one; otherwise the first. */
function storyChoice(s: GameState, choices: { id: string; label: string; hint?: string }[]): string {
  const comfortable = runwayMonths(s) > 12
  const affordable = (c: { label: string; hint?: string }) => {
    const cost = choiceCost(`${c.label} ${c.hint ?? ''}`)
    return cost === 0 || (comfortable && cost <= s.cash * 0.05)
  }
  for (const id of STORY_PREFER) {
    const c = choices.find((x) => x.id === id)
    if (c && affordable(c)) return c.id
  }
  return (choices.find((c) => /^Free/.test(c.hint ?? '')) ?? choices.find(affordable) ?? choices[choices.length - 1]).id
}

/** Runway if monthly costs rose by `extra` and `oneOff` cash were spent now. */
function runwayAfter(s: GameState, extra: number, oneOff = 0): number {
  const b = burn(s) + extra
  return b <= 0 ? Infinity : Math.max(0, s.cash - oneOff) / b
}

/** Months of runway a first hire must leave before the seed: the round (or an angel) is what pays for the team. */
const PRESEED_RUNWAY = 3
// Team shape per stage: engineers first, account execs once the product sells, support by load.
const WANT_ENG: Record<Stage, number> = { bedroom: 1, garage: 2, seed: 3, seriesA: 8, seriesB: 16, growth: 30 }
const WANT_SALES: Record<Stage, number> = { bedroom: 0, garage: 0, seed: 3, seriesA: 6, seriesB: 16, growth: 40 }
const MARKETING_CAP: Record<Stage, number> = { bedroom: 0, garage: 0, seed: 10_000, seriesA: 30_000, seriesB: 60_000, growth: 100_000 }

const sensible: Bot = (s) => {
  if (s.skills.leadership < 3 && s.cash > 10000) buyItem(s, 'peoplebook')
  if (s.cash > 12000 && s.skills.engineering < 5) buyItem(s, 'laptop')
  if (s.cash > 20000 && effectiveSkill(s, 'sales') < 4) buyItem(s, 'crm')
  if (s.cash > 15000 && effectiveSkill(s, 'fundraising') < 3) buyItem(s, 'mentor')
  if (s.cash > 50000) buyItem(s, 'desk')
  if (s.cash > 200000) buyItem(s, 'workstation')

  const runway = runwayMonths(s)
  const losing = runway < 2 && !!s.flags.bridge
  const gate = STAGES[s.stage].gateMrr
  for (const m of pendingDecisions(s)) {
    const ids = m.choices!.map((c) => c.id)
    if (m.eventId === 'policy') resolveChoice(s, m.id, pickPolicy(s, ids))
    else if (m.eventId?.startsWith('story_')) resolveChoice(s, m.id, storyChoice(s, m.choices!))
  }
  const sheet = pendingDecisions(s).find((m) => m.eventId === 'term_sheet')
  const patientEnough = !!sheet && (s.cash + Number(sheet.params?.bRaise ?? 0)) / (monthlyCosts(s) * 2) >= 12
  decide(s, {
    bridge: 'take',
    // Sell only when the company is about to die anyway.
    acquisition: losing || (runway < 4 && mrr(s) < gate * 0.5) ? 'accept' : 'decline',
    acquihire: losing ? 'accept' : 'decline',
    // Patient money when its smaller cheque still covers a year of a doubled team; otherwise the bigger cheque.
    term_sheet: s.stage === 'growth' ? 'ipo' : patientEnough ? 'b' : 'a',
    custom_feature: s.debt < 45 ? 'build' : 'decline',
    outage: 'fix', launch: s.product >= 45 && s.debt < 50 ? 'launch' : 'wait', burnout: 'rest', angel: 'accept', rewrite: 'decline',
    price_war: 'hold', churn_threat: 'fix', conference: s.targetSegment !== 'smb' && runway > 18 && s.cash > 400_000 ? 'book' : 'skip',
    office: s.cash > 150_000 && runway > 15 ? 'move' : 'stay', equity_ask: runway > 9 ? 'bonus' : 'grant',
    soc2: s.targetSegment !== 'smb' && runway > 12 && s.cash > 150_000 ? 'do' : 'skip',
    rival_move: s.cash > (s.rivalPlan?.cost ?? Infinity) * 10 && runway > 12 ? 'defend' : s.rivalPlan?.move === 'poach' && runway > 9 ? 'build' : 'ignore',
    support_flood: s.cash > 60_000 && runway > 6 ? 'contractor' : 'founder', investor_coffee: 'go', oversold: s.debt < 50 ? 'build' : 'walk_back',
    poach: runway > 12 ? 'match' : 'talk', ai_hype: 'rebrand',
    // Raises: give them when the company can carry the payroll, promise when it can't, refuse only when broke.
    raise_ask: runway > 12 ? 'raise' : runway > 4 ? 'promise' : 'refuse',
    raise_due: runway > 6 ? 'honour' : 'break',
    rivalry: 'move',
    // Category events of designed startups: spend to fix them only with runway to spare.
    gpu_bill: s.cash > 40_000 && runway > 9 ? 'optimize' : 'cap', security_audit: s.cash > 60_000 && runway > 9 ? 'prepare' : 'wing',
    regulation: s.cash > 400_000 && runway > 12 ? 'outsource' : 'build',
  })
  for (const m of pendingDecisions(s)) if (m.eventId === 'rivalry') resolveChoice(s, m.id, 'mediate')
  if (s.ending) return
  // Prefer features for the current market, then the shortest build.
  const priorities = s.targetSegment === 'ent' ? ['sso', 'slas', 'analytics'] : s.targetSegment === 'mid' ? ['api', 'automation', 'analytics'] : ['selfServe', 'templates', 'free']
  const cards = roadmapOffer(s).sort((a, b) => {
    const score = (id: string, months: number) => (priorities.includes(id) ? 10 - priorities.indexOf(id) : 0) - months
    return score(b.id, b.months) - score(a.id, a.months)
  })
  if (cards[0]) pickFeature(s, cards[0].id)
  // Occasional small technology tuck-in: preserve two years of runway and cap spend at 3% of cash.
  if (process.env.ACQUISITIONS !== '0' && s.month > 0 && s.month % 12 === 0 && !s.acquisitions?.length && runway > 24 && (s.acquisitionNegotiations?.length ?? 0) < 2) {
    const target = s.ecosystem?.companies.filter(c => {
      const card = acquisitionFeature(s, c.category)
      return card && priorities.includes(card.id) && s.roadmap?.building?.id !== card.id && acquisitionQuote(c, 'tech') < s.cash * 0.02 && !acquisitionEligibility(s, c, 'tech', 'cash') && !s.acquisitionNegotiations?.some(n => n.companyId === c.id)
    }).sort((a, b) => acquisitionQuote(a, 'tech') - acquisitionQuote(b, 'tech'))[0]
    const customerTarget = !target ? s.ecosystem?.companies.filter(c => c.audience === s.targetSegment && c.arr < mrr(s) * 12 * 0.05 && acquisitionQuote(c, 'customers') < s.cash * 0.03 && !acquisitionEligibility(s, c, 'customers', 'cash') && !s.acquisitionNegotiations?.some(n => n.companyId === c.id)).sort((a, b) => a.valuation - b.valuation)[0] : undefined
    if (target) makeAcquisitionOffer(s, target.id, 'tech', 'cash')
    else if (customerTarget) makeAcquisitionOffer(s, customerTarget.id, 'customers', 'cash')
  }
  // Choose the best known market (revenue potential: demand x price), once the product can serve it.
  // Bigger markets need a more complete product: start smaller and move up as the product matures.
  const ready = (id: string) => (id !== 'ent' || (s.product >= 55 && enterpriseAllowed(s))) && (id !== 'mid' || s.product >= 35)
  const best = [...SEGMENT_IDS].filter((id) => s.segments[id].known >= 40 && ready(id))
    .sort((a, b) => s.segments[b].demand * s.segments[b].wtp ** 0.5 - s.segments[a].demand * s.segments[a].wtp ** 0.5)[0]
  const stuck = !ready(s.targetSegment) && totalCustomers(s) === 0
  if (best && s.targetSegment !== best && (ready(s.targetSegment) ? true : stuck)) setTarget(s, best)
  // Price at the revenue-maximising point once willingness to pay is known.
  for (const id of SEGMENT_IDS) if (s.segments[id].known >= 30) setPrice(s, s.segments[id].wtp * 0.75, id)
  const atGate = mrr(s) >= gate && s.stage !== 'bedroom'
  // Traction worth hiring for: a few paying customers or some real revenue.
  const traction = totalCustomers(s) >= 2 || mrr(s) >= 1_000
  const firstEng = s.candidates.filter((c) => c.role === 'eng').sort((a, b) => a.salary - b.salary)[0]
  const insightNeed = s.stage === 'bedroom' || s.stage === 'garage' ? 30 : 35
  if (atGate && s.interest >= 25) s.founderFocus = 'fundraise'
  else if (s.seedRound && s.boardConfidence < 40) s.founderFocus = 'fundraise' // board updates calm an unhappy board
  else if (s.cash < 3_000 && runway < 3) s.founderFocus = 'freelance' // pay the bills before anything else
  // Customers bring candidates: freelance to bank enough to carry a first engineer for a few months.
  else if (s.stage === 'bedroom' && traction && firstEng && runwayAfter(s, firstEng.salary + 1_000) < PRESEED_RUNWAY) s.founderFocus = 'freelance'
  // Build to a prototype first; a weak builder starts selling a rougher one and hires an engineer sooner.
  else if (s.team.length >= 3 && effectiveSkill(s, 'leadership') < 3) s.founderFocus = 'recruit'
  else if (s.product < (s.stage !== 'bedroom' ? 30 : effectiveSkill(s, 'engineering') >= 4 ? 18 : 12)) s.founderFocus = 'build'
  else if (s.insight < insightNeed || s.segments[s.targetSegment].known < 30) s.founderFocus = 'customers'
  else s.founderFocus = 'sell'
  s.engFocus = s.debt > 45 ? 'refactor' : s.debt < 20 ? 'ship' : 'balanced'
  // Marketing: only with a product worth marketing, and never at the cost of 15 months of runway.
  const costsNoMkt = monthlyCosts(s) - s.marketing
  const headroom = s.cash / 15 - (costsNoMkt - mrr(s))
  s.marketing = s.product > 40 && runway > 9 ? Math.max(0, Math.min(MARKETING_CAP[s.stage], Math.floor(headroom / 1000) * 1000)) : 0
  // Offices, rooms and heads
  const home = hq(s)
  if (home.garage && s.team.length >= 4 && s.cash > 150_000 && runwayAfter(s, 7_000, 20_000) > 15) upgradeHq(s)
  for (const role of ['eng', 'sales', 'support'] as const) {
    const staff = s.team.filter((e) => e.role === role)
    if (staff.length >= 3 && !s.heads[role]) appointHead(s, role, [...staff].sort((a, b) => b.skill - a.skill)[0].id)
  }
  if (s.team.length >= 8 && !s.heads.people) appointHead(s, 'people', s.team.find((e) => !Object.values(s.heads).includes(e.id))!.id)
  const ensureSeat = (officeId: string, role: 'eng' | 'sales' | 'support') => {
    if (freeSeat(s, officeId, role) || s.stage === 'bedroom') return true
    const o = s.offices.find((x) => x.id === officeId)!
    const spot = sensibleSpot(s, o, role)
    return !!spot && runwayAfter(s, 0, 8_000) > 12 && buildRoom(s, officeId, role, spot[0], spot[1])
  }
  upgradeWithSpareCash(s)
  // When HQ is full and the company is funded, open another office (cheapest useful city first) with a site lead.
  const funded = s.stage === 'seriesA' || s.stage === 'seriesB' || s.stage === 'growth'
  if (funded && !findSpot(home, 'eng') && !freeSeat(s, home.id, 'eng') && s.offices.length < 4 && runwayAfter(s, 3_000, 60_000) > 18) {
    const next = (['austin', 'bangalore', 'london', 'nyc', 'sf'] as const).find((c) => !s.offices.some((o) => o.city === c))
    if (next) openNewOffice(s, next)
  }
  for (const o of s.offices.slice(1)) {
    const lead = s.team.filter((e) => e.officeId === o.id).sort((a, b) => b.skill - a.skill)[0]
    if (lead && !o.siteLead) setSiteLead(s, o.id, lead.id)
  }
  // Spread sales floors across markets, best market first.
  const order = [...SEGMENT_IDS].sort((a, b) => s.segments[b].demand * s.segments[b].wtp - s.segments[a].demand * s.segments[a].wtp)
  s.offices.flatMap((o) => o.rooms).filter((r) => r.type === 'sales').forEach((r, i) => { if (s.product >= 55 || order[i % 3] !== 'ent') r.segment = order[i % 3] })
  // Hiring: only when the company can still pay everyone for a year afterwards (pre-seed: PRESEED_RUNWAY months,
  // since the hire is what gets the seed round done). Cheapest good candidate for each open role.
  const minRunway = s.stage === 'bedroom' || s.stage === 'garage' ? PRESEED_RUNWAY : 12
  const count = (role: string) => s.team.filter((e) => e.role === role).length
  const want = (role: string) =>
    role === 'eng' ? count('eng') < WANT_ENG[s.stage]
      : role === 'sales' ? s.product > 40 && count('sales') < WANT_SALES[s.stage]
        : s.stage !== 'bedroom' && supportLoad(s) > supportCapacity(s) * 0.75
  let hires = 0
  const value = (c: GameState['candidates'][number]) => c.skill / c.salary
  // Once the product sells, account execs come first: they are what turns product into revenue.
  const rolePriority = (c: GameState['candidates'][number]) => (s.product > 40 && c.role === 'sales' ? 1 : 0)
  for (const c of [...s.candidates].sort((a, b) => rolePriority(b) - rolePriority(a) || value(b) - value(a))) {
    if (hires >= 3) break
    if (!s.candidates.includes(c) || !want(c.role) || (s.stage === 'bedroom' && !traction)) continue
    // A first hire also moves you into the garage: a slightly bigger tools bill.
    const extra = c.salary + 600 + (s.stage === 'bedroom' ? 400 : 0)
    if (runwayAfter(s, extra) < minRunway || !ensureSeat(c.officeId, c.role)) continue
    hire(s, c.id)
    hires++
  }
}

interface Milestones { firstCustomer: number; firstHire: number; stageAt: Partial<Record<string, number>> }

/** Without a design, newGame picks a random combination from the seed. `start` plays an already-founded company. */
function play(bot: Bot, founder: Skills, seed: number, design?: StartupDesign, start?: GameState) {
  const s = start ?? newGame(founder, seed, { design })
  const ms: Milestones = { firstCustomer: -1, firstHire: -1, stageAt: {} }
  for (let i = 0; i < 144 && !s.ending; i++) {
    bot(s)
    if (s.ending) break
    advanceMonth(s)
    if (ms.firstCustomer < 0 && (s.contractMrr > 0 || SEGMENT_IDS.some((id) => s.segments[id].customers > 0))) ms.firstCustomer = s.month
    bot(s)
    if (ms.firstHire < 0 && s.team.length > 0) ms.firstHire = s.month
    if (ms.stageAt[s.stage] === undefined) ms.stageAt[s.stage] = s.month
    if (process.env.TRACE && seed === Number(process.env.TRACE) && (s.month % Number(process.env.EVERY ?? 3) === 0 || s.ending)) {
      const seg = SEGMENT_IDS.map((id) => `${id}:${s.segments[id].customers}/${Math.round(TAM[id] * s.segments[id].demand)}@${s.prices[id]}`).join(' ')
      console.log(`m${s.month} ${s.stage} mrr=${Math.round(mrr(s))} cash=${Math.round(s.cash)} burn=${Math.round(monthlyCosts(s))} team=${s.team.length} (eng ${s.team.filter((e) => e.role === 'eng').length}, sales ${s.team.filter((e) => e.role === 'sales').length}, sup ${s.team.filter((e) => e.role === 'support').length}) prod=${Math.round(s.product)} debt=${Math.round(s.debt)} ins=${Math.round(s.insight)} int=${Math.round(s.interest)} conf=${s.boardConfidence} focus=${s.founderFocus} mkt=${s.marketing} ${seg} free=${founderTime(s).free}${s.ending ? ' END ' + s.ending.id : ''}`)
    }
  }
  return { s, ms }
}

const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-')
const pctOf = (n: number, runs: number) => `${Math.round((100 * n) / runs)}%`

function report(name: string, label: string, runs: number, game: (i: number) => { s: GameState; ms: Milestones }) {
  const endings: Record<string, number> = {}
  const stages: Record<string, number> = {}
  const mrrs: number[] = []
  const reach: Record<string, number[]> = {}
  const by: Record<string, { n: number; fc: number[]; fh: number[]; ipo: number; bk: number }> = {}
  let acquisitions = 0
  let acquisitionAttempts = 0
  const firstCust: number[] = [], firstHire: number[] = [], seedAt: number[] = [], ipoAt: number[] = [], bankAt: number[] = [], firedAt: number[] = []
  for (let i = 0; i < runs; i++) {
    const { s, ms } = game(i)
    acquisitions += s.acquisitions?.length ?? 0
    acquisitionAttempts += s.acquisitionNegotiations?.length ?? 0
    const e = s.ending ?? { id: 'stillRunning', month: s.month }
    if (process.env.BY && s.design) {
      const b = (by[s.design[process.env.BY as keyof StartupDesign]] ??= { n: 0, fc: [], fh: [], ipo: 0, bk: 0 })
      b.n++; if (ms.firstCustomer >= 0) b.fc.push(ms.firstCustomer); if (ms.firstHire >= 0) b.fh.push(ms.firstHire)
      if (e.id === 'ipo') b.ipo++; if (e.id === 'bankrupt') b.bk++
    }
    const key = e.id === 'bankrupt' || e.id === 'fired' ? `${e.id}@${s.stage}` : e.id
    endings[key] = (endings[key] ?? 0) + 1
    stages[s.stage] = (stages[s.stage] ?? 0) + 1
    mrrs.push(mrr(s))
    if (ms.firstCustomer >= 0) firstCust.push(ms.firstCustomer)
    if (ms.firstHire >= 0) firstHire.push(ms.firstHire)
    if (ms.stageAt.seed !== undefined) seedAt.push(ms.stageAt.seed)
    for (const st of ['seriesA', 'seriesB', 'growth'] as const) if (ms.stageAt[st] !== undefined) (reach[st] ??= []).push(ms.stageAt[st]!)
    if (e.id === 'ipo') ipoAt.push(e.month)
    if (e.id === 'bankrupt') bankAt.push(e.month)
    if (e.id === 'fired') firedAt.push(e.month)
  }
  mrrs.sort((a, b) => a - b)
  const p = (q: number) => Math.round(mrrs[Math.floor(q * (runs - 1))])
  const count = (id: string) => Object.entries(endings).filter(([k]) => k.split('@')[0] === id).reduce((n, [, v]) => n + v, 0)
  console.log(`${name.padEnd(9)} ${label.padEnd(9)} ipo=${pctOf(count('ipo'), runs)}@${avg(ipoAt)} bankrupt=${pctOf(count('bankrupt'), runs)}@${avg(bankAt)} fired=${pctOf(count('fired'), runs)}@${avg(firedAt)} acquisitions=${acquisitions}/${acquisitionAttempts} attempts endings=${JSON.stringify(endings)}`)
  for (const [k, b] of Object.entries(by)) console.log(`     ${k.padEnd(10)} n=${b.n} firstCustomer@${avg(b.fc)} firstHire@${avg(b.fh)} ipo=${pctOf(b.ipo, b.n)} bankrupt=${pctOf(b.bk, b.n)}`)
  console.log(`   stage=${JSON.stringify(stages)} firstCustomer=${pctOf(firstCust.length, runs)}@${avg(firstCust)} firstHire=${pctOf(firstHire.length, runs)}@${avg(firstHire)} seed=${pctOf(seedAt.length, runs)}@${avg(seedAt)} ${Object.entries(reach).map(([k, v]) => `${k}=${pctOf(v.length, runs)}@${avg(v)}`).join(' ')}  MRR p10=${p(0.1)} p50=${p(0.5)} p90=${p(0.9)}`)
  return { strategy: name, buildCity: label, runs, ipo: count('ipo') * 100 / runs, bankrupt: count('bankrupt') * 100 / runs, fired: count('fired') * 100 / runs, firstCustomer: avg(firstCust) }
}

const BUILDS: Record<string, Skills> = {
  ...Object.fromEntries(FOUNDER_PRESETS.map(p => [p.name.toLowerCase(), p.skills])),
  'specialist-build': { engineering: 5, product: 4, sales: 2, fundraising: 2, leadership: 2, stamina: 3 },
  'specialist-sell': { engineering: 2, product: 2, sales: 5, fundraising: 3, leadership: 3, stamina: 3 },
  balanced: { engineering: 3, product: 3, sales: 3, fundraising: 3, leadership: 3, stamina: 3 },
  'all-cash': baseSkills(),
}
const runs = Number(process.argv[2] ?? 100)
const cities = process.env.CITIES === '1' ? Object.keys(CITIES) as CityId[] : ['sf'] as CityId[]
const summary: ReturnType<typeof report>[] = []
for (const [name, bot] of [['passive', passive], ['sensible', sensible]] as const) {
  if (process.env.BOT && process.env.BOT !== name) continue
  for (const city of cities) for (const [label, build] of Object.entries(BUILDS)) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(label)) continue
    summary.push(report(name, `${label}/${city}`, runs, i => {
      const seed = 1000 + i * 7919
      return play(bot, build, seed, undefined, newGame(build, seed, { homeCity: city }))
    }))
  }
}
console.table(summary)
