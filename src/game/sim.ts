import { acquisitionTick } from './acquisitions.ts'
import { ensureEcosystem, ecosystemTick, recordCustomerWin } from './ecosystem.ts'
import { baseSkills, creationCash, effectiveSkill, enterpriseAllowed, monthlyLearning, skillMultiplier, vcAllowed, type Skills } from './skills.ts'
import { finishRoadmap, roadmapEffects, roadmapOffer } from './roadmap.ts'
import { applyScenario, scenarioEffects } from './scenarios.ts'
import { designPitch, randomDesign, validDesign } from './startupDesign.ts'
import { NAME_PARTS, RIVAL_NAMES, SEGMENTS, STAGES, TAM } from './data.ts'
import {
  SEGMENT_IDS, addMessage, addMod, avgMorale, burn, churnParts, churnRate, debtDrag, endGame, fit,
  founderOutput, growthRate, hasMod, logDecision, makeEmployee, monthlyCosts, mrr, output,
  overhead, payroll, priceFactor, productWork, freelancePay, rivalPressure, runwayMonths, supportCapacity, supportLoad, totalCustomers,
} from './core.ts'
import { rivalEffect, rivalTick } from './rival.ts'
import { drawEvents, fireSystemEvent, pendingDecisions } from './events.ts'
import { storylineTick } from './storylines.ts'
import {
  CITIES, addRoom, findSpot, hq, moveToGarage, openOffice, cityMarket, cityOf, forgetEmployee, founderTime, freeSeat, hasRoom, headOf, makeOffice, officeMorale,
} from './offices.ts'
import { money, monthLabel, pct, runwayLabel } from './format.ts'
import { policyAdd, policyBrand, policyMult, policyTick } from './policies.ts'
import { peopleTick } from './people.ts'
import { between, chance, clamp, intBetween, pick, rand, stochasticRound } from './rng.ts'
import type {
  CityId, Employee, EngFocus, FounderFocus, GameState, MetricKey, QuarterReview, Reason, Segment, SegmentState, Snapshot, StartupDesign,
} from './types.ts'

export const SAVE_VERSION = 9

const ECON_DEMAND = { boom: 1.15, normal: 1, downturn: 0.85 }
const ECON_INTEREST = { boom: 10, normal: 0, downturn: -15 }

export function snapshot(s: GameState): Snapshot {
  return {
    month: s.month,
    cash: s.cash,
    mrr: mrr(s),
    customers: totalCustomers(s),
    product: s.product,
    debt: s.debt,
    morale: avgMorale(s),
    interest: s.interest,
  }
}

export interface NewCompanyOptions {
  homeCity?: CityId
  companyName?: string
  productIdea?: string
  /** The three founding choices. Without a design or a product idea, a random design is used. */
  design?: StartupDesign
  /** Permanent XP, avatar and founder name carried from the career. */
  skillXP?: Skills
  avatar?: number
  founderName?: string
  cash?: number
  equity?: number
  /** Career reputation, 0-100. */
  reputation?: number
  /** Months already spent in the career (for the calendar). */
  calendarOffset?: number
  /** Start alone in your bedroom (defaults to true when starting cash is under $100k). */
  bedroom?: boolean
  /** People who follow the founder from earlier companies; they wait at reception in month one. */
  alumni?: Employee[]
  /** The career's first company: runs the guided tutorial (see tutorial.ts). */
  firstCompany?: boolean
}

