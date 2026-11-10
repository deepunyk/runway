import { mrr, totalCustomers, fit, priceFactor } from '../src/game/core.ts'
import { baseSkills } from '../src/game/skills.ts'
import { pendingDecisions, resolveChoice } from '../src/game/events.ts'
import { advanceMonth, newGame } from '../src/game/sim.ts'
const s = newGame(baseSkills(), Number(process.argv[2] ?? 1000))
console.log(JSON.stringify(s.segments))
for (let i = 0; i < 36 && !s.ending; i++) {
  for (const m of pendingDecisions(s)) resolveChoice(s, m.id, m.choices![0].id)
  advanceMonth(s)
  const r = s.report!
  console.log(s.month, 'mrr', Math.round(mrr(s)), 'cust', totalCustomers(s), 'prod', Math.round(s.product), 'debt', Math.round(s.debt), 'rep', Math.round(s.reputation), 'fit', fit(s, s.targetSegment).toFixed(2), 'pf', priceFactor(s, s.targetSegment).toFixed(2), 'contract', s.contractMrr, 'cash', Math.round(s.cash), r.reasons.customers.map(x => x.label + ':' + x.value.toFixed(1)).join(' | '))
}
console.log(s.ending, s.log)
