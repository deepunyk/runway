// Onboarding: the guided first chapter, "next steps" suggestions and plain-words month explanations.
// Pure game-state logic (no UI). Progress lives in s.flags so it survives reloads:
//   tutorial      1 when this company runs the guided tutorial (first company of a career)
//   tutorialStep  index into STEP_IDS
//   tutorialStepAt  month the current step started
//   tutorialMark  a number remembered when the step started (the price, for the pricing step)
//   tutorialDone  1 once finished or skipped
//   introSeen     1 once the story cards were dismissed
//   explainSeen   month of the last "What happened" card dismissed
//   cashWarnSeen  month the "cash is short, freelance" interruption was dismissed
import { SEGMENTS, STAGES } from './data.ts'
import { mrr, runwayMonths, totalCustomers } from './core.ts'
import { pendingDecisions } from './events.ts'
import { money, runwayLabel } from './format.ts'
import { founderTime, freeSeat } from './offices.ts'
import { enterpriseAllowed } from './skills.ts'
import type { GameState, RoomType, Segment } from './types.ts'

/** Something in the office the guide can point at. */
export type GuideTarget = { kind: 'room'; roomType: RoomType } | { kind: 'founder' } | { kind: 'reception' }
/** HUD controls the guide can pulse (and the tutorial can lock). */
export type HudTarget = 'product' | 'end' | 'hire' | 'market' | 'build' | 'inbox' | 'team' | 'stats'
/** What tapping a suggestion does: open a panel, start building, or end the month. */
export type GuideAction = HudTarget | 'founder'

// The first company starts alone in a bedroom (see newGame): build it yourself, learn the price, sell, hire, then raise.
export const STEP_IDS = ['skills', 'product', 'build', 'customers', 'price', 'sell', 'firstCustomer', 'hire', 'raise', 'solo'] as const
export type StepId = (typeof STEP_IDS)[number]

/** Step index from which each HUD control is available during the tutorial. */
const UNLOCK: Record<HudTarget, StepId> = {
  product: 'product', inbox: 'product', end: 'build', market: 'price', hire: 'hire', build: 'raise', team: 'solo', stats: 'solo',
}

export const PRODUCT_MILESTONES: { at: number; label: string; blurb: string }[] = [
  { at: 25, label: 'Prototype', blurb: 'It works end to end. Small businesses buy far more readily.' },
  { at: 35, label: 'Solid', blurb: 'Mid-market buyers take it seriously.' },
  { at: 55, label: 'Enterprise-ready', blurb: 'Big companies stop ignoring you.' },
]

export function productStage(product: number) {
  const reached = PRODUCT_MILESTONES.filter((m) => product >= m.at)
  const next = PRODUCT_MILESTONES.find((m) => product < m.at) ?? null
  return { name: reached.length ? reached[reached.length - 1].label : 'Idea', next }
}

export function tutorialActive(s: GameState) {
  return !!s.flags.tutorial && !s.flags.tutorialDone
}

export function currentStep(s: GameState): StepId | null {
  return tutorialActive(s) ? STEP_IDS[Math.min(s.flags.tutorialStep ?? 0, STEP_IDS.length - 1)] : null
}

/** False while the tutorial hasn't reached the step that introduces this control. */
export function unlocked(s: GameState, hud: HudTarget) {
  if (!tutorialActive(s)) return true
  if (hud === 'market' && s.targetSegment === 'ent' && !enterpriseAllowed(s) && (s.flags.tutorialStep ?? 0) >= STEP_IDS.indexOf('customers')) return true
  return (s.flags.tutorialStep ?? 0) >= STEP_IDS.indexOf(UNLOCK[hud])
}

const segName = (s: GameState, seg: Segment = s.targetSegment) => SEGMENTS[seg].name.toLowerCase()

/** "roughly $100–$140 a month" once you know a market well enough, else null. */
export function priceHint(s: GameState, seg: Segment = s.targetSegment): string | null {
  if (s.segments[seg].known < 30) return null
  return `roughly ${wtpLabel(s, seg).replace('/mo', ' a month')}`
}

function everHadCustomers(s: GameState) {
  return totalCustomers(s) > 0 || s.history.some((h) => h.customers > 0)
}