export function newGame(build: Skills, seed: number, opts: NewCompanyOptions | string = {}): GameState {
  if (typeof opts === 'string') opts = { companyName: opts }
  const skills = { ...build }
  const holder = { rng: seed | 0 }
  const segIds = SEGMENT_IDS
  const hot = pick(holder, segIds)
  const segments = {} as Record<Segment, SegmentState>
  for (const id of segIds) {
    const [lo, hi] = SEGMENTS[id].wtpRange
    segments[id] = {
      demand: id === hot ? between(holder, 1.3, 1.6) : between(holder, 0.6, 1.0),
      wtp: Math.round(between(holder, lo, hi) / 10) * 10,
      known: 10,
      customers: 0,
    }
  }
  const econRoll = rand(holder)
  const name = opts.companyName?.trim() || `${pick(holder, NAME_PARTS.a)}${pick(holder, NAME_PARTS.b)}`
  const design = validDesign(opts.design) ? opts.design : opts.productIdea ? null : randomDesign(holder)
  const s: GameState = {
    version: SAVE_VERSION,
    rng: holder.rng,
    companyName: name,
    homeCity: opts.homeCity ?? 'sf',
    productIdea: design ? designPitch(design) : opts.productIdea!,
    design,
    skills, skillXP: opts.skillXP ? { ...opts.skillXP } : Object.fromEntries(Object.keys(baseSkills()).map(k => [k, 0])) as Skills,
    avatar: opts.avatar ?? 0, founderName: opts.founderName ?? 'You', items: [], skillUps: [],
    economy: econRoll < 0.3 ? 'boom' : econRoll < 0.8 ? 'normal' : 'downturn',
    month: 0,
    stage: 'garage',
    cash: opts.cash ?? creationCash(skills),
    founderEquity: opts.equity ?? 100,
    prices: { smb: 99, mid: 600, ent: 3_500 },
    targetSegment: 'smb',
    founderFocus: 'build',
    engFocus: 'balanced',
    marketing: 0,
    product: 8,
    debt: 5,
    insight: 10,
    reputation: 30,
    contractMrr: 0,
    extraOverhead: 0,
    segments,
    offices: [],
    heads: { eng: null, sales: null, support: null, people: null },
    team: [],
    candidates: [],
    competitor: {
      name: pick(holder, RIVAL_NAMES),
      strength: 12,
      funded: false,
      focus: rand(holder) < 0.6 ? hot : pick(holder, segIds),
    },
    interest: 15,
    raiseProgress: 0,
    boardConfidence: 70,
    seedRound: null,
    founderRep: opts.reputation ?? 10,
    calendarOffset: opts.calendarOffset ?? 0,
    inbox: [],
    history: [],
    report: null,
    flags: { rivalFundMonth: 0, lastTarget: 0 },
    modifiers: [],
    log: [],
    ending: null,
    nextId: 0,
    lastPlayed: Date.now(),
    startedAt: Date.now(),
  }
  s.flags.rivalFundMonth = intBetween(s, 7, 13)
  if (opts.firstCompany) s.flags.tutorial = 1
  applyScenario(s)
  // With little money you start alone in your bedroom; with real money, in a garage with a first engineer.
  const bedroom = opts.bedroom ?? s.cash < 100_000
  const home = makeOffice(s, s.homeCity, true, bedroom)
  s.offices.push(home)
  addRoom(s, home, 'ceo', 0, 0)
  let firstName = ''
  if (bedroom) {
    s.stage = 'bedroom'
    s.founderFocus = 'build'
  } else {
    const pod = addRoom(s, home, 'eng', 3, 0)
    const first = makeEmployee(s, 'eng', 'junior', 0.15, home.id)
    first.morale = 80
    first.roomId = pod.id
    s.team.push(first)
    s.flags.firstHire = Number(first.id.slice(1))
    firstName = first.name
  }
  refreshCandidates(s)
  for (const a of opts.alumni ?? []) {
    const c = makeEmployee(s, a.role, a.seniority, 0, home.id)
    s.candidates.unshift({ ...c, name: a.name, skill: a.skill, trait: a.trait, salary: Math.round((a.salary * 1.1) / 100) * 100, morale: 85, alumniOf: a.alumniOf })
  }
  s.history.push(snapshot(s))
  addMessage(s, {
    from: 'You', role: 'Founder', tone: 'info',
    subject: `Day one at ${s.companyName}`,
    body: bedroom
      ? `It's just you, a laptop and ${money(s.cash)} in your bedroom in ${CITIES[s.homeCity].name}. You're going to build ${s.productIdea}. First, build something that works. Then find someone who'll pay for it.`
      : `You're back, in a ${CITIES[s.homeCity].name} garage this time, with ${money(s.cash)} and one engineer (${firstName}). You're building ${s.productIdea}.`,
  })
  if (s.stage !== 'bedroom') rivalTick(s, [])
  ensureEcosystem(s)
  return s
}

/** How attractive the company is to job seekers right now (0-100), with the reasons. */
export function employerBrand(s: GameState): { score: number; label: string; reasons: Reason[] } {
  const g = growthRate(s, 3)
  const parts: [string, number][] = [
    ['Base', 25],
    [`Stage: ${STAGES[s.stage].name}`, STAGES[s.stage].brand],
    ['Growth', mrr(s) > 0 ? clamp(g * 120, -15, 20) : 0],
    ['Leadership', effectiveSkill(s, 'leadership') * 2],
    ['Team morale', (avgMorale(s) - 60) * 0.4],
    ['Your reputation as a founder', s.founderRep * 0.25],
    ['Product reputation', (s.reputation - 30) * 0.15],
    ['People leaving recently', -6 * (s.flags.departures ?? 0)],
    ['Might not make payroll', runwayMonths(s) < 4 ? -15 : 0],
    ['Nice office', s.flags.office ? 4 : 0],
    // Policy hook: policies that candidates notice (remote, PTO, equity, frugal...).
    ...policyBrand(s),
  ]
  const score = clamp(parts.reduce((n, [, v]) => n + v, 0), 0, 100)
  const label = score >= 75 ? 'Hot company' : score >= 55 ? 'Good place to work' : score >= 35 ? 'Unknown startup' : score >= 20 ? 'Risky bet' : 'Sinking ship'
  return { score, label, reasons: parts.filter(([, v]) => Math.abs(v) >= 0.5).map(([label, value]) => ({ label, value })) }
}

export function refreshCandidates(s: GameState) {
  // Nobody joins a bedroom startup with no customers.
  if (s.stage === 'bedroom' && totalCustomers(s) === 0) {
    s.candidates = []
    return
  }
  const recruiting = s.founderFocus === 'recruit'
  const people = headOf(s, 'people')
  const brand = employerBrand(s).score
  const quality = effectiveSkill(s, 'leadership') * 0.025 + (recruiting ? 0.15 : 0) + (people ? 0.08 : 0) + (brand - 45) / 200
  const roles = ['eng', 'eng', 'sales', 'support', 'eng', 'sales'] as const
  s.candidates = []
  for (const o of s.offices) {
    // Policy hook: remote-first adds candidates in every office.
    const count = Math.max(1, 2 + Math.floor(effectiveSkill(s, 'leadership') / 3) + (recruiting ? 2 : 0) + (people ? 1 : 0) + (o === s.offices[0] ? 1 : 0) + (brand >= 70 ? 1 : brand < 25 ? -1 : 0) + CITIES[o.city].candidates + policyAdd(s, 'candidates'))
    const seniorChance = clamp((recruiting ? 0.4 : 0.25) + (brand - 40) / 120 + CITIES[o.city].seniorChance, 0.02, 0.85)
    for (let i = 0; i < count; i++) {
      s.candidates.push(makeEmployee(s, i < 2 ? roles[i] : pick(s, roles), chance(s, seniorChance) ? 'senior' : 'junior', quality + CITIES[o.city].quality - rivalEffect(s, 'hiring', undefined, o.city), o.id))
    }
  }
}

// ---------- player actions ----------

