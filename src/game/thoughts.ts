import { pick } from './rng.ts'
import { SEGMENTS } from './data.ts'
import { mrr, runwayMonths, supportCapacity, supportLoad, totalCustomers } from './core.ts'
import type { Employee, GameState } from './types.ts'

/** What an employee is thinking right now, shown as a bubble over their head. */
export function thoughtFor(s: GameState, e: Employee): string {
  const t: string[] = []
  const prev = s.history[s.history.length - 2]
  if (e.role === 'eng') {
    if (s.debt > 60) t.push('This codebase is held together with tape.', 'Another hotfix? Really?')
    if (s.debt < 20) t.push('The code is actually nice to work in.')
    if (s.engFocus === 'ship') t.push('Ship, ship, ship… when do we fix things?')
    if (s.engFocus === 'refactor') t.push('Finally, time to clean up!')
    if (e.trait === 'tenx') t.push('I could rewrite this in a weekend.')
    if (e.trait === 'perfectionist') t.push('It’s not ready to ship yet.')
  }
  if (e.role === 'sales') {
    if (s.product < 40) t.push('Hard to sell when half the features are missing.')
    const seg = s.segments[s.targetSegment]
    if (s.prices[s.targetSegment] > seg.wtp) t.push('Prospects keep saying we’re too expensive.')
    if (s.prices[s.targetSegment] < seg.wtp * 0.6) t.push('We could charge way more for this.')
    t.push(`${SEGMENTS[s.targetSegment].short} buyers love the demo.`)
  }
  if (e.role === 'support') {
    if (supportLoad(s) > supportCapacity(s)) t.push('So. Many. Tickets.')
    else t.push('Inbox zero!')
  }
  if (e.morale < 35) t.push('Updating my professional network…', 'Is this worth it?')
  else if (e.morale > 80) t.push('Best job I’ve ever had.', 'Love this team!')
  if (runwayMonths(s) < 4) t.push('Will we make payroll?')
  if (s.competitor.funded) t.push(`Did you see ${s.competitor.name} closed another round?`)
  if (prev && totalCustomers(s) > prev.customers) t.push('Another customer signed up!')
  if (prev && mrr(s) < prev.mrr) t.push('Why are customers leaving?')
  if (e.trait === 'hustler') t.push('Let’s gooo!')
  if (e.trait === 'ambitious' && s.stage === 'garage' && s.month >= 10) t.push('When are we raising?')
  if (s.stage !== 'garage') t.push('We’re a real company now!')
  if (e.monthsIn < 2) t.push('Still figuring out where everything is.')
  t.push('Need more coffee.', 'Deep in focus mode.')
  // What is going on in their own story right now; listed twice so it comes up often.
  const own: string[] = []
  const name = (id?: string) => s.team.find((x) => x.id === id)?.name.split(' ')[0]
  const level = e.level ?? (e.seniority === 'senior' ? 2 : 1)
  if (e.promotedAt !== undefined && s.month - e.promotedAt <= 2) own.push(level >= 3 ? 'Staff level. Did not see that coming two years ago.' : 'Senior now. Feels good.', 'I’ve grown a lot here.')
  if (e.raisePromisedBy !== undefined) own.push('They promised me a raise. I wrote the date down.')
  else if (e.wantsRaiseSince !== undefined) own.push('I should be paid more for what I do now.', e.refusedAt !== undefined ? 'They said no to a raise. Noted.' : 'Need to bring up my salary.')
  if (e.brokenPromises) own.push('I’ve heard “later” before.')
  if (e.interviewing) own.push('That recruiter call went well…')
  const rival = name(e.rival)
  if (rival) own.push(`If ${rival} touches my work one more time…`, `I can’t sit next to ${rival} much longer.`)
  const friend = name(e.friend)
  if (friend) own.push(`Lunch with ${friend} is the best part of the day.`)
  if (e.monthsIn > 0 && e.monthsIn % 12 === 0) own.push(`${e.monthsIn / 12} year${e.monthsIn === 12 ? '' : 's'} here already.`)
  if (s.flags.firstHire === Number(e.id.slice(1)) && s.team.length >= 8) own.push('I remember when it was just two of us in a garage.')
  t.push(...own, ...own)
  // Rendering is deterministic and never advances the saved simulation RNG.
  let seed = s.rng ^ s.month
  for (const char of e.id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return pick({ rng: seed }, t)
}