/** Steps that complete on their own from game state. Steps not listed here need a click (ackStep) or a UI event. */
function stepDone(s: GameState, id: StepId): boolean {
  const at = s.flags.tutorialStepAt ?? 0
  switch (id) {
    case 'skills': return !!s.flags.skillsSeen
    case 'build': return s.month > at && s.founderFocus === 'build'
    case 'customers': return s.segments[s.targetSegment].known >= 30
    case 'price': return s.prices[s.targetSegment] !== (s.flags.tutorialMark ?? s.prices[s.targetSegment])
    case 'sell': return everHadCustomers(s)
    case 'hire': return s.log.some((l) => l.text.startsWith('Hired '))
    case 'raise': return (s.founderFocus === 'fundraise' && s.stage !== 'bedroom') || (s.stage !== 'garage' && s.stage !== 'bedroom')
    default: return false
  }
}

/** True when the current step's goal is already met (advanceTutorial would move on). */
export function stepComplete(s: GameState): boolean {
  const id = currentStep(s)
  return !!id && stepDone(s, id)
}

function enterStep(s: GameState, i: number) {
  s.flags.tutorialStep = i
  s.flags.tutorialStepAt = s.month
  s.flags.tutorialMark = s.prices[s.targetSegment]
}

/** Moves past every step whose goal is already met. Returns true when something changed. */
export function advanceTutorial(s: GameState): boolean {
  let changed = false
  for (let guard = 0; guard < STEP_IDS.length; guard++) {
    const id = currentStep(s)
    if (!id || !stepDone(s, id)) break
    enterStep(s, (s.flags.tutorialStep ?? 0) + 1)
    changed = true
  }
  return changed
}

/** Completes the current step if it is `id` (button clicks and UI events such as opening a panel). */
export function ackStep(s: GameState, id: StepId) {
  if (currentStep(s) !== id) return
  if (id === 'solo') {
    s.flags.tutorialDone = 1
    return
  }
  enterStep(s, (s.flags.tutorialStep ?? 0) + 1)
  advanceTutorial(s)
}

export function startTutorial(s: GameState) {
  s.flags.tutorial = 1
  s.flags.tutorialDone = 0
  enterStep(s, 0)
}

export function skipTutorial(s: GameState) {
  s.flags.tutorialDone = 1
}

export interface StepView {
  id: StepId
  title: string
  text: string
  why: string
  /** HUD control to pulse. */
  hud?: HudTarget
  /** Office object to point at. */
  world?: GuideTarget
  /** Shown for steps you finish by clicking. */
  button?: string
  celebrate?: boolean
  /** A warning shown in place of the step (its button dismisses it for this month). */
  interrupt?: boolean
  action?: GuideAction
  actionLabel?: string
}