/** Opens an office in a new city; a few local candidates show up right away. */
export function openNewOffice(s: GameState, city: CityId) {
  const o = openOffice(s, city)
  if (!o) return
  for (const role of ['eng', 'eng', 'support', 'sales'] as const) {
    s.candidates.push(makeEmployee(s, role, chance(s, 0.3 + CITIES[city].seniorChance) ? 'senior' : 'junior', 0, o.id))
  }
  logDecision(s, `Opened an office in ${CITIES[city].name}`)
}

export function rejectCandidate(s: GameState, candidateId: string): boolean {
  if (s.ending) return false
  const candidate = s.candidates.find(c => c.id === candidateId)
  if (!candidate) return false
  s.candidates = s.candidates.filter(c => c.id !== candidateId)
  logDecision(s, `Passed on ${candidate.name} (${candidate.role})`)
  return true
}

export function hire(s: GameState, candidateId: string) {
  const c = s.candidates.find((x) => x.id === candidateId)
  if (!c) return
  let seat = freeSeat(s, c.officeId, c.role)
  if (!seat && s.stage === 'bedroom') {
    // First hire: move out of the bedroom into a garage with a room for them.
    moveToGarage(s)
    const o = hq(s)
    const spot = findSpot(o, c.role)
    if (spot) seat = addRoom(s, o, c.role, spot[0], spot[1])
    addMessage(s, {
      from: 'You', role: 'Founder', tone: 'good', subject: 'Moving into a garage',
      body: `${c.name} said yes. Two people don't fit in your bedroom, so you take over the family garage. Rent-free, as long as you fix the door. Chapter ${STAGES.garage.chapter} begins: grow a small team and raise a seed round.`,
    })
    s.flags.firstHire = Number(c.id.slice(1))
    s.flags.garageSince = s.month
  }
  if (!seat) return
  s.candidates = s.candidates.filter((x) => x.id !== candidateId)
  s.team.push({ ...c, monthsIn: 0, roomId: seat.id })
  s.flags.hiresThisMonth = (s.flags.hiresThisMonth ?? 0) + 1
  logDecision(s, `Hired ${c.name} (${c.seniority} ${c.role}, ${cityOf(s, c).name})`)
}

export function letGo(s: GameState, employeeId: string) {
  const e = s.team.find((x) => x.id === employeeId)
  if (!e) return
  s.team = s.team.filter((x) => x.id !== employeeId)
  forgetEmployee(s, employeeId)
  s.flags.departures = (s.flags.departures ?? 0) + 1
  s.cash -= e.salary
  s.team.forEach((x) => (x.morale = clamp(x.morale - 6, 0, 100)))
  logDecision(s, `Let go of ${e.name}`)
}

export function setFounderFocus(s: GameState, f: FounderFocus) {
  s.founderFocus = f
}
export function setEngFocus(s: GameState, f: EngFocus) {
  s.engFocus = f
}
export function setPrice(s: GameState, price: number, seg: Segment = s.targetSegment) {
  s.prices[seg] = clamp(Math.round(price), 10, 50_000)
}

export function setRoomSegment(s: GameState, roomId: string, seg: Segment | undefined) {
  if (seg === 'ent' && !enterpriseAllowed(s)) return
  for (const o of s.offices) for (const r of o.rooms) if (r.id === roomId && r.type === 'sales') r.segment = seg
}

/** Ask bankers to find a buyer: an acquisition offer arrives next month. */
export function seekBuyer(s: GameState) {
  s.flags.seekingBuyer = 1
  logDecision(s, 'Started looking for a buyer')
}

/** Close the company on your own terms: pay everyone, return what's left. */
export function windDown(s: GameState) {
  logDecision(s, 'Wound the company down')
  endGame(s, 'woundDown')
}

export interface ChapterInfo {
  chapter: number
  title: string
  goal: string
  /** 0-1 progress toward the next raise. */
  progress: number
  nextRaise: string
  gateMrr: number
}

export function chapterInfo(s: GameState): ChapterInfo {
  const st = STAGES[s.stage]
  const progress =
    s.stage === 'bedroom'
      ? ((s.product >= 25 ? 1 : s.product / 25) + Math.min(1, totalCustomers(s) / 3) + (s.team.length > 0 ? 1 : 0)) / 3
      : s.stage === 'garage' ? s.raiseProgress / 100 : clamp(mrr(s) / st.gateMrr, 0, 1)
  return { chapter: st.chapter, title: st.name, goal: st.goal, progress, nextRaise: st.nextRaise, gateMrr: st.gateMrr }
}
export function setMarketing(s: GameState, amount: number) {
  s.marketing = clamp(Math.round(amount / 1000) * 1000, 0, 100_000)
}
export function setTarget(s: GameState, seg: Segment) {
  if (seg === 'ent' && !enterpriseAllowed(s)) return
  s.targetSegment = seg
}

export function canEndMonth(s: GameState): { ok: boolean; reason?: string } {
  if (s.ending) return { ok: false, reason: 'The run is over.' }
  const pending = pendingDecisions(s).filter((m) => m.eventId !== 'rival_move').length
  if (pending > 0) return { ok: false, reason: `${pending} decision${pending > 1 ? 's' : ''} waiting in your inbox` }
  return { ok: true }
}

// ---------- the monthly simulation ----------

function emptyReasons(): Record<MetricKey, Reason[]> {
  return { cash: [], mrr: [], customers: [], product: [], debt: [], morale: [], interest: [] }
}

const push = (list: Reason[], label: string, value: number) => {
  if (Math.abs(value) >= 0.05) list.push({ label, value })
}

