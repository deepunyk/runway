import assert from 'node:assert/strict'
import { newCareer, startCompany, closeCompany } from '../src/game/career.ts'
import { DEFAULT_FOUNDER_PRESET, FOUNDER_PRESETS } from '../src/game/founderPresets.ts'
import { baseSkills, creationCash, validCreation, gainXP, xpNeeded, enterpriseAllowed, vcAllowed, headsAllowed, buyItem, cancelItem, effectiveSkill, itemMonthly, monthlyLearning, oneOnOne, SKILLS, legacySkills } from '../src/game/skills.ts'
import { newGame, advanceMonth } from '../src/game/sim.ts'
import { appointHead, CITIES, founderTime } from '../src/game/offices.ts'
import { monthlyCosts, endGame, makeEmployee, runwayMonths } from '../src/game/core.ts'
import { migrate, migrateCareer } from '../src/game/save.ts'
import { fireSystemEvent, pendingDecisions } from '../src/game/events.ts'

const base = baseSkills()
for (const preset of FOUNDER_PRESETS) {
  assert.ok(validCreation(preset.skills), `${preset.name}: valid skill allocation`)
  for (const homeCity of Object.keys(CITIES) as (keyof typeof CITIES)[]) {
    const { company } = startCompany(newCareer('New player', preset.skills), 123, 'First company', { category: 'devtool', audience: 'smb', motion: 'selfserve' }, homeCity)
    assert.ok(runwayMonths(company) >= 6, `${preset.name}/${homeCity}: at least six months of starting runway`)
  }
}
assert.equal(DEFAULT_FOUNDER_PRESET.name, 'Bootstrapper')
assert.ok(FOUNDER_PRESETS.filter(p => p !== DEFAULT_FOUNDER_PRESET).every(p => creationCash(DEFAULT_FOUNDER_PRESET.skills) > creationCash(p.skills)))
assert.equal(creationCash(base), 39000)
const balanced = Object.fromEntries(SKILLS.map(k => [k, 3])) as typeof base
assert.equal(creationCash(balanced), 3000)
assert.ok(!validCreation({ ...balanced, engineering: 4 }))
assert.ok(!validCreation({ ...base, engineering: 6 }))
assert.throws(() => newCareer('Invalid', { ...balanced, sales: 5 }))
const c = newCareer('Ada', base, 17)
const { company: s } = startCompany(c, 123, 'Test', { category: 'devtool', audience: 'smb', motion: 'selfserve' })
assert.equal(s.avatar, 17)
assert.equal(s.cash, 39000)
assert.equal(c.skills.engineering, 1)
gainXP(s, 'engineering', xpNeeded(1), 'you built a prototype')
assert.equal(s.skills.engineering, 2)
assert.equal(s.skillXP.engineering, 0)
assert.match(s.skillUps[0].text, /\+1 Engineering/)
assert.ok(xpNeeded(8) > xpNeeded(3) * 5)
gainXP(s, 'engineering', 1e6, 'practice')
assert.equal(s.skills.engineering, 10)
assert.equal(s.skillXP.engineering, 0)
assert.ok(!enterpriseAllowed(s) && !vcAllowed(s) && !headsAllowed(s))
s.cash = 100000
s.skills.sales = 3
assert.ok(buyItem(s, 'crm'))
assert.ok(enterpriseAllowed(s))
assert.equal(itemMonthly(s), 300)
const cost = monthlyCosts(s)
cancelItem(s, 'crm')
assert.equal(monthlyCosts(s), cost - 300)
assert.ok(!enterpriseAllowed(s))
s.skills.fundraising = 2
assert.ok(buyItem(s, 'mentor'))
assert.ok(vcAllowed(s))
assert.equal(s.founderEquity, 98.5)
assert.ok(!buyItem(s, 'mentor'))
const e = makeEmployee(s, 'sales', 'senior', 0, s.offices[0].id)
s.team.push(e)
appointHead(s, 'sales', e.id)
assert.equal(s.heads.sales, null)
const leadershipXP = s.skillXP.leadership
assert.ok(oneOnOne(s, e.id))
assert.equal(s.skillXP.leadership, leadershipXP + 12)
assert.ok(!oneOnOne(s, e.id))
s.skills.leadership = 3
appointHead(s, 'sales', e.id)
assert.equal(s.heads.sales, e.id)
assert.ok(enterpriseAllowed(s))
s.skills.engineering = 1
assert.ok(buyItem(s, 'laptop'))
assert.equal(effectiveSkill(s, 'engineering'), 2)
assert.ok(buyItem(s, 'workstation'))
assert.equal(effectiveSkill(s, 'engineering'), 3)
assert.ok(buyItem(s, 'codebook'))
assert.ok(s.skills.engineering > 1)
assert.ok(!buyItem(s, 'codebook'))
s.cash = 0
assert.ok(!buyItem(s, 'desk'))
const hours = founderTime(s).free
s.skills.stamina = 5
assert.ok(founderTime(s).free > hours)
s.founderFocus = 'customers'
const xp = s.skillXP.product
monthlyLearning(s)
assert.ok(s.skillXP.product > xp)
const before = s.skillXP.sales
monthlyLearning(s)
assert.ok(s.skillXP.sales >= before)
endGame(s, 'woundDown')
const closed = closeCompany(c, s)
assert.deepEqual(closed.skills, s.skills)
assert.deepEqual(closed.skillXP, s.skillXP)
const { company: next } = startCompany(closed, 2, 'Again', { category: 'collab', audience: 'smb', motion: 'sales' })
assert.deepEqual(next.skills, closed.skills)
assert.deepEqual(next.items, [])
for (const id of ['engineer', 'seller', 'dropout', 'serial'] as const) {
  const old = newGame(legacySkills(id), 7, { cash: 18000 })
  old.founder = id
  old.version = 5
  for (const k of ['skills', 'skillXP', 'items', 'skillUps', 'avatar']) Reflect.deleteProperty(old, k)
  assert.deepEqual(migrate(old).skills, legacySkills(id))
  assert.deepEqual(old.items, [])
  const career = { ...c, version: 1, archetype: id }
  assert.deepEqual(migrateCareer(career).skills, legacySkills(id))
}
const milestones = newGame(baseSkills(), 42)
milestones.founderFocus = 'freelance'
milestones.segments.ent.customers = 1
milestones.team.push(makeEmployee(milestones, 'eng', 'junior', 0, milestones.offices[0].id))
milestones.seedRound = { investor: 'Friends', raised: 10000, postMoney: 100000, targetMrr: 1000, deadline: 12, pressure: 1, startMonth: 0, startMrr: 0 }
monthlyLearning(milestones)
assert.equal(milestones.skills.sales, 2)
assert.equal(milestones.skillXP.sales, 95)
assert.equal(milestones.skills.fundraising, 2)
const milestoneSalesXP = milestones.skillXP.sales
monthlyLearning(milestones)
assert.equal(milestones.skillXP.sales, milestoneSalesXP, 'milestone bonuses happen once per company')
const coaching = newGame(baseSkills(), 90)
assert.ok(buyItem(coaching, 'coach'))
gainXP(coaching, 'fundraising', 24, 'practice')
assert.equal(coaching.skills.fundraising, 2)
assert.equal(coaching.skillXP.fundraising, 1)
cancelItem(coaching, 'coach')
gainXP(coaching, 'fundraising', 24, 'practice')
assert.equal(coaching.skillXP.fundraising, 25)
const locked = newGame(base, 77)
locked.stage = 'garage'
fireSystemEvent(locked, 'term_sheet')
assert.ok(!pendingDecisions(locked).some(m => m.eventId === 'term_sheet'))
locked.founderFocus = 'fundraise'
locked.cash = 100000
const original = structuredClone(locked)
advanceMonth(locked)
advanceMonth(original)
assert.deepEqual(locked.skills, original.skills)
assert.deepEqual(locked.skillXP, original.skillXP)
console.log('Skills: creation, XP, cap, locks, items, recurring costs, heads, persistence, migration and deterministic monthly learning passed.')
