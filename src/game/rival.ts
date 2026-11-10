import { ecosystemRivalMove } from './ecosystem.ts'
import { addMessage, mrr } from './core.ts'
import { CITIES, forgetEmployee } from './offices.ts'
import { money, monthLabel } from './format.ts'
import { clamp, pick, rand } from './rng.ts'
import type { EventDef } from './events.ts'
import type { CityId, GameState, Segment } from './types.ts'

export type RivalMove = 'raise' | 'enterprise' | 'price' | 'poach' | 'office' | 'launch' | 'copy' | 'customers' | 'acquire' | 'ipo'
export interface RivalPlan {
  move: RivalMove
  month: number
  announced: number
  target: Segment
  city?: CityId
  employeeId?: string
  employeeName?: string
  cost: number
  counter?: 'defend' | 'build' | 'ignore'
}
export interface RivalEffect {
  kind: 'pressure' | 'churn' | 'wom' | 'hiring'
  until: number
  amount: number
  target?: Segment
  city?: CityId
}
const marketName = { smb: 'small business', mid: 'mid-sized business', ent: 'enterprise' }
export function rivalMoveLabel(p: RivalPlan): string {
  switch (p.move) {
    case 'raise': return 'funding round'
    case 'enterprise': return 'enterprise tier launch'
    case 'price': return `${marketName[p.target]} price cut`
    case 'poach': return `offer to hire ${p.employeeName ?? 'your best engineer'}`
    case 'office': return `office opening in ${p.city ? CITIES[p.city].name : 'your city'}`
    case 'launch': return 'big launch event'
    case 'copy': return 'copy of your newest feature'
    case 'customers': return `attack on your top ${marketName[p.target]} customers`
    case 'acquire': return 'purchase of a smaller competitor'
    case 'ipo': return 'IPO rumours'
  }
}
export function rivalCounterLabel(p: RivalPlan): string {
  if (p.counter === 'build') return p.move === 'poach' ? 'Keep them with a pay rise' : 'Counter-launch'
  if (p.counter === 'ignore') return 'Ignore'
  if (p.counter === 'defend') return p.move === 'poach' || p.move === 'office' ? 'Retention bonuses' : 'Customer discounts'
  return 'No response yet'
}
export function rivalEffect(s: GameState, kind: RivalEffect['kind'], target?: Segment, city?: CityId): number {
  return (s.rivalEffects ?? []).filter((e) => e.kind === kind && s.month < e.until && (!e.target || e.target === target) && (!e.city || e.city === city)).reduce((n, e) => n + e.amount, 0)
}

function announce(s: GameState) {
  const top = (['smb', 'mid', 'ent'] as Segment[]).sort((a, b) => s.segments[b].customers * s.prices[b] - s.segments[a].customers * s.prices[a])[0]
  const engineer = s.team.filter((e) => e.role === 'eng' && e.trait !== 'loyal').sort((a, b) => b.skill - a.skill)[0]
  const moves: RivalMove[] = ['price', 'launch']
  if (s.product >= 25) moves.push('copy')
  if (s.month >= 6 && engineer) moves.push('poach')
  if (s.stage !== 'garage') moves.push('enterprise', 'office', 'raise')
  if (s.segments[top].customers > 0) moves.push('customers')
  if (s.stage === 'seriesB' || s.stage === 'growth') moves.push('acquire')
  if (s.stage === 'growth') moves.push('ipo')
  const move = !s.competitor.funded && s.month >= 6 ? 'raise' : pick(s, moves)
  const p: RivalPlan = {
    move, announced: s.month, month: s.month + (rand(s) < 0.5 ? 2 : 3),
    target: move === 'enterprise' ? 'ent' : top === 'smb' && !s.segments.smb.customers ? s.targetSegment : top,
    cost: Math.round(Math.max(1000, Math.min(30_000, mrr(s) * 0.035)) / 100) * 100,
  }
  if (move === 'poach' && engineer) {
    p.employeeId = engineer.id
    p.employeeName = engineer.name
    p.cost = Math.round(engineer.salary * 0.5)
  }
  if (move === 'office') p.city = pick(s, s.offices).city
  s.rivalPlan = p
  rivalEvent.fire(s)
}