export function stepView(s: GameState): StepView | null {
  const id = currentStep(s)
  if (!id) return null
  if (id === 'skills') return { id, title: 'Meet your founder', text: 'Your skills are low. Everything you do teaches you. Hire people to cover what you’re bad at.', why: 'Tap the founder to see your skills, how they grow and useful items.', world: { kind: 'founder' }, button: 'Got it' }
  const n = STEP_IDS.indexOf(id) + 1
  const total = STEP_IDS.length
  const title = `Step ${n} of ${total}`
  const pend = pendingDecisions(s).length
  const waiting = pend > 0 ? `Someone needs a decision first: tap the “!” in the office (or Inbox).` : ''
  const hint = priceHint(s)
  const target = segName(s)
  if ((id === 'price' || id === 'sell' || id === 'customers') && s.targetSegment === 'ent' && !enterpriseAllowed(s)) {
    return { id, title: 'Enterprise needs a sales specialist',
      text: 'Enterprise sales need Sales 4 or a Head of Sales. You cannot win these buyers yet.',
      why: 'Open Market and sell to small businesses or mid-market while you build your sales skills. Your original company idea stays the same.',
      hud: 'market', action: 'market', actionLabel: 'Choose an early market' }
  }
  const endText = (doing: string) => waiting || `Press End month. Time only moves when you say so. (${doing})`
  const endHud: HudTarget = pend ? 'inbox' : 'end'
  // Interruption: about to run out of money early on. Freelancing pays the bills.
  const rw = runwayMonths(s)
  const short = (s.stage === 'bedroom' || s.stage === 'garage') && s.month >= 1 && rw < 2 && id !== 'firstCustomer' && id !== 'product' && id !== 'solo'
  if (short && s.founderFocus === 'freelance') {
    return {
      id, title: 'Cash is short', text: endText('You’re freelancing this month.'),
      why: `Runway ${runwayLabel(rw)}. Freelance until you have a couple of months of cash, then get back to the plan.`,
      hud: endHud, interrupt: true,
    }
  }
  if (short && s.flags.cashWarnSeen !== s.month) {
    return {
      id, title: 'Cash is short', text: `Your money runs out in ${runwayLabel(rw)}. Click yourself and pick Freelance for a month.`,
      why: 'Client work pays your rent, but nothing gets built or sold that month. Switch back right after.',
      world: { kind: 'founder' }, button: 'Not now', interrupt: true,
    }
  }
  const alone = s.team.length === 0
  switch (id) {
    case 'product':
      return {
        id, title, text: `That bar is your product. It’s ${Math.round(s.product)}% built. Nobody buys ${Math.round(s.product)}%.`,
        why: alone
          ? 'It’s just you, so you write the code. The more complete it is, the more people buy. Tap the bar any time for details.'
          : 'Engineers build it every month. The more complete it is, the more people buy. Tap the bar any time for details.',
        hud: 'product', world: alone ? undefined : { kind: 'room', roomType: 'eng' }, button: 'Got it',
      }
    case 'build':
      return s.founderFocus !== 'build'
        ? {
            id, title, text: 'Click yourself and pick Build: you write the code this month.',
            why: 'Your focus is this month’s bet. Switching it from month to month is the game.',
            world: { kind: 'founder' },
          }
        : {
            id, title, text: endText('You’re coding this month.'),
            why: 'Your focus is this month’s bet: you’ve picked Build, so you spend the month writing code.',
            hud: endHud,
          }
    case 'customers':
      return s.founderFocus !== 'customers'
        ? {
            id, title, text: 'Click yourself. Choose Talk to customers to learn what people will actually pay.',
            why: `Product ${Math.round(s.product)}%. Before you sell, find out who wants this and what they’d pay.`,
            world: { kind: 'founder' },
          }
        : {
            id, title, text: endText('You’re interviewing customers.'),
            why: 'A month of interviews reveals what each market will pay (see Market).',
            hud: endHud,
          }
    case 'price':
      return {
        id, title, text: `Now you know what they’ll pay${hint ? `: ${target} will pay ${hint}` : ''}. Set your price in Market.`,
        why: `Price a little under what they’d pay and more of them sign. Price above it and they walk. You charge ${money(s.prices[s.targetSegment])} now.`,
        hud: 'market', button: 'Keep this price',
      }
    case 'sell':
      return s.founderFocus !== 'sell'
        ? {
            id, title, text: 'It’s rough, but early adopters will try it. Switch to Sell and go get customer number one.',
            why: `Nobody sells unless you do. You’ll pitch ${target} at ${money(s.prices[s.targetSegment])} a month.`,
            world: { kind: 'founder' },
          }
        : {
            id, title, text: endText('You’re out selling.'),
            why: 'Sales take time. Keep selling until someone signs.',
            hud: endHud,
          }
    case 'firstCustomer':
      return {
        id, title: 'First customer!', text: `First customer! That’s MRR: money that comes back every month. You make ${money(mrr(s))} a month now.`,
        why: 'MRR means monthly recurring revenue. And now that someone pays, people want to work with you: candidates will knock.',
        button: 'Nice!', celebrate: true,
      }
    case 'hire':
      return s.candidates.length === 0
        ? {
            id, title, text: endText('Candidates show up at the start of a month.'),
            why: 'Now that you have a paying customer, people will apply. Keep selling meanwhile.',
            hud: endHud,
          }
        : {
            id, title, text: 'Someone’s at the door. Hire them before you burn out.',
            why: s.stage === 'bedroom'
              ? 'Two people don’t fit in your bedroom: your first hire moves you into a garage, where you build rooms with desks for more people.'
              : 'Each hire needs a free desk in a matching room: engineers sit in an engineering pod; sales and support need their own rooms (Build).',
            hud: 'hire', world: { kind: 'reception' },
          }
    case 'raise':
      return {
        id, title, text: 'Cash is draining. Switch to Fundraise and pitch for a seed round.',
        why: `Runway ${runwayLabel(rw)}: that’s how long your cash lasts. Investor interest is ${Math.round(s.interest)}${s.interest < 25 ? ' (pitching crawls below 25; more customers raise it)' : ''}. Pitching fills a pipeline toward a term sheet.`,
        world: { kind: 'founder' },
      }
    case 'solo':
      return {
        id, title: 'You’re on your own', text: `That’s the loop. Your goal this chapter: ${STAGES[s.stage].goal}`,
        why: 'Keep switching focus as you need: build, sell, talk to customers, pitch. The Next steps card suggests what to do.',
        button: 'Let’s go',
      }
  }
}

// ---------- after the tutorial: suggested next steps ----------

export interface Suggestion {
  id: string
  text: string
  action: GuideAction
  world?: GuideTarget
  tone: 'info' | 'warning' | 'bad' | 'good'
}