export function advanceMonth(s: GameState) {
  if (!canEndMonth(s).ok) return
  const reasons = emptyReasons()
  const highlights: string[] = []
  const last = s.history[s.history.length - 1]
  const founderFundraising = skillMultiplier(s, 'fundraising')
  const segIds = SEGMENT_IDS

  // Spending decided since last month (event choices, severance).
  const decisionsSpend = s.cash - last.cash
  push(reasons.cash, 'One-off decisions this month', decisionsSpend)

  // Flaky people have bad months.
  for (const e of s.team) if (e.trait === 'flaky' && chance(s, 0.25)) s.flags[`flaky_${e.id}`] = s.month

  // Pivot penalty: changing target market resets part of what you learned.
  const targetIdx = segIds.indexOf(s.targetSegment)
  if (s.month > 0 && targetIdx !== s.flags.lastTarget) {
    s.insight *= 0.6
    highlights.push(`You pivoted to ${SEGMENTS[s.targetSegment].name.toLowerCase()}. Some customer insight no longer applies.`)
    logDecision(s, `Pivoted to ${SEGMENTS[s.targetSegment].name}`)
  }
  s.flags.lastTarget = targetIdx
  s.flags.shipStreak = s.engFocus === 'ship' ? (s.flags.shipStreak ?? 0) + 1 : 0

  // Solo overwork reduces usable time; stamina makes long stretches more sustainable.
  s.flags.founderWorkStreak = ['build', 'fundraise'].includes(s.founderFocus) ? (s.flags.founderWorkStreak ?? 0) + 1 : 0
  if (s.flags.founderWorkStreak >= 5 + effectiveSkill(s, 'stamina') * 2) {
    addMod(s, 'founder_distracted', 'Founder needs recovery', 2)
    s.flags.founderWorkStreak = 0
    highlights.push('You need recovery: founder output is halved for two months. Stamina helps resist burnout; vary your focus.')
  }

  // ----- engineering -----
  const { cap, share, perfectionists, beforePolicy, roadmapLoss, gain } = productWork(s)
  const rewriting = hasMod(s, 'rewrite')
  push(reasons.product, 'Building roadmap feature', -roadmapLoss)
  const lostToDebt = gain / debtDrag(s) - gain
  push(reasons.product, 'Engineering output', gain + lostToDebt + roadmapLoss)
  push(reasons.product, `Slowed by tech debt (${Math.round(s.debt / 2)}% drag)`, -lostToDebt)
  if (hasMod(s, 'diverted')) push(reasons.product, 'Engineers diverted to side work', -beforePolicy)
  push(reasons.product, 'Company policies', gain - beforePolicy)
  s.product = clamp(s.product + gain, 0, 100)

  const maintenance = 0.6 * (s.flags.integrations ?? 0)
  // Policy hook: sales-led, ship weekly, move fast and quality bar change how fast feature work creates debt.
  const debtUp = (cap * share * 3.2 * Math.pow(0.8, perfectionists) + 0.15 * s.team.filter((e) => e.role === 'eng').length) * (headOf(s, 'eng') ? 0.85 : 1) * policyMult(s, 'debt')
  const debtDown = founderOutput(s, 'build') * effectiveSkill(s, 'engineering') * 0.096 + cap * (1 - share) * 4.5 + (rewriting ? 10 : 0)
  push(reasons.debt, s.engFocus === 'ship' ? 'Shipping fast (shortcuts)' : 'New features', debtUp)
  push(reasons.debt, 'Maintaining custom integrations', maintenance)
  push(reasons.debt, rewriting ? 'Backend rewrite and refactoring' : 'Refactoring and fixes', -debtDown)
  s.debt = clamp(s.debt + debtUp + maintenance - debtDown, 0, 100)

  // ----- learning -----
  const freeTime = founderTime(s).free / 100
  if (s.founderFocus === 'customers') {
    s.insight = clamp(s.insight + 16 * skillMultiplier(s, 'product') * freeTime * (1 - s.insight / 120), 0, 100)
    for (const id of segIds) s.segments[id].known = clamp(s.segments[id].known + (id === s.targetSegment ? 30 : 12), 0, 100)
    highlights.push('Customer interviews taught you more about the market (see Market).')
  } else {
    s.insight = clamp(s.insight - (hasRoom(s, 'meeting') ? 0 : 1), 0, 100)
  }
  for (const id of segIds) {
    const seg = s.segments[id]
    seg.known = clamp(seg.known + effectiveSkill(s, 'product') * 0.3 + Math.min(4, seg.customers * 0.4), 0, 100)
  }

  // ----- sales -----
  // Leads go to each market from your own selling and marketing (target market only)
  // and from sales floors, each of which sells to its own market.
  const repsBySeg: Record<Segment, number> = { smb: 0, mid: 0, ent: 0 }
  const allRooms = s.offices.flatMap((o) => o.rooms)
  for (const e of s.team) {
    if (e.role !== 'sales') continue
    const room = allRooms.find((r) => r.id === e.roomId)
    repsBySeg[room?.segment ?? s.targetSegment] += output(s, e)
  }
  const wonBy: string[] = []
  let leadsTotal = 0
  for (const seg of segIds) {
    if (seg === 'ent' && !enterpriseAllowed(s)) continue
    const meta = SEGMENTS[seg]
    const isTarget = seg === s.targetSegment
    // Roadmap and scenario multipliers share the normal lead/conversion pipeline.
    const market = cityMarket(s, seg)
    const demand = s.segments[seg].demand * ECON_DEMAND[s.economy] * market.demand * roadmapEffects(s, seg).londonDemand
    const vol = meta.leadVolume * demand * roadmapEffects(s, seg).leads * scenarioEffects(s, seg).leads
    const founderLeads = isTarget ? founderOutput(s, 'sell') * CITIES[s.homeCity].founderSales * 90 * vol * scenarioEffects(s, seg).founderSell : 0
    const repLeads = repsBySeg[seg] * 90 * vol
    const spend = isTarget ? s.marketing : 0
    const mktLeads = (spend / (meta.leadCost * roadmapEffects(s, seg).leadCost * scenarioEffects(s, seg).marketingCost) / (1 + spend / (meta.leadCost * 250))) * demand * roadmapEffects(s, seg).leads * scenarioEffects(s, seg).leads
    // Policies (product-led, open source), roadmap and scenario boost word of mouth; a rival launch steals some.
    const womLeads = s.segments[seg].customers * 0.08 * (s.reputation / 50) * (1 - s.debt / 150) * policyMult(s, 'wom') * (1 - rivalEffect(s, 'wom')) * roadmapEffects(s, seg).wom * scenarioEffects(s, seg).wom * scenarioEffects(s, seg).leads
    let boostLeads = 0
    if (isTarget && hasMod(s, 'launch_boost')) boostLeads += 120 * vol
    if (isTarget && hasMod(s, 'conference')) boostLeads += 60 * (seg === 'smb' ? 0.8 : 1.6) * vol
    if (isTarget && hasMod(s, 'viral')) boostLeads += 60 * vol
    // The market is finite: the more of it you own, the harder the next customer.
    const share = s.segments[seg].customers / (TAM[seg] * s.segments[seg].demand)
    const saturation = Math.max(0.05, 1 - Math.pow(share, 1.5))
    // Policy hook: product-led, move fast and security first shift conversion by market.
    const policyConv = policyMult(s, seg === 'smb' ? 'convSmb' : seg === 'mid' ? 'convMid' : 'convEnt')
    const conv = meta.conversion * market.conv * fit(s, seg) * priceFactor(s, seg) * (1 - rivalPressure(s, seg) / 250) * (0.8 + s.reputation / 250) * saturation * policyConv * roadmapEffects(s, seg).conversion * scenarioEffects(s, seg).conversion
    const sources: [string, number][] = [
      ['Founder selling', founderLeads], ['Sales team', repLeads], ['Marketing', mktLeads], ['Word of mouth', womLeads], ['Launches and events', boostLeads],
    ]
    const leads = sources.reduce((n, [, v]) => n + v, 0)
    if (leads <= 0) continue
    leadsTotal += leads
    const founderShare = founderLeads / leads
    const won = stochasticRound(s, leads * conv * (1 + founderShare * (effectiveSkill(s, 'sales') - 1) * 0.025))
    for (const [label, v] of sources) push(reasons.customers, isTarget ? label : `${label} (${meta.short})`, (v / leads) * won)
    if (share > 0.4) push(reasons.customers, `${meta.short} market ${Math.round(share * 100)}% taken (harder to win)`, 0.0001)
    s.flags[`dealPremium_${seg}`] = (s.flags[`dealPremium_${seg}`] ?? 0) + won * founderShare * (effectiveSkill(s, 'sales') - 1) * 0.02
    s.segments[seg].customers += won
    if (won > 0) recordCustomerWin(s, seg)
    if (won > 0) wonBy.push(`${won} ${meta.short}`)
  }

  // Tutorial: the first company's first customer is guaranteed once you go out and sell.
  if (s.flags.tutorial && !s.flags.tutorialDone && s.founderFocus === 'sell' && (s.targetSegment !== 'ent' || enterpriseAllowed(s)) && s.month >= 2 && totalCustomers(s) === 0 && !s.history.some((h) => h.customers > 0)) {
    s.segments[s.targetSegment].customers += 1
    push(reasons.customers, 'Founder selling', 1)
    recordCustomerWin(s, s.targetSegment)
    wonBy.push(`1 ${SEGMENTS[s.targetSegment].short}`)
  }

  let lost = 0
  for (const id of segIds) {
    const sg = s.segments[id]
    if (sg.customers <= 0) continue
    const l = Math.min(sg.customers, stochasticRound(s, sg.customers * churnRate(s, id)))
    s.flags[`dealPremium_${id}`] = (s.flags[`dealPremium_${id}`] ?? 0) * (1 - l / sg.customers)
    sg.customers -= l
    lost += l
    push(reasons.customers, `Churned (${SEGMENTS[id].short}, ${pct(churnRate(s, id))}/mo)`, -l)
  }
  if (wonBy.length) highlights.push(`Won ${wonBy.join(', ')} customers from ${Math.round(leadsTotal)} leads.`)
  if (lost > 0) highlights.push(`${lost} customer${lost > 1 ? 's' : ''} churned.`)

  // ----- money -----
  const revenue = mrr(s)
  const pay = payroll(s)
  const oh = overhead(s)
  // Freelancing pays the bills but builds nothing.
  const freelance = s.founderFocus === 'freelance' ? freelancePay(s) : 0
  s.cash += revenue + freelance - pay - oh - s.marketing
  push(reasons.cash, 'Freelance work', freelance)
  push(reasons.cash, 'Revenue', revenue)
  push(reasons.cash, 'Salaries', -pay)
  push(reasons.cash, 'Office and tools', -oh)
  push(reasons.cash, 'Marketing', -s.marketing)
  const subs = mrr(s) - s.contractMrr
  push(reasons.mrr, 'Subscriptions', subs - (s.flags.lastSubs ?? 0))
  s.flags.lastSubs = subs
  push(reasons.mrr, 'Custom contracts', s.contractMrr - (s.flags.lastContract ?? 0))
  s.flags.lastContract = s.contractMrr

  // ----- people -----
  const runway = runwayMonths(s)
  const moraleFactors: [string, number][] = [
    ['Founder leadership', effectiveSkill(s, 'leadership') - 3],
    ['Tech debt frustration', -Math.max(0, s.debt - 55) * 0.4],
    ['Shipping pressure', s.engFocus === 'ship' ? -6 : s.engFocus === 'refactor' ? 3 : 0],
    ['Runway anxiety', runway < 4 ? -10 : 0],
    ['Funded company', s.stage === 'seed' ? 4 : 0],
    // Policy hook: office-first and wellbeing raise morale for everyone.
    ['Company policies', policyAdd(s, 'morale')],
  ]
  const before = avgMorale(s)
  const quitters: string[] = []
  for (const e of [...s.team]) {
    let target = 68
    for (const [label, v] of moraleFactors) {
      if (label === 'Shipping pressure' && e.role !== 'eng') continue
      if (label === 'Shipping pressure' && e.trait === 'hustler') continue
      target += v
    }
    if (e.trait === 'ambitious') target += s.month >= 12 && (s.stage === 'garage' || s.stage === 'bedroom') ? -12 : 3
    if (e.trait === 'tenx' && s.team.length > 6) target -= 8
    // Policy hook: sales-led frustrates engineers.
    if (e.role === 'eng') target += policyAdd(s, 'engMorale') + scenarioEffects(s).engMorale
    for (const [, v] of officeMorale(s, e)) target += v
    e.morale = clamp(e.morale + (target - e.morale) * 0.25 + between(s, -3, 3), e.trait === 'loyal' ? 45 : 0, 100)
    e.monthsIn += 1
    // Policy hook: equity-heavy comp makes people less likely to quit.
    if (e.morale < 35 && e.trait !== 'loyal' && chance(s, ((35 - e.morale) / 70) * policyMult(s, 'quit'))) {
      s.team = s.team.filter((x) => x.id !== e.id)
      forgetEmployee(s, e.id)
      s.flags.departures = (s.flags.departures ?? 0) + 1
      quitters.push(e.name)
    }
  }
  for (const [label, v] of moraleFactors) push(reasons.morale, label, v * 0.25)
  push(reasons.morale, 'Net change', avgMorale(s) - before)
  for (const q of quitters) {
    addMessage(s, { from: q, role: 'Resignation', tone: 'bad', subject: `${q} has resigned`, body: 'Morale was low for too long. They have accepted another offer.' })
    logDecision(s, `${q} quit`)
  }

  // ----- market -----
  // Policy hook: open source raises the reputation target. (Rival strength now moves via rivalTick.)
  s.reputation = clamp(s.reputation + ((30 + s.product * 0.4 - s.debt * 0.2 + policyAdd(s, 'reputation')) - s.reputation) * 0.08, 0, 100)

  // ----- investors -----
  const g = growthRate(s, 3)
  const parts: [string, number][] = [
    ['Baseline', 8],
    [`Home city: ${CITIES[s.homeCity].name}`, CITIES[s.homeCity].investorInterest],
    ['Growth (3-mo)', clamp(g * 180, -10, 40)],
    ['Revenue', Math.log10(1 + mrr(s)) * 7],
    ['Product', s.product * 0.12],
    ['Reputation', s.reputation * 0.1],
    ['Founder track record', (founderFundraising - 1) * 20 + s.founderRep * 0.15],
    ['Economy', ECON_INTEREST[s.economy]],
    ['Roadmap features', roadmapEffects(s).interest],
    ['Product idea', scenarioEffects(s).interest],
    ['AI hype', hasMod(s, 'ai_hype') ? 15 : 0],
  ]
  const interestTarget = clamp(parts.reduce((n, [, v]) => n + v, 0), 0, 100)
  const prevInterest = s.interest
  s.interest = clamp(s.interest + (interestTarget - s.interest) * 0.35, 0, 100)
  for (const [label, v] of parts) push(reasons.interest, `${label} (target)`, v)
  push(reasons.interest, 'Moved toward target', s.interest - prevInterest)

  // Raising the next round: investors only engage once you hit the stage's revenue bar.
  let termSheet = false
  const st = STAGES[s.stage]
  const atGate = mrr(s) >= st.gateMrr
  if (s.founderFocus === 'fundraise' && s.stage === 'bedroom') {
    s.raiseProgress = clamp(s.raiseProgress + 3, 0, 30)
    highlights.push('Investors are polite but clear: "Come back with customers and a team." Hire your first person first.')
  } else if (s.founderFocus === 'fundraise') {
    if (!vcAllowed(s)) highlights.push('Needs Fundraising 3 to pitch VCs. Practicing with friends and angels builds your skill.')
    if (!atGate) {
      s.raiseProgress = clamp(s.raiseProgress - 5, 0, 100)
      s.boardConfidence = clamp(s.boardConfidence + 4, 0, 100)
      highlights.push(`Investors want ${money(st.gateMrr)} MRR before a ${st.nextRaise}. Your updates kept the board calm.`)
    } else {
      const gainP = s.interest * 0.45 * founderFundraising * (s.interest < 25 ? 0.3 : 1) * freeTime * (s.stage === 'growth' ? 0.8 : 1)
      s.raiseProgress = clamp(s.raiseProgress + gainP, 0, 100)
      highlights.push(
        s.interest < 25
          ? 'Investors keep saying "come back when you have more traction".'
          : `${st.nextRaise} pipeline is ${Math.round(s.raiseProgress)}% of the way to a term sheet.`,
      )
      if (s.raiseProgress >= 100 && vcAllowed(s)) termSheet = true
    }
  } else {
    s.raiseProgress = clamp(s.raiseProgress - 5, 0, 100)
  }
  s.flags.departures = Math.max(0, (s.flags.departures ?? 0) - 0.34)

  // ----- close the month -----
  s.month += 1
  acquisitionTick(s, highlights)
  // The rival only notices you once you have customers.
  if (s.stage !== 'bedroom' || totalCustomers(s) > 0) rivalTick(s, highlights)
  const shipped = finishRoadmap(s)
  if (shipped) {
    highlights.push(shipped)
    addMessage(s, { from: 'Product team', role: 'Roadmap', tone: 'good', subject: 'Roadmap feature ready', body: shipped })
  }
  roadmapOffer(s)
  monthlyLearning(s)
  s.flags.hiresThisMonth = 0
  s.modifiers = s.modifiers.filter((m) => s.month < m.until)
  refreshCandidates(s)
  s.history.push(snapshot(s))
  ecosystemTick(s, highlights)
  const report = { month: s.month, reasons, highlights } as GameState['report'] & object

  if (termSheet) fireSystemEvent(s, 'term_sheet')
  drawEvents(s)
  // Company policy offer when the team first reaches 5, 10, 20 or 40 people.
  policyTick(s)
  storylineTick(s)
  if (s.flags.seekingBuyer && !s.ending) {
    s.flags.seekingBuyer = 0
    fireSystemEvent(s, mrr(s) >= 5_000 ? 'acquisition' : 'acquihire')
  }
  if (!s.ending) peopleTick(s, highlights)

  if (runwayMonths(s) < 4 && s.cash > 0 && s.month - (s.flags.runwayWarned ?? -10) >= 2) {
    s.flags.runwayWarned = s.month
    addMessage(s, {
      from: 'Your accountant', role: 'Finance', tone: 'warning',
      subject: `Runway: ${runwayLabel(runwayMonths(s))}`,
      body: `At the current burn of ${money(burn(s))} a month you run out of cash around ${monthLabel(s.month + Math.floor(runwayMonths(s)))}. Raising money takes months, cutting costs takes weeks. Pick one soon.`,
    })
  }

  if (s.cash < 0) {
    if (!s.flags.bridge && !pendingDecisions(s).some((m) => m.eventId === 'bridge')) fireSystemEvent(s, 'bridge')
    else if (s.flags.bridge) endGame(s, 'bankrupt')
  }

  if (s.month % 3 === 0 && !s.ending) report.quarter = quarterReview(s)
  if (!s.ending && s.seedRound && s.boardConfidence <= 10) endGame(s, 'fired')
  s.report = report
}

