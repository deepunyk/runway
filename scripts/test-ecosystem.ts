import assert from 'node:assert/strict'
import { advanceMonth, newGame, SAVE_VERSION } from '../src/game/sim.ts'
import { baseSkills } from '../src/game/skills.ts'
import { migrate } from '../src/game/save.ts'
import { TIER_SIZES, ecosystemRival, ecosystemTick, rankedCompanies, recordCustomerWin, revenueMultiple } from '../src/game/ecosystem.ts'
import { designProduct } from '../src/game/startupDesign.ts'
import { acquisitionEligibility, acquisitionQuote, acquisitionTick, makeAcquisitionOffer } from '../src/game/acquisitions.ts'
import type { DealType, Payment } from '../src/game/acquisitions.ts'
import { fireSystemEvent, resolveChoice } from '../src/game/events.ts'
import { acquisitionFeature } from '../src/game/roadmap.ts'
import { thoughtFor } from '../src/game/thoughts.ts'
import { rivalTick } from '../src/game/rival.ts'

const make = () => newGame(baseSkills(), 8291, { design: { category: 'salesmkt', audience: 'mid', motion: 'sales' } })
const a = make(), b = make()
assert.equal(a.ecosystem!.companies.length, 117)
assert.deepEqual(a.ecosystem, b.ecosystem)
assert.equal(ecosystemRival(a)!.name, a.competitor.name)
assert.equal(ecosystemRival(a)!.category, a.design!.category)
assert.equal(ecosystemRival(a)!.audience, a.competitor.focus)
assert.equal(new Set(a.ecosystem!.companies.map(c => c.domain)).size, 117)
assert.equal(new Set(a.ecosystem!.companies.map(c => c.category)).size, 6)
function assertDescriptions(s: typeof a) {
  const live = s.ecosystem!.companies.filter(c => c.status === 'active')
  assert.equal(new Set(live.map(c => c.description)).size, live.length, 'live descriptions must be unique')
  for (const c of live) {
    assert.match(c.description, /^[A-Z]/)
    assert.doesNotMatch(c.description, /^a(n)? /i)
    assert.notEqual(c.description, designProduct({ category: c.category, audience: c.audience, motion: 'sales' }))
  }
}
assertDescriptions(a)
// Current-version saves also migrate legacy copy without changing financials or RNG.
const legacyCopy = structuredClone(a)
for (const c of legacyCopy.ecosystem!.companies) {
  c.description = designProduct({ category: c.category, audience: c.audience, motion: 'sales' })
}
legacyCopy.ecosystem!.companies[1].description = 'Custom product description'
const legacySnapshot = structuredClone(legacyCopy)
const upgraded = migrate(legacyCopy)
assert.deepEqual(upgraded, migrate(structuredClone(legacySnapshot)))
assertDescriptions(upgraded)
assert.equal(upgraded.ecosystem!.companies[1].description, 'Custom product description')
assert.equal(upgraded.rng, legacySnapshot.rng)
assert.equal(upgraded.ecosystem!.rng, legacySnapshot.ecosystem!.rng)
assert.deepEqual(upgraded.ecosystem!.companies.map(c => ({ ...c, description: '' })), legacySnapshot.ecosystem!.companies.map(c => ({ ...c, description: '' })))
assert.deepEqual(migrate(structuredClone(upgraded)), upgraded)
const firstARR = a.ecosystem!.companies.map(c => c.arr)
for (let i = 0; i < 24; i++) { advanceMonth(a); advanceMonth(b) }
assert.deepEqual(a.ecosystem, b.ecosystem)
assert.notDeepEqual(a.ecosystem!.companies.map(c => c.arr), firstARR)
const resumed = JSON.parse(JSON.stringify(a))
for (let i = 0; i < 10; i++) { advanceMonth(a); advanceMonth(resumed) }
assert.deepEqual(a.ecosystem, resumed.ecosystem)
const old = make()
old.version = 6
const rng = old.rng
const originalName = old.competitor.name
delete old.ecosystem; delete old.companyDomain; delete old.companyDescription; delete old.notableCustomers
const migrated = migrate(old)
assert.equal(migrated.version, SAVE_VERSION)
assert.equal(migrated.rng, rng)
assert.equal(ecosystemRival(migrated)!.name, originalName)
const stable = structuredClone(migrated)
assert.deepEqual(migrate(migrated), stable)
const rival = make()
const beforeFunding = ecosystemRival(rival)!.totalRaised
rival.month = 3
rival.rivalPlan = { move: 'raise', announced: 0, month: 3, target: 'mid', cost: 1000 }
rivalTick(rival, [])
assert.ok(ecosystemRival(rival)!.totalRaised > beforeFunding)
assert.ok(rival.competitor.funded)
const news = rival.ecosystem!.news.length
rivalTick(rival, [])
assert.equal(rival.ecosystem!.news.length, news, 'future plan must not execute early')
for (const metric of ['arr', 'valuation', 'growth', 'totalRaised'] as const) {
  for (const category of [true, false]) {
    const rows = rankedCompanies(a, metric, category)
    assert.equal(rows.filter(c => c.id === 'player').length, 1)
    assert.ok(rows.every((c, i) => !i || rows[i - 1][metric] >= c[metric]))
  }
}
const milestone = make()
const peer = ecosystemRival(milestone)!
peer.category = milestone.design!.category
peer.arr = 12_000
milestone.ecosystem!.ahead = { arr: [peer.id], valuation: [] }
milestone.ecosystem!.passed = ['top10:arr', 'top10:valuation']
milestone.contractMrr = 2_000
const highlights: string[] = []
ecosystemTick(milestone, highlights)
assert.ok(highlights.some(h => h.includes(`passed ${peer.name} in ARR`)))
const count = milestone.inbox.filter(m => m.role === 'Milestone').length
ecosystemTick(milestone, [])
assert.equal(milestone.inbox.filter(m => m.role === 'Milestone').length, count, 'same crossing should not repeat')
const wins = make()
recordCustomerWin(wins, 'mid')
assert.equal(wins.notableCustomers![0].segment, 'mid')
assert.ok(wins.companyDomain?.endsWith('.io'))
assert.ok(wins.companyDescription?.includes('sales'))
// Long-running world remains bounded and continues spawning new firms.
for (let i = 1; i <= 360; i++) { wins.month = i; ecosystemTick(wins, []); assertDescriptions(wins) }
assert.equal(wins.ecosystem!.companies.filter(c => c.status === 'active').length, 117)
assert.ok(wins.ecosystem!.nextId > 117)
assert.ok(wins.ecosystem!.news.length <= 100)
assert.ok(wins.ecosystem!.companies.some(c => c.status !== 'active') || wins.ecosystem!.nextId > 117)
for (const c of wins.ecosystem!.companies.filter(c => c.status === 'active')) {
  assert.ok(Number.isFinite(c.valuation) && c.valuation > 0)
  assert.ok(c.headcount >= 3)
  assert.ok(revenueMultiple(c.growth, c.stage) >= 8 && revenueMultiple(c.growth, c.stage) <= 25)
}
for (const name of ['Google', 'Microsoft', 'Salesforce', 'Stripe', 'OpenAI', 'Sequoia', 'a16z', 'Y Combinator', 'Meta', 'Facebook', 'SpaceX', 'Amazon', 'Apple', 'Nvidia', 'Netflix', 'Uber', 'Tesla', 'Oracle', 'IBM', 'PayPal', 'Anthropic']) {
  assert.ok(!JSON.stringify(wins.ecosystem).toLowerCase().includes(name.toLowerCase()), name)
  for (const c of make().ecosystem!.companies) assert.notEqual(c.name.toLowerCase(), name.toLowerCase())
}
console.log('Ecosystem: deterministic generation/evolution/resume, rival funding, migration, rankings, customer wins, replacement lifecycle and fictional names passed.')

