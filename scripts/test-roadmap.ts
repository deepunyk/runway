import { legacySkills } from '../src/game/skills.ts'
import assert from 'node:assert/strict'
import { churnParts, fit, mrr, supportCapacity, supportLoad } from '../src/game/core.ts'
import { PRODUCT_IDEAS, STAGE_ORDER } from '../src/game/data.ts'
import { pendingDecisions, resolveChoice } from '../src/game/events.ts'
import { FEATURES, hasFeature, pickFeature, roadmapEffects, roadmapOffer, skipRoadmap } from '../src/game/roadmap.ts'
import { migrate } from '../src/game/save.ts'
import { SCENARIOS, applyScenario, scenarioEffects } from '../src/game/scenarios.ts'
import { SAVE_VERSION, advanceMonth, canEndMonth, newGame } from '../src/game/sim.ts'

assert.deepEqual(Object.keys(SCENARIOS).sort(), [...PRODUCT_IDEAS].sort())
for (const idea of PRODUCT_IDEAS) {
  const s = newGame(legacySkills('engineer'), 71, { productIdea: idea })
  assert.equal(s.scenarioApplied, true)
  const before = JSON.stringify(s)
  applyScenario(s)
  assert.equal(JSON.stringify(s), before, 'scenario must apply only once')
  const roundtrip = JSON.parse(before)
  assert.deepEqual(scenarioEffects(roundtrip), scenarioEffects(s))
}

const legacy = newGame(legacySkills('engineer'), 71)
legacy.version = 3
delete legacy.roadmap
delete legacy.scenarioApplied
const oldDemand = legacy.segments.ent.demand
migrate(legacy)
assert.equal(legacy.version, SAVE_VERSION)
assert.equal(legacy.scenarioApplied, false)
assert.equal(legacy.segments.ent.demand, oldDemand)
assert.equal(scenarioEffects(legacy).wom, 1)
assert.equal(hasFeature(legacy, 'api'), false)
assert.equal(roadmapEffects(legacy).product, 1)

const s = newGame(legacySkills('engineer'), 123, { bedroom: false })
assert.equal(roadmapOffer(s).length, 0)
s.month = 3
const clone = structuredClone(s)
const offer = roadmapOffer(s)
assert.equal(offer.length, 3)
assert.equal(new Set(offer.map((f) => f.id)).size, 3)
assert.deepEqual(roadmapOffer(clone), offer, 'drafts are seeded')
assert.equal(s.rng, clone.rng)
const rng = s.rng
roadmapOffer(s)
assert.equal(s.rng, rng, 'reading the same draft does not redraw')
assert(offer.every((f) => f.stage === 'garage' && !f.requires))
assert(canEndMonth(s).ok, 'open draft is optional')
assert.equal(pickFeature(s, 'not-offered'), false)
skipRoadmap(s)
assert.equal(roadmapOffer(s).length, 0, 'cannot redraw a skipped quarter')
s.month = 6
assert.equal(roadmapOffer(s).length, 3)
assert.equal(s.roadmap?.offeredAt, 6, 'ignored drafts expire next quarter')

for (const card of FEATURES) {
  const building = newGame(legacySkills('engineer'), 987, { cash: 100_000_000 })
  building.month = 4
  building.stage = 'growth'
  building.roadmap = { owned: card.requires ? [card.requires] : [], offer: [card.id], building: null, offeredAt: 3 }
  assert(pickFeature(building, card.id))
  assert.equal(pickFeature(building, card.id), false)
  const control = structuredClone(building)
  control.roadmap!.building = null
  const start = building.product
  advanceMonth(building)
  advanceMonth(control)
  assert(Math.abs((building.product - start) * 2 - (control.product - start)) < 1e-9, 'build halves product gain')
  for (let month = 1; month < card.months; month++) {
    assert.equal(hasFeature(building, card.id), false)
    for (const message of pendingDecisions(building)) resolveChoice(building, message.id, message.choices![0].id)
    advanceMonth(building)
  }
  assert.equal(hasFeature(building, card.id), true, 'completed feature is owned')
  assert.equal(building.roadmap?.building, null)
  assert(building.report?.highlights.some((text) => text.includes(card.name)))
  assert(building.inbox.some((message) => message.subject === 'Roadmap feature ready'))
}

// Verify that actual core formulas consume the advertised feature effects.
const effects = newGame(legacySkills('engineer'), 12, { productIdea: PRODUCT_IDEAS[0] })
effects.targetSegment = 'smb'
effects.product = 70
effects.insight = 60
effects.debt = 0
effects.segments.smb.customers = 10
effects.segments.mid.customers = 10
const baseline = { mrr: mrr(effects), load: supportLoad(effects), capacity: supportCapacity(effects), churn: churnParts(effects, 'mid').base, fit: fit(effects, 'mid') }
effects.roadmap = { owned: ['api', 'analytics', 'ai', 'usage', 'selfServe'], offer: null, building: null }
assert(Math.abs(mrr(effects) - baseline.mrr * 1.15) < 1e-8)
assert(supportLoad(effects) < baseline.load)
assert(supportCapacity(effects) > baseline.capacity)
assert(churnParts(effects, 'mid').base < baseline.churn)
assert(fit(effects, 'mid') > baseline.fit)
effects.stage = 'seriesB'
assert.equal(roadmapEffects(effects, 'ent').conversion, 0.25)
effects.roadmap.owned.push('sso')
assert.equal(roadmapEffects(effects, 'ent').conversion, 1.6)
for (const stage of STAGE_ORDER) {
  effects.stage = stage
  effects.month += 3
  assert(roadmapOffer(effects).every((f) => !hasFeature(effects, f.id) && STAGE_ORDER.indexOf(f.stage) <= STAGE_ORDER.indexOf(stage) && (!f.requires || hasFeature(effects, f.requires))))
}
console.log('Roadmap and scenario checks passed: seeded drafts, gates, expiry, 1–3 month builds, effects, JSON saves, and scenario idempotence.')
