import { legacySkills } from '../src/game/skills.ts'
import assert from 'node:assert/strict'
import { newGame, canEndMonth } from '../src/game/sim.ts'
import { resolveChoice } from '../src/game/events.ts'
import { rivalEvent, rivalTick, rivalEffect } from '../src/game/rival.ts'
import type { RivalMove } from '../src/game/rival.ts'
import { rivalPressure, churnParts, makeEmployee } from '../src/game/core.ts'
import type { GameState } from '../src/game/types.ts'

function setup(move: RivalMove) {
  const s = newGame(legacySkills('engineer'), 123, { bedroom: false })
  s.inbox = []
  s.cash = 100_000
  s.product = 50
  s.rivalPlan = { move, announced: 0, month: 2, target: 'ent', city: 'sf', employeeId: s.team[0].id, employeeName: s.team[0].name, cost: 1000 }
  s.team[0].trait = null
  rivalEvent.fire(s)
  return s
}
function land(s: GameState) {
  const highlights: string[] = []
  s.month = 2
  rivalTick(s, highlights)
  assert.equal(highlights.length, 1)
  assert.ok(s.rivalPlan!.month >= 4 && s.rivalPlan!.month <= 5)
  return highlights[0]
}
for (const move of ['raise', 'enterprise', 'price', 'poach', 'office', 'launch', 'copy', 'customers', 'acquire', 'ipo'] as RivalMove[]) {
  for (const counter of ['ignore', 'defend', 'build']) {
    const s = setup(move)
    const id = s.inbox[0].id
    const salary = s.team[0].salary
    assert.ok(canEndMonth(s).ok, 'Rival inbox choice must not block End month')
    resolveChoice(s, id, counter)
    assert.equal(s.rivalPlan!.counter, counter)
    assert.equal(s.cash, counter === 'defend' ? 99_000 : 100_000)
    assert.equal(s.product, counter === 'build' && move !== 'poach' ? 48 : 50)
    resolveChoice(s, id, counter)
    assert.equal(s.cash, counter === 'defend' ? 99_000 : 100_000, 'No duplicate charge')
    if (move === 'poach' && counter === 'build') assert.equal(s.team[0].salary, Math.round(salary * 1.15))
    const clone: GameState = JSON.parse(JSON.stringify(s))
    assert.equal(land(s), land(clone))
    assert.deepEqual(s.rivalPlan, clone.rivalPlan, 'Next plan must survive seeded replay')
    assert.equal(s.rng, clone.rng)
    const scale = counter === 'ignore' ? 1 : 0.5
    if (move === 'poach') assert.equal(s.team.length, counter === 'ignore' ? 0 : 1)
    if (move === 'raise') assert.ok(s.competitor.funded)
    if (['enterprise', 'price', 'copy'].includes(move)) {
      assert.equal(rivalEffect(s, 'pressure', 'ent'), 12 * scale)
      assert.equal(rivalEffect(s, 'pressure', 'smb'), 0)
      assert.ok(rivalPressure(s, 'ent') >= 12 * scale)
    }
    if (move === 'customers') assert.equal(rivalEffect(s, 'churn', 'ent'), 0.01 * scale)
    if (move === 'launch') assert.equal(rivalEffect(s, 'wom'), 0.3 * scale)
    if (move === 'office') {
      assert.equal(rivalEffect(s, 'hiring', undefined, 'sf'), 0.15 * scale)
      assert.equal(rivalEffect(s, 'hiring', undefined, 'nyc'), 0)
    }
    s.month = 5
    for (const kind of ['pressure', 'churn', 'wom', 'hiring'] as const) assert.equal(rivalEffect(s, kind, 'ent', 'sf'), 0, 'Effects expire')
  }
}
const ignored = setup('poach')
const oldId = ignored.team[0].id
ignored.heads.eng = oldId
ignored.offices[0].siteLead = oldId
land(ignored)
assert.equal(ignored.team.length, 0)
assert.equal(ignored.heads.eng, null)
assert.equal(ignored.offices[0].siteLead, null)
assert.equal(ignored.inbox.find((m) => m.params?.month === 2)!.resolved, 'ignore')
const stale = setup('poach')
const staleId = stale.inbox[0].id
stale.team = []
stale.team.push(makeEmployee(stale, 'eng', 'senior'))
const replacement = stale.team[0].id
land(stale)
assert.equal(stale.team[0].id, replacement, 'Poach stays tied to its announced target')
resolveChoice(stale, staleId, 'defend')
assert.equal(stale.cash, 100_000, 'Expired choice cannot charge cash')
const legacy = newGame(legacySkills('engineer'), 9)
delete legacy.rivalPlan
delete legacy.rivalEffects
assert.ok(Number.isFinite(churnParts(legacy, 'ent').rival))
rivalTick(legacy, [])
assert.ok(legacy.rivalPlan && legacy.rivalEffects)
const blocked = setup('launch')
blocked.inbox.push({ ...blocked.inbox[0], id: 'other', eventId: 'poach' })
assert.equal(canEndMonth(blocked).ok, false, 'Other decisions still block End month')
console.log('Rival checks passed: 10 moves × 3 counters, seeded save replay, expiry, legacy defaults, poach cleanup, and optional inbox decisions.')