// Initial distribution and realistic giant magnitudes.
for (const [tier, size] of Object.entries(TIER_SIZES)) assert.equal(make().ecosystem!.companies.filter(c => c.tier === tier).length, size)
for (const c of make().ecosystem!.companies.filter(c => c.tier === 'giant')) {
  assert.ok(c.valuation >= 300e9 && c.valuation <= 3e12)
  assert.ok(c.arr >= 10e9 && c.arr <= 400e9)
  assert.ok(c.headcount >= 10_000 && c.headcount <= 1_500_000)
}
for (const c of make().ecosystem!.companies.filter(c => c.tier === 'public')) assert.ok(c.valuation >= 2e9 && c.valuation <= 200e9)
for (const c of make().ecosystem!.companies.filter(c => c.tier === 'unicorn')) assert.ok(c.valuation >= 1e9)
// v7/v8 had at most 40 peers, no tier metadata, and sometimes no world at all.
for (const version of [7, 8]) for (const hasWorld of [false, true]) {
  const old = make()
  old.version = version
  if (!hasWorld) delete old.ecosystem
  else {
    old.ecosystem!.companies = old.ecosystem!.companies.filter(c => c.tier !== 'giant').slice(0, 40)
    delete old.ecosystem!.version
    for (const c of old.ecosystem!.companies) delete (c as Partial<typeof c>).tier
  }
  const before = structuredClone(old)
  const migrated = migrate(old)
  assert.equal(migrated.version, SAVE_VERSION)
  assert.equal(migrated.rng, before.rng)
  assert.ok(migrated.ecosystem!.companies.filter(c => c.status === 'active').length >= 117)
  assert.equal(migrated.ecosystem!.companies.filter(c => c.tier === 'giant').length, 12)
  assert.deepEqual(migrated, migrate(structuredClone(before)))
  assert.deepEqual(migrated, migrate(structuredClone(migrated)))
}

