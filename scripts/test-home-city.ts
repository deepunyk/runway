import { legacySkills } from '../src/game/skills.ts'
import assert from 'node:assert/strict'
import { newCareer, startCompany } from '../src/game/career.ts'
import { monthlyCosts, makeEmployee } from '../src/game/core.ts'
import { fireSystemEvent, pendingDecisions } from '../src/game/events.ts'
import { CITIES, cityMarket, cityOf, hq, moveToGarage, officeOpenCost, openOffice, upgradeHq } from '../src/game/offices.ts'
import { migrate } from '../src/game/save.ts'
import { newGame, refreshCandidates, SAVE_VERSION } from '../src/game/sim.ts'
import type { CityId } from '../src/game/types.ts'

for (const homeCity of Object.keys(CITIES) as CityId[]) {
  const { company: s } = startCompany(newCareer('Test', legacySkills('engineer')), 71, 'Test', { category: 'devtool', audience: 'smb', motion: 'selfserve' }, homeCity)
  assert.equal(s.homeCity, homeCity)
  assert.equal(hq(s).city, homeCity)
  assert.equal(officeOpenCost(s, homeCity), 0)
  assert.ok(s.inbox[0].body.includes(CITIES[homeCity].name))
  s.cash = 10_000_000
  s.segments.smb.customers = 3
  refreshCandidates(s)
  assert.ok(s.candidates.every((c) => c.officeId === hq(s).id))
  const stranded = { ...s.candidates[0], officeId: 'missing' }
  assert.equal(cityOf(s, stranded).id, homeCity)
  moveToGarage(s)
  assert.deepEqual([hq(s).w, hq(s).h], CITIES[homeCity].garageFloor)
  assert.ok(upgradeHq(s))
  assert.deepEqual([hq(s).w, hq(s).h], CITIES[homeCity].floor)
  assert.equal(hq(s).rent, Math.round(hq(s).w * hq(s).h * CITIES[homeCity].rentPerTile / 100) * 100)
  for (const city of Object.keys(CITIES) as CityId[]) {
    if (city === homeCity) continue
    const before = s.cash
    const office = openOffice(s, city)!
    assert.ok(office)
    assert.equal(before - s.cash, CITIES[city].openCost)
    assert.equal(openOffice(s, city), null)
    assert.equal(cityOf(s, makeEmployee(s, 'eng', 'junior', 0, office.id)).id, city)
  }
  assert.equal(migrate(structuredClone(s)).homeCity, homeCity)
  const old = structuredClone(s)
  old.version = 4
  Reflect.deleteProperty(old, 'homeCity')
  assert.equal(migrate(old).homeCity, 'sf')
  assert.equal(old.version, SAVE_VERSION)
}

const games = Object.fromEntries(Object.keys(CITIES).map((homeCity) => [homeCity, newGame(legacySkills('engineer'), 71, { homeCity: homeCity as CityId })]))
assert.ok(monthlyCosts(games.sf) > monthlyCosts(games.nyc))
assert.ok(monthlyCosts(games.nyc) > monthlyCosts(games.london))
assert.ok(monthlyCosts(games.london) > monthlyCosts(games.austin))
assert.ok(monthlyCosts(games.austin) > monthlyCosts(games.bangalore))
assert.ok(cityMarket(games.london, 'smb').demand > cityMarket(games.sf, 'smb').demand)
assert.ok(cityMarket(games.austin, 'smb').demand > cityMarket(games.sf, 'smb').demand)
assert.ok(cityMarket(games.nyc, 'ent').conv > cityMarket(games.london, 'ent').conv)
const offers = Object.values(games).map((s) => {
  s.stage = 'garage'
  fireSystemEvent(s, 'term_sheet')
  const params = pendingDecisions(s).find((m) => m.eventId === 'term_sheet')!.params!
  assert.ok(Number(params.bRaise) < Number(params.aRaise), 'patient investors always offer a smaller cheque')
  return params
})
assert.ok(Number(offers[0].aRaise) > Number(offers[4].aRaise))
assert.ok(Number(offers[0].aPre) > Number(offers[4].aPre))
for (const s of Object.values(games)) {
  s.cash = 10_000_000
  s.stage = 'garage'
  refreshCandidates(s)
}
assert.equal(games.sf.candidates.length - games.austin.candidates.length, 1)
assert.equal(games.bangalore.candidates.length - games.austin.candidates.length, 2)
const ancient = newGame(legacySkills('engineer'), 72, { bedroom: false })
ancient.version = 1
Reflect.deleteProperty(ancient, 'homeCity')
ancient.offices = []
migrate(ancient)
assert.equal(ancient.homeCity, 'sf')
assert.equal(hq(ancient).city, 'sf')
assert.ok(ancient.team.every((e) => e.officeId === hq(ancient).id && e.roomId))

console.log('Home cities: startup state, costs, migration, expansion, markets and funding passed.')