function quarterReview(s: GameState): QuarterReview {
  const q = s.history[Math.max(0, s.history.length - 4)]
  const now = snapshot(s)
  const lines = [
    `MRR ${money(q.mrr)} → ${money(now.mrr)}`,
    `Customers ${q.customers} → ${now.customers}`,
    `Cash ${money(q.cash)} → ${money(now.cash)} (runway ${runwayLabel(runwayMonths(s))})`,
    `Product ${Math.round(q.product)}% → ${Math.round(now.product)}%, tech debt ${Math.round(q.debt)} → ${Math.round(now.debt)}`,
    `Team ${s.team.length + 1} people, morale ${Math.round(now.morale)}`,
  ]
  const quarterNo = s.month / 3
  if (s.seedRound) {
    const r = s.seedRound
    const start = Math.max(3_000, r.startMrr)
    const t = clamp((s.month - r.startMonth) / (r.deadline - r.startMonth), 0, 1.5)
    const expected = start * Math.pow(r.targetMrr / start, t)
    const ratio = now.mrr / expected
    const delta = ratio >= 1 ? 8 : -Math.round((1 - ratio) * 45 * r.pressure + 4)
    s.boardConfidence = clamp(s.boardConfidence + delta, 0, 100)
    lines.push(`Plan: ${money(expected)} MRR by now (target ${money(r.targetMrr)} by ${monthLabel(r.deadline)})`)
    lines.push(`Board confidence ${s.boardConfidence} (${delta >= 0 ? '+' : ''}${delta})`)
    const tone = ratio >= 1 ? 'good' : s.boardConfidence < 35 ? 'bad' : 'warning'
    const verdict =
      ratio >= 1
        ? `${r.investor} is happy: you are ahead of plan.`
        : s.boardConfidence < 35
          ? `The board chair asks for a private call. "We need to talk about leadership." Get back on plan, fast.`
          : `You are behind plan. The board wants to see acceleration next quarter.`
    return { title: `Board meeting — Q${quarterNo}`, lines, verdict, tone }
  }
  // A first sale is progress; percentage growth needs a full quarter with a paid baseline.
  const firstRevenue = q.mrr === 0 && now.mrr > 0
  const enoughHistory = s.history.length >= 4 && now.month - q.month >= 3 && q.mrr > 0
  const g = enoughHistory ? Math.pow(now.mrr / q.mrr, 1 / 3) - 1 : 0
  const verdict =
    firstRevenue
      ? 'Your first paying customers are here. Keep building on that momentum.'
      : now.mrr > 0 && !enoughHistory
        ? 'Revenue is coming in. There is not enough history to judge growth yet.'
        : now.mrr === 0
          ? 'No revenue yet. That is fine early on, but the clock is ticking.'
          : g > 0.15
            ? `MRR is growing ${pct(g, 0)} a month. That is the kind of curve investors want.`
            : g > 0.05
              ? `Growing ${pct(g, 0)} a month: solid, but not yet exciting for investors.`
              : 'Growth has stalled. Something needs to change.'
  return { title: `Quarterly review — Q${quarterNo}`, lines, verdict, tone: firstRevenue || g > 0.1 ? 'good' : now.mrr === 0 || !enoughHistory ? 'info' : 'warning' }
}

