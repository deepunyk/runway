import assert from 'node:assert/strict'
import { newGame, rejectCandidate, hire } from '../src/game/sim.ts'
import { FOUNDER_PRESETS } from '../src/game/founderPresets.ts'
import { endGame } from '../src/game/core.ts'

const s = newGame(FOUNDER_PRESETS[0].skills, 123, { cash: 1_000_000, bedroom: false })
const candidate = s.candidates[0]
assert.ok(candidate)
const before = structuredClone(s)
assert.equal(rejectCandidate(s, candidate.id), true)
assert.ok(!s.candidates.some(c => c.id === candidate.id))
assert.equal(s.candidates.length, before.candidates.length - 1)
assert.equal(s.cash, before.cash)
assert.equal(s.reputation, before.reputation)
assert.equal(s.rng, before.rng)
assert.deepEqual(s.team, before.team)
assert.deepEqual(s.offices, before.offices)
assert.equal(rejectCandidate(s, candidate.id), false, 'Repeated rejection must not affect another candidate')
hire(s, candidate.id)
assert.deepEqual(s.team, before.team, 'Rejected applicants cannot be hired')
endGame(s, 'woundDown')
assert.equal(rejectCandidate(s, s.candidates[0].id), false, 'Finished companies cannot reject applicants')
console.log('Hiring: rejection removes only the chosen applicant, preserves money/reputation/RNG/seats, and respects finished companies.')