export function nextSteps(s: GameState): Suggestion[] {
  const out: Suggestion[] = []
  const pend = pendingDecisions(s).length
  const runway = runwayMonths(s)
  const customers = totalCustomers(s)
  const seg = s.segments[s.targetSegment]
  if (pend) out.push({ id: 'decide', tone: 'warning', action: 'inbox', text: `${pend} decision${pend > 1 ? 's' : ''} waiting: look for the “!”` })
  if (s.targetSegment === 'ent' && !enterpriseAllowed(s))
    out.push({ id: 'enterprise-locked', tone: 'bad', action: 'market', text: 'Enterprise sales need Sales 4 or a Head of Sales. Choose an early market you can sell to.' })
  if (runway < 6 && s.founderFocus !== 'fundraise' && s.founderFocus !== 'freelance' && s.stage !== 'bedroom')
    out.push({ id: 'runway', tone: 'bad', action: 'founder', world: { kind: 'founder' }, text: `Cash runs out in ${runwayLabel(runway)}. ${runway < 3 ? 'Freelance to stay alive, f' : 'F'}undraise, or cut costs.` })
  if (s.stage === 'bedroom' && runway < 3 && s.founderFocus !== 'freelance')
    out.push({ id: 'freelance', tone: 'bad', action: 'founder', world: { kind: 'founder' }, text: `Money runs out in ${runwayLabel(runway)}. Freelance for a month to pay the bills.` })
  if (seg.known < 30 && s.founderFocus !== 'customers')
    out.push({ id: 'learn', tone: 'info', action: 'founder', world: { kind: 'founder' }, text: `You don’t know what ${segName(s)} will pay. Talk to customers.` })
  if (customers === 0 && s.product >= 10 && s.founderFocus !== 'sell')
    out.push({ id: 'sell', tone: 'info', action: 'founder', world: { kind: 'founder' }, text: 'No customers yet and the product is usable. Focus on Sell.' })
  if (s.product < 30)
    out.push({ id: 'build', tone: 'info', action: 'product', world: { kind: 'room', roomType: 'eng' }, text: `Product is ${Math.round(s.product)}% built. Keep building: ${s.team.length ? 'more engineers, or ' : ''}your Build focus.` })
  if (s.debt >= 45 && s.engFocus !== 'refactor')
    out.push({ id: 'debt', tone: 'warning', action: 'product', world: { kind: 'room', roomType: 'eng' }, text: `Tech debt is ${Math.round(s.debt)} and slowing everyone. Set engineering to Fix & refactor for a month.` })
  const roles = ['eng', 'sales', 'support'] as const
  const hireable = s.candidates.filter((c) => freeSeat(s, c.officeId, c.role))
  const blocked = roles.filter((r) => s.candidates.some((c) => c.role === r) && !s.offices.some((o) => freeSeat(s, o.id, r)))
  if (s.stage === 'bedroom' && s.candidates.length)
    out.push({ id: 'first-hire', tone: 'good', action: 'hire', world: { kind: 'reception' }, text: 'Someone wants to join. Your first hire moves you into a garage.' })
  else if (hireable.length && runway >= 6)
    out.push({ id: 'hire', tone: 'info', action: 'hire', world: { kind: 'reception' }, text: `${hireable.length} candidate${hireable.length > 1 ? 's' : ''} at the entrance with a free desk. Hire to grow.` })
  else if (blocked.length && runway >= 8 && s.stage !== 'bedroom')
    out.push({ id: 'room', tone: 'info', action: 'build', text: `No free ${blocked.map((r) => (r === 'eng' ? 'engineering' : r)).join(' or ')} desks. Build a room to hire more.` })
  if (s.stage === 'garage' && customers > 0 && s.interest >= 25 && s.founderFocus !== 'fundraise' && !out.some((x) => x.id === 'runway'))
    out.push({ id: 'raise', tone: 'good', action: 'founder', world: { kind: 'founder' }, text: `Investor interest is ${Math.round(s.interest)}. Switch to Fundraise to chase a seed round.` })
  if (founderTime(s).free < 60)
    out.push({ id: 'heads', tone: 'warning', action: 'team', text: `Only ${founderTime(s).free} hours remain for your focus. Appoint heads of department (Team).` })
  if (seg.known >= 30 && s.prices[s.targetSegment] > seg.wtp * 1.05)
    out.push({ id: 'price', tone: 'warning', action: 'market', text: `Your price looks high for ${segName(s)}. Check Market.` })
  out.push({ id: 'end', tone: 'info', action: 'end', text: 'Happy with the plan? End the month.' })
  return out.slice(0, 3)
}