// ---------- advice for the player ----------

export interface Tip {
  tone: 'info' | 'warning' | 'bad' | 'good'
  text: string
}

export function advisorTips(s: GameState): Tip[] {
  const tips: Tip[] = []
  if (s.roadmap?.offer?.length) tips.push({ tone: 'info', text: 'Your quarterly roadmap draft is open. Pick a feature or skip this quarter; End month is still available.' })
  const runway = runwayMonths(s)
  const seg = s.segments[s.targetSegment]
  const meta = SEGMENTS[s.targetSegment]
  const gate = STAGES[s.stage].gateMrr
  if (runway < 6 && s.founderFocus !== 'fundraise')
    tips.push({ tone: 'bad', text: `Runway is ${runwayLabel(runway)}. ${mrr(s) >= gate ? 'A term sheet takes a few months of fundraising. Start now, or cut costs.' : `Investors want ${money(gate)} MRR before the ${STAGES[s.stage].nextRaise}. Cut costs or grow fast.`}` })
  if (s.founderFocus === 'fundraise' && mrr(s) >= gate && s.interest < 25)
    tips.push({ tone: 'warning', text: `Investor interest is only ${Math.round(s.interest)}. Fundraising crawls below 25. Growth and revenue raise interest.` })
  const time = founderTime(s)
  if (time.free < 60)
    tips.push({ tone: time.free < 35 ? 'bad' : 'warning', text: `Only ${time.free}% of your week is free; the rest goes to running things yourself. Appoint heads of department (Team) to get your time back.` })
  const full = (['eng', 'sales', 'support'] as const).filter((r) => s.candidates.some((c) => c.role === r) && !s.offices.some((o) => freeSeat(s, o.id, r)))
  if (full.length && s.month >= 1)
    tips.push({ tone: 'info', text: `No free ${full.map((r) => (r === 'eng' ? 'engineering' : r)).join(' or ')} seats. Build a room to hire more.` })
  if (s.debt >= 45)
    tips.push({ tone: 'warning', text: `Tech debt (${Math.round(s.debt)}) is slowing engineering by ${Math.round(s.debt / 2)}% and adding ${pct(churnParts(s, s.targetSegment).debt)} monthly churn.` })
  if (s.product < 30 && s.month >= 2)
    tips.push({ tone: 'info', text: 'The product is still thin. Customers convert poorly until it is more complete.' })
  if (s.targetSegment === 'ent' && s.product < 55)
    tips.push({ tone: 'warning', text: 'Enterprise buyers mostly ignore products under 55% complete.' })
  if (seg.known >= 30 && s.prices[s.targetSegment] > seg.wtp * 1.05)
    tips.push({ tone: 'warning', text: `Your price looks high for ${meta.name.toLowerCase()}. Expect weak conversion and extra churn.` })
  else if (seg.known < 30 && s.month >= 2)
    tips.push({ tone: 'info', text: `You don't know what ${meta.name.toLowerCase()} will pay yet. Talking to customers reveals it.` })
  if (supportLoad(s) > supportCapacity(s) * 0.9)
    tips.push({ tone: 'warning', text: `Support is stretched (load ${Math.round(supportLoad(s))}, capacity about ${Math.round(supportCapacity(s))}; bigger customers need more help). Slow support raises churn.` })
  if (s.insight < 25 && s.month >= 3)
    tips.push({ tone: 'info', text: 'Customer insight is low. A month of customer interviews improves conversion for every deal.' })
  if (avgMorale(s) < 45 && s.team.length > 0)
    tips.push({ tone: 'bad', text: `Team morale is ${Math.round(avgMorale(s))}. People below 35 may quit.` })
  if (s.seedRound)
    tips.push({ tone: s.boardConfidence < 40 ? 'bad' : 'info', text: `Board target: ${money(s.seedRound.targetMrr)} MRR by ${monthLabel(s.seedRound.deadline)}. Board confidence ${s.boardConfidence}.` })
  if (tips.length === 0) tips.push({ tone: 'good', text: 'Nothing urgent. Keep an eye on growth and runway.' })
  return tips.slice(0, 5)
}

