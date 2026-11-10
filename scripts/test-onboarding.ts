import assert from 'node:assert/strict'
import { newCareer, startCompany } from '../src/game/career.ts'
import { FOUNDER_PRESETS } from '../src/game/founderPresets.ts'
import { allDesigns } from '../src/game/startupDesign.ts'
import { ackStep, advanceTutorial, currentStep, stepView, unlocked } from '../src/game/tutorial.ts'
import { advanceMonth, hire, setTarget } from '../src/game/sim.ts'
import { pendingDecisions, resolveChoice } from '../src/game/events.ts'
import { enterpriseAllowed } from '../src/game/skills.ts'
import { focusPreview } from '../src/game/planning.ts'
import { monthlyCosts, totalCustomers } from '../src/game/core.ts'
import { CITIES } from '../src/game/offices.ts'

let runs = 0
for (const preset of FOUNDER_PRESETS) for (const design of allDesigns()) for (const city of Object.keys(CITIES) as (keyof typeof CITIES)[]) {
  const { company: s } = startCompany(newCareer('Test', preset.skills), 123, 'Test', design, city)
  // Follow the guide from a fresh first-company save, including its market recovery.
  for (let step = 0; step < 30 && totalCustomers(s) === 0; step++) {
    advanceTutorial(s)
    const id = currentStep(s)
    const view = stepView(s)
    assert.ok(view)
    if (s.targetSegment === 'ent' && !enterpriseAllowed(s) && ['customers', 'price', 'sell'].includes(id!)) {
      assert.equal(view.action, 'market')
      assert.ok(unlocked(s, 'market'))
      setTarget(s, 'smb')
      continue
    }
    if (id === 'skills' || id === 'product' || id === 'price') { ackStep(s, id); continue }
    if (id === 'build') s.founderFocus = 'build'
    if (id === 'customers') s.founderFocus = 'customers'
    if (id === 'sell') s.founderFocus = 'sell'
    for (const m of pendingDecisions(s)) resolveChoice(s, m.id, m.choices![0].id)
    advanceMonth(s)
    assert.ok(!s.ending, `${preset.name}/${design.category}/${design.audience}/${city}: tutorial ended early`)
  }
  assert.ok(totalCustomers(s) > 0, `${preset.name}/${design.category}/${design.audience}/${city}: guide must reach a customer`)
  assert.ok(s.month <= 6, 'The guided first customer should take at most six months')
  const before = structuredClone(s)
  for (const focus of ['build', 'sell', 'customers', 'freelance', 'recruit', 'fundraise'] as const) assert.ok(focusPreview(s, focus))
  assert.deepEqual(s, before, 'Comparing plans must not change progress or consume randomness')
  const candidate = s.candidates[0]
  if (candidate && s.stage === 'bedroom') {
    const projected = structuredClone(s)
    hire(projected, candidate.id)
    assert.ok(monthlyCosts(projected) - monthlyCosts(s) > candidate.salary, 'First-hire preview must include overhead and moving costs')
    assert.deepEqual(s, before, 'Previewing a hire must leave the company unchanged')
  }
  runs++
}
console.log(`Onboarding passed: ${runs} founder/design/city combinations reach their first customer; locked markets recover and previews preserve state.`)
const { company: fractional } = startCompany(newCareer('Test', FOUNDER_PRESETS[0].skills), 123, 'Test', { category: 'devtool', audience: 'smb', motion: 'selfserve' })
fractional.segments.smb.known = 92.40000000000005
assert.match(focusPreview(fractional, 'customers'), /\+7\.6 points$/)