function buyer(seed: number) {
  const s = newGame(baseSkills(), seed, { design: { category: 'devtool', audience: 'mid', motion: 'sales' } })
  s.stage = 'seriesA'; s.cash = 100e6; s.contractMrr = 1e6
  const c = s.ecosystem!.companies.find(c => c.stage === 'seed' && c.id !== s.ecosystem!.rivalId)!
  c.category = 'ai'; c.audience = 'mid'; c.headcount = 5; c.arr = 120_000; c.valuation = 1e6
  return { s, c }
}
function closeDeal(type: DealType, payment: Payment = 'cash') {
  // Exercise the actual seeded acceptance path, rather than stubbing random responses.
  for (let seed = 1; seed <= 100; seed++) {
    const { s, c } = buyer(seed)
    const clone = structuredClone(s)
    const before = { staff: s.team.length, customers: s.segments.mid.customers, cash: s.cash, equity: s.founderEquity }
    const feature = acquisitionFeature(s, c.category)
    const result = makeAcquisitionOffer(s, c.id, type, payment)
    assert.equal(makeAcquisitionOffer(clone, c.id, type, payment), result)
    assert.deepEqual(s, clone)
    if (!s.acquisitions?.length) continue
    const record = s.acquisitions[0]
    assert.equal(c.status, 'acquired')
    assert.ok(!rankedCompanies(s, 'valuation').some(row => row.id === c.id))
    assert.equal(s.cash, before.cash - record.cash)
    if (type === 'acquihire') {
      assert.ok(s.team.length >= before.staff + 2 && s.team.length <= before.staff + 6)
      assert.ok(s.team.slice(before.staff).every(e => ['eng', 'support'].includes(e.role) && e.alumniOf === c.name))
    }
    if (type === 'customers') assert.equal(s.segments.mid.customers, before.customers + Math.floor(c.arr / 12 / s.prices.mid))
    if (type === 'tech') assert.ok(s.roadmap!.owned.includes(feature!.id))
    if (payment !== 'cash') assert.ok(s.founderEquity < before.equity)
    else assert.equal(s.founderEquity, before.equity)
    assert.match(result, new RegExp(s.companyName))
    const closed = structuredClone(s)
    makeAcquisitionOffer(s, c.id, type, payment)
    assert.deepEqual(s, closed, 'completed acquisition cannot charge twice')
    return s
  }
  assert.fail('No accepted acquisition in 100 seeds')
}
closeDeal('acquihire'); closeDeal('tech'); closeDeal('customers', 'mixed'); closeDeal('tech', 'stock')
const integration = closeDeal('customers')
const integrationClone = structuredClone(integration)
const customersBefore = integration.segments.mid.customers
for (let month = 1; month <= 6; month++) {
  integration.month = month; integrationClone.month = month
  acquisitionTick(integration, []); acquisitionTick(integrationClone, [])
}
assert.deepEqual(integration, integrationClone)
assert.ok(integration.segments.mid.customers < customersBefore)
integration.month = 7
const after = integration.segments.mid.customers
acquisitionTick(integration, [])
assert.equal(integration.segments.mid.customers, after, 'integration churn ends after six months')
const { s: blocked, c: target } = buyer(4)
blocked.stage = 'seed'
const untouched = structuredClone(blocked)
makeAcquisitionOffer(blocked, target.id, 'tech', 'cash')
assert.deepEqual(blocked, untouched)
blocked.stage = 'seriesA'; blocked.cash = 0
assert.match(acquisitionEligibility(blocked, target, 'customers', 'cash')!, /cash/)
target.valuation = 1e12
assert.match(acquisitionEligibility(blocked, target, 'customers', 'stock')!, /smaller/)
target.valuation = 5e6; blocked.contractMrr = 100_000
assert.match(acquisitionEligibility(blocked, target, 'customers', 'stock')!, /20%/)
let counterSeen = false, rejectionSeen = false
for (let seed = 1; seed <= 50; seed++) {
  const { s, c } = buyer(seed)
  makeAcquisitionOffer(s, c.id, 'customers', 'cash')
  const n = s.acquisitionNegotiations![0]
  const snapshot = structuredClone(s)
  makeAcquisitionOffer(s, c.id, 'customers', 'cash')
  assert.deepEqual(s, snapshot, 'repeat click must not reroll negotiations')
  if (n.status === 'counter') {
    counterSeen = true
    const replay = structuredClone(s)
    const equity = s.founderEquity
    makeAcquisitionOffer(s, c.id, 'customers', 'cash', true)
    makeAcquisitionOffer(replay, c.id, 'customers', 'cash', true)
    assert.deepEqual(s, replay)
    assert.equal(s.acquisitions![0].price, n.price)
    assert.ok(n.price <= c.valuation * 1.6 && n.price >= acquisitionQuote(c, 'customers'))
    assert.ok(s.boardConfidence < snapshot.boardConfidence)
    assert.equal(s.founderEquity, equity)
  }
  if (n.status === 'rejected') rejectionSeen = true
}
assert.ok(counterSeen && rejectionSeen)
const exit = make()
exit.contractMrr = 50_000
fireSystemEvent(exit, 'acquisition')
const offer = exit.inbox.find(m => m.eventId === 'acquisition')!
assert.ok(exit.ecosystem!.companies.some(c => c.tier === 'giant' && c.name === offer.params!.buyer))
resolveChoice(exit, offer.id, 'accept')
assert.equal(exit.ending!.id, 'acquired')
assert.equal(exit.ending!.buyer, offer.params!.buyer)
assert.equal(exit.ending!.valuation, offer.params!.offer)
assert.ok(exit.ending!.summary.includes(String(offer.params!.buyer)))
console.log('Expanded tiers, giant magnitudes, v7/v8 migrations, acquisition effects/payments/negotiation/replay/integration, and megacap exits passed.')