export function recap(s: GameState): string[] {
  const lines = [
    `${s.companyName}, ${monthLabel(s.month)} (month ${s.month + 1}), chapter ${STAGES[s.stage].chapter}: ${STAGES[s.stage].name}. Goal: ${STAGES[s.stage].goal}`,
    `Cash ${money(s.cash)}, runway ${runwayLabel(runwayMonths(s))}, MRR ${money(mrr(s))}, ${totalCustomers(s)} customer${totalCustomers(s) === 1 ? "" : "s"}.`,
    `You are focused on ${focusLabel(s.founderFocus).toLowerCase()}, engineering is ${engLabel(s.engFocus).toLowerCase()}, selling to ${SEGMENTS[s.targetSegment].name.toLowerCase()} at ${money(s.prices[s.targetSegment])}/mo.`,
  ]
  const recent = s.log.slice(-3).map((l) => `${monthLabel(l.month)}: ${l.text}`)
  if (recent.length) lines.push(`Recent decisions: ${recent.join('; ')}.`)
  const pending = pendingDecisions(s).filter((m) => m.eventId !== 'rival_move').length
  if (pending) lines.push(`${pending} decision${pending > 1 ? 's' : ''} waiting in your inbox.`)
  return lines
}

export const FOCUS_OPTIONS: { id: FounderFocus; label: string; hint: string }[] = [
  { id: 'build', label: 'Build', hint: 'Write code with the team. Faster product progress.' },
  { id: 'sell', label: 'Sell', hint: 'Do demos and close deals. More leads and customers.' },
  { id: 'customers', label: 'Talk to customers', hint: 'Interviews. Reveals demand and willingness to pay; improves conversion.' },
  { id: 'fundraise', label: 'Fundraise', hint: 'Pitch investors. Builds toward a term sheet (after seed: keeps the board happy).' },
  { id: 'recruit', label: 'Recruit', hint: 'More and better candidates next month.' },
  { id: 'freelance', label: 'Freelance', hint: 'Take client work to pay the bills. Earns cash, but nothing gets built or sold.' },
]

export const ENG_OPTIONS: { id: EngFocus; label: string; hint: string }[] = [
  { id: 'ship', label: 'Ship fast', hint: 'Most features, lots of tech debt, engineers get tired.' },
  { id: 'balanced', label: 'Balanced', hint: 'Steady features, debt roughly flat.' },
  { id: 'refactor', label: 'Fix & refactor', hint: 'Few features, pays tech debt down, engineers are happier.' },
]

export const focusLabel = (f: FounderFocus) => FOCUS_OPTIONS.find((o) => o.id === f)!.label
export const engLabel = (f: EngFocus) => ENG_OPTIONS.find((o) => o.id === f)!.label

export { monthlyCosts }