export function garageChecklist(s: GameState): { label: string; done: boolean }[] {
  return [
    { label: 'Learn the price', done: s.segments[s.targetSegment].known >= 30 },
    { label: 'First customer', done: everHadCustomers(s) },
    { label: '3 customers', done: totalCustomers(s) >= 3 || s.history.some((h) => h.customers >= 3) },
    { label: 'Term sheet', done: s.stage !== 'garage' },
  ]
}

// ---------- the first months, in plain words ----------

export function monthStory(s: GameState): string[] {
  const r = s.report
  const prev = s.history[s.history.length - 2]
  if (!r || !prev) return []
  const lines: string[] = []
  const engineers = s.team.filter((e) => e.role === 'eng').length
  const dp = s.product - prev.product
  const builders = engineers ? `${engineers} engineer${engineers === 1 ? '' : 's'}${s.founderFocus === 'build' ? ' and you' : ''} kept building` : s.founderFocus === 'build' ? 'you wrote the code yourself' : 'you were busy with other things, so it barely moved'
  lines.push(`Product ${Math.round(prev.product)}% → ${Math.round(s.product)}% (+${dp.toFixed(1)}): ${builders}.`)
  const won = r.reasons.customers.filter((x) => x.value > 0).reduce((n, x) => n + x.value, 0)
  const lost = -r.reasons.customers.filter((x) => x.value < 0).reduce((n, x) => n + x.value, 0)
  const top = [...r.reasons.customers].filter((x) => x.value > 0).sort((a, b) => b.value - a.value)[0]
  const source = top ? (top.label.startsWith('Founder selling') ? 'your own pitching' : top.label.toLowerCase()) : ''
  if (Math.round(won) > 0) lines.push(`You won ${Math.round(won)} customer${Math.round(won) === 1 ? '' : 's'}${source ? `, mostly from ${source}` : ''}.`)
  else if (s.targetSegment === 'ent' && !enterpriseAllowed(s)) lines.push('No enterprise sales: you need Sales 4 or a Head of Sales. Choose a smaller market while you build your skills.')
  else if (s.founderFocus !== 'sell' && !s.team.some((e) => e.role === 'sales')) lines.push('No new customers: nobody was selling. Choose Sell when the product is usable.')
  else lines.push(`No new customers yet: the product is only ${Math.round(s.product)}% built, so most people said “not yet”.`)
  if (Math.round(lost) > 0) lines.push(`${Math.round(lost)} customer${Math.round(lost) === 1 ? '' : 's'} left (churn). Bugs, high prices and slow support make people leave.`)
  const hint = priceHint(s)
  if (hint && prev && s.history.length >= 2 && s.segments[s.targetSegment].known >= 30) lines.push(`What you know: ${segName(s)} will pay ${hint}.`)
  const spent = -r.reasons.cash.filter((x) => x.value < 0).reduce((n, x) => n + x.value, 0)
  const earned = r.reasons.cash.filter((x) => x.label === 'Revenue').reduce((n, x) => n + x.value, 0)
  const freelance = r.reasons.cash.filter((x) => x.label === 'Freelance work').reduce((n, x) => n + x.value, 0)
  if (freelance > 0) lines.push(`Freelance work paid ${money(freelance)}.`)
  lines.push(`You spent ${money(spent)} (${s.team.length ? 'mostly salaries' : 'living costs and tools'})${earned > 0 ? ` and earned ${money(earned)}` : ' and earned nothing yet'}. Cash: ${money(s.cash)}.`)
  const rw = runwayMonths(s)
  lines.push(Number.isFinite(rw) ? `At this pace your cash lasts ${runwayLabel(rw)}. That’s your runway.` : 'You earn more than you spend. You’re profitable!')
  const pend = pendingDecisions(s).length
  if (pend) lines.push(`${pend} decision${pend > 1 ? 's' : ''} waiting: look for the “!” in the office.`)
  return lines
}

// ---------- what you know about a market (shared by Market and Product panels) ----------

export function demandLabel(s: GameState, seg: Segment) {
  const { known, demand } = s.segments[seg]
  if (known < 30) return '?'
  const label = demand < 0.8 ? 'Low' : demand < 1.2 ? 'Medium' : 'High'
  return known < 70 ? `${label} (rough)` : label
}

export function wtpLabel(s: GameState, seg: Segment) {
  const { known, wtp } = s.segments[seg]
  if (known < 30) return '?'
  const spread = (1 - known / 100) * 0.6
  const lo = Math.round((wtp * (1 - spread)) / 10) * 10
  const hi = Math.round((wtp * (1 + spread)) / 10) * 10
  return lo === hi ? `${money(wtp)}/mo` : `${money(lo)}–${money(hi)}/mo`
}