export const rivalEvent: EventDef = {
  id: 'rival_move', weight: () => 0,
  fire(s) {
    const p = s.rivalPlan
    if (!p) return
    const staff = p.move === 'poach' || p.move === 'office'
    const threat: Record<RivalMove, string> = {
      raise: 'Their strength will jump after the round.',
      enterprise: 'Winning enterprise customers will be harder for 3 months.',
      price: `Winning ${marketName[p.target]} customers will be harder for 3 months.`,
      poach: `${p.employeeName} will leave unless you counter.`,
      office: 'Candidates in that city will have lower skills for 3 months.',
      launch: 'Your word of mouth leads will fall by 30% for 2 months.',
      copy: 'They will copy your newest feature and compete harder in this market for 3 months.',
      customers: `An extra 1% of your ${marketName[p.target]} customers may leave each month for 2 months.`,
      acquire: 'Their strength will jump after the purchase.',
      ipo: 'The attention will boost their strength.',
    }
    addMessage(s, {
      from: 'Market watch', role: 'Rival plans', tone: 'warning', eventId: 'rival_move', params: { month: p.month },
      subject: `${s.competitor.name}: ${rivalMoveLabel(p)} in ${monthLabel(p.month)}`,
      body: `${s.competitor.name} has announced its next move: ${rivalMoveLabel(p)} in ${monthLabel(p.month)} (${p.month - s.month} months away). ${threat[p.move]}\n\nChoose a response before then. No answer means ignore. Costs are paid now; protection applies when the move happens.`,
      choices: [
        { id: 'defend', label: `${staff ? 'Pay retention bonuses' : 'Offer annual customer discounts'} (${money(p.cost)})`, hint: staff ? 'Prevents this poach, or halves the hiring penalty.' : 'Halves this move’s effect. Customers stay for the move instead of leaving for the rival.' },
        { id: 'build', label: p.move === 'poach' ? 'Offer a 15% pay rise' : 'Prepare a counter-launch (2 product points)', hint: p.move === 'poach' ? 'Prevents this poach; their monthly salary rises 15% now.' : 'Spend 2 product points now to halve this move’s effect.' },
        { id: 'ignore', label: 'Ignore (free)', hint: 'The rival’s move takes full effect.' },
      ],
    })
  },
  resolve(s, choice, params) {
    const p = s.rivalPlan
    if (!p || p.month !== Number(params.month) || s.month >= p.month || p.counter) return 'That plan has already closed.'
    if (choice === 'defend') {
      if (s.cash < p.cost) { p.counter = 'ignore'; return 'Not enough cash. The move will be ignored; no money spent.' }
      s.cash -= p.cost
    } else if (choice === 'build') {
      if (p.move === 'poach') {
        const e = s.team.find((e) => e.id === p.employeeId)
        if (e) e.salary = Math.round(e.salary * 1.15)
      } else {
        if (s.product < 2) { p.counter = 'ignore'; return 'Not enough product progress. The move will be ignored.' }
        s.product -= 2
      }
    } else if (choice !== 'ignore') return 'Unknown response; no changes made.'
    p.counter = choice
    return `${rivalCounterLabel(p)} chosen for ${monthLabel(p.month)}.`
  },
}

/** Called after the calendar advances, before candidates and the month snapshot. */
export function rivalTick(s: GameState, highlights: string[]) {
  s.rivalEffects = (s.rivalEffects ?? []).filter((e) => s.month < e.until)
  const p = s.rivalPlan
  if (!p) { announce(s); return }
  if (s.month < p.month) return
  p.counter ??= 'ignore'
  for (const msg of s.inbox) if (msg.eventId === 'rival_move' && !msg.resolved) {
    msg.resolved = 'ignore'
    msg.result = 'No response before the move. Treated as ignore.'
  }
  const scale = p.counter === 'ignore' ? 1 : 0.5
  const add = (kind: RivalEffect['kind'], months: number, amount: number, target?: Segment, city?: CityId) => {
    s.rivalEffects!.push({ kind, until: s.month + months, amount: amount * scale, target, city })
  }
  // Replace passive monthly growth with discrete moves of comparable total power.
  let strength = (p.month - p.announced) * (s.competitor.funded ? 2.7 : 1.3)
  let effect = ''
  switch (p.move) {
    case 'raise':
      strength = (strength + (s.competitor.funded ? 2 : 10)) * scale
      s.competitor.funded = true
      effect = 'Their new funding increased their strength.'
      break
    case 'acquire': case 'ipo':
      strength = (strength + 3) * scale
      effect = 'Their strength increased.'
      break
    case 'enterprise': case 'price': case 'copy':
      add('pressure', 3, 12, p.target)
      effect = `${marketName[p.target]} competition rises by ${12 * scale} for 3 months.`
      break
    case 'customers':
      add('churn', 2, 0.01, p.target)
      effect = `Extra ${1 * scale}% monthly customer loss in ${marketName[p.target]} for 2 months.`
      break
    case 'launch':
      add('wom', 2, 0.3)
      effect = `Word of mouth leads fall ${30 * scale}% for 2 months.`
      break
    case 'office':
      add('hiring', 3, 0.15, undefined, p.city)
      effect = `Candidate skills in ${p.city ? CITIES[p.city].name : 'your city'} fall by ${0.15 * scale} for 3 months.`
      break
    case 'poach': {
      const e = s.team.find((e) => e.id === p.employeeId)
      if (e && e.trait !== 'loyal' && p.counter === 'ignore') {
        s.team = s.team.filter((x) => x.id !== e.id)
        forgetEmployee(s, e.id)
        s.flags.departures = (s.flags.departures ?? 0) + 1
        effect = `${e.name} left to join them.`
      } else effect = e ? `${e.name} stayed.` : 'Their target had already left your company.'
      break
    }
  }
  ecosystemRivalMove(s, p.move)
  const previousStrength = Math.round(s.competitor.strength)
  s.competitor.strength = clamp(s.competitor.strength + strength, 0, 90)
  const line = `${s.competitor.name}: ${rivalMoveLabel(p)} happened. ${effect} Strength ${previousStrength} → ${Math.round(s.competitor.strength)}. Response: ${rivalCounterLabel(p)}.`
  highlights.push(line)
  addMessage(s, { from: 'Market watch', role: 'Rival news', tone: 'info', subject: `${s.competitor.name}: move completed`, body: line })
  announce(s)
}
