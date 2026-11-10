import { legacySkills } from '../src/game/skills.ts'
import assert from 'node:assert/strict'
import { advanceMonth, newGame, snapshot } from '../src/game/sim.ts'

function review(before: number, revenue: number, months = 3) {
  const s = newGame(legacySkills('engineer'), 123, { cash: 1_000_000, bedroom: true, productIdea: 'Review test' })
  s.month = 2
  s.contractMrr = revenue
  s.founderFocus = 'freelance'
  s.product = 0
  s.history = Array.from({ length: months }, (_, i) => ({ ...snapshot(s), month: 3 - months + i, mrr: before }))
  advanceMonth(s)
  const quarter = s.report?.quarter
  if (!quarter) throw new Error('Expected a quarterly review')
  return quarter
}

assert.equal(review(0, 50).tone, 'good', 'A first paying customer is progress, even below $1,000 MRR')
assert.match(review(0, 50).verdict, /first paying customers/)
assert.equal(review(50, 50, 1).tone, 'info', 'Short history cannot establish stalled growth')
assert.equal(review(100, 200).tone, 'good', 'Growth below $1,000 uses the actual paid baseline')
assert.match(review(100, 100).verdict, /stalled/, 'A full quarter of flat paid revenue still warns')
assert.equal(review(100, 50).tone, 'warning', 'A full quarter of declining revenue still warns')
assert.equal(review(0, 0).tone, 'info')
console.log('Quarterly review checks passed: first revenue, short history, low-MRR growth, flat revenue and decline.')
