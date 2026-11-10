import assert from 'node:assert/strict'
import { ROOMS } from '../src/game/offices.ts'
import { roomSeats } from '../src/game/layoutEffects.ts'
import { LAYOUTS, seatOf } from '../src/world/topDownLayout.ts'
import { newGame } from '../src/game/sim.ts'
import { FOUNDER_PRESETS } from '../src/game/founderPresets.ts'
import type { Room, RoomType } from '../src/game/types.ts'

for (const type of Object.keys(ROOMS) as RoomType[]) for (const level of [1, 2, 3]) {
  const room: Room = { id: 'room', type, x: 2, y: 3, level }
  const layout = LAYOUTS[type], size = ROOMS[type]
  const seats = layout.seats.slice(0, type === 'ceo' ? 1 : roomSeats(room))
  assert.equal(new Set(seats.map(s => s.join(','))).size, seats.length)
  if (size.role) assert.equal(seats.length, roomSeats(room), `${type} L${level}: preserve every simulation seat`)
  for (const [x, y] of seats) assert.ok(x >= 0 && y >= 0 && x < size.w && y < size.h)
  for (const f of layout.furniture.filter(f => (f.minLevel ?? 1) <= level)) {
    assert.ok(f.x >= 0 && f.y >= 0 && f.x + (f.w ?? 1) <= size.w && f.y + (f.h ?? 1) <= size.h, `${type}: furniture stays inside room`)
  }
}
const s = newGame(FOUNDER_PRESETS[0].skills, 123, { cash: 1_000_000, bedroom: false })
const room = s.offices[0].rooms.find(r => r.type === 'eng')!
const employee = s.team[0]
assert.deepEqual(seatOf(s, room, employee.id), [room.x, room.y + 1])
assert.equal(seatOf(s, room, 'missing'), null)
console.log('Top-down layouts preserve capacity, valid furniture footprints, unique seats and employee placement across all room upgrades.')