// Acquiring the named rival retires its pending move and promotes a live peer.
for (let seed = 1; seed <= 50; seed++) {
  const { s, c } = buyer(seed)
  const former = s.ecosystem!.rivalId
  s.ecosystem!.rivalId = c.id
  s.competitor.name = c.name
  s.rivalPlan = { move: 'price', month: 3, announced: 0, target: 'mid', cost: 1_000 }
  makeAcquisitionOffer(s, c.id, 'customers', 'cash')
  if (!s.acquisitions?.length) continue
  assert.notEqual(s.ecosystem!.rivalId, c.id)
  assert.equal(s.competitor.name, ecosystemRival(s)!.name)
  assert.equal(ecosystemRival(s)!.status, 'active')
  assert.equal(s.rivalPlan, undefined)
  assert.ok(s.ecosystem!.companies.some(peer => peer.id === former))
  break
}
// Counters cannot silently close if the cash has since been spent.
for (let seed = 1; seed <= 50; seed++) {
  const { s, c } = buyer(seed)
  makeAcquisitionOffer(s, c.id, 'tech', 'cash')
  if (s.acquisitionNegotiations![0].status !== 'counter') continue
  s.cash = 0
  const snapshot = structuredClone(s)
  assert.match(makeAcquisitionOffer(s, c.id, 'tech', 'cash', true), /cash/)
  assert.deepEqual(s, snapshot)
  break
}

const thoughts = closeDeal('acquihire')
const thoughtsSnapshot = structuredClone(thoughts)
assert.equal(thoughtFor(thoughts, thoughts.team[0]), thoughtFor(thoughts, thoughts.team[0]))
assert.deepEqual(thoughts, thoughtsSnapshot, 'cosmetic thoughts do not change saved RNG')
console.log('Rival acquisition, unaffordable counter atomicity and deterministic cosmetic thoughts passed.')
