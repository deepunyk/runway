import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toScreen, toTile, tileAt, footprint, objectDepth, chairDepth, officeBounds, characterPosition, characterTile, CHARACTER_SCALE, FACING } from '../src/world/iso.ts'
import { layoutFor, officeFurniture, overlaps } from '../src/world/layout.ts'
import { ROOMS, reception, CITIES } from '../src/game/offices.ts'
import { roomSeats } from '../src/game/layoutEffects.ts'
import type { RoomType, Room, Office } from '../src/game/types.ts'

// Interior points on every tile across the smallest and largest offices.
for (const [w, h] of [[5, 4], [10, 6], [22, 12]]) {
  const bounds = officeBounds(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    for (const [dx, dy] of [[0.01, 0.01], [0.5, 0.5], [0.99, 0.99], [0.01, 0.99]]) {
      const p = toScreen(x + dx, y + dy), t = toTile(p.x, p.y)
      assert.ok(Math.abs(t.x - x - dx) < 1e-10 && Math.abs(t.y - y - dy) < 1e-10)
      assert.deepEqual(tileAt(p.x, p.y), { x, y })
      assert.ok(p.x >= bounds.x && p.x <= bounds.x + bounds.w && p.y >= bounds.y && p.y <= bounds.y + bounds.h)
    }
  }
}
assert.deepEqual(toScreen(1, 0), { x: 32, y: 16 })
assert.deepEqual(toScreen(0, 1), { x: -32, y: 16 })
assert.deepEqual(tileAt(...Object.values(toScreen(-0.1, 1)) as [number, number]), { x: -1, y: 1 })
assert.deepEqual(footprint(0, 0, 1, 1), [{ x: 0, y: 0 }, { x: 32, y: 16 }, { x: 0, y: 32 }, { x: -32, y: 16 }])
assert.equal(objectDepth(2, 3, 2, 1), objectDepth(2.5, 3, 1, 1))
for (const dir of ['SW', 'SE', 'NE', 'NW'] as const) {
  assert.equal(chairDepth(2, 3, dir) > objectDepth(2, 3), dir === 'NE' || dir === 'NW')
}
const manifest = JSON.parse(readFileSync(new URL('../public/assets/iso/manifest.json', import.meta.url), 'utf8'))
for (const type of Object.keys(ROOMS) as RoomType[]) for (const level of [1, 2, 3] as const) {
  const room: Room = { id: 'test', type, x: 0, y: 0, level }, l = layoutFor(room), d = ROOMS[type]
  assert.ok(manifest.floors[l.floor], `${type}: floor`)
  assert.equal(l.seats.length, type === 'ceo' ? 1 : roomSeats(room))
  assert.equal(new Set(l.seats.map(String)).size, l.seats.length)
  for (const [i, f] of l.furniture.entries()) {
    for (const other of l.furniture.slice(i + 1)) assert.ok(!overlaps(f, other), `${type} L${level}: ${f.tex} overlaps ${other.tex}`)
    assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= d.w && f.y + f.h <= d.h, `${type} L${level}: ${f.tex} within room`)
    assert.ok(manifest.furniture[f.tex].rooms.some((t: string) => [type, 'any', 'office'].includes(t)))
  }
  l.seats.forEach(([x, y], i) => {
    assert.ok(l.furniture.some(f => f.tex.startsWith('chair_') && f.x === x && f.y === y))
    const [dx, dy] = FACING[l.seatDirs[i]]
    assert.ok(l.furniture.some(f => f.tex.startsWith('desk_') && f.x === x + dx && f.y === y + dy), `${type} L${level}: desk in front of seat ${i}`)
  })
}
// Exercise the renderer's loose-prop generator in the bedroom and every city garage/office.
for (const city of Object.values(CITIES)) for (const [w, h, garage] of [[5, 4, true], [...city.garageFloor, true], [...city.floor, false]] as [number, number, boolean][]) {
  const office = { id: 'test', city: city.id, w, h, garage, rooms: [{ id: 'founder', type: 'ceo', x: 0, y: 0 }] } as Office
  const props = officeFurniture(office)
  const all = [...props, ...layoutFor(office.rooms[0]).furniture]
  if (w === 5) assert.deepEqual(props.map(f => f.tex), ['bed_single', 'wardrobe'])
  for (const [i, f] of all.entries()) {
    assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= w && f.y + f.h <= h, `${city.id}: ${f.tex} intersects walls`)
    assert.ok(!overlaps(f, reception(office)), `${city.id}: ${f.tex} blocks reception`)
    for (const other of all.slice(i + 1)) assert.ok(!overlaps(f, other), `${city.id}: ${f.tex} overlaps ${other.tex}`)
  }
}
for (const type of Object.keys(ROOMS) as RoomType[]) for (const level of [1, 2, 3] as const) {
  const room: Room = { id: 'room', type, level, x: 2, y: 1 }
  const office = { id: 'test', w: 18, h: 11, garage: false, rooms: [room] } as Office
  const all = [...officeFurniture(office), ...layoutFor(room).furniture.map(f => ({ ...f, x: room.x + f.x, y: room.y + f.y }))]
  for (const [i, f] of all.entries()) {
    assert.ok(!overlaps(f, reception(office)), `${type} L${level}: reception`)
    assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= office.w && f.y + f.h <= office.h, `${type} L${level}: walls`)
    for (const other of all.slice(i + 1)) assert.ok(!overlaps(f, other), `${type} L${level}: generated office footprint overlap`)
  }
}
for (const seated of [true, false]) {
  const p = characterPosition(2, 3, seated)
  const t = characterTile(p.x, p.y, seated)
  assert.deepEqual(t, { x: 2, y: 3 })
}
assert.equal(CHARACTER_SCALE / 0.5, 0.76)
// Every declared animation frame exists in its atlas; this catches naming/packing drift.
assert.equal(Object.keys(manifest.characters).length, 12)
for (const c of Object.values(manifest.characters) as { atlas: string; animations: Record<string, { frames: Record<string, string[]>; fps: number }> }[]) {
  const atlas = JSON.parse(readFileSync(new URL(`../public/assets/iso/${c.atlas}.json`, import.meta.url), 'utf8'))
  for (const a of Object.values(c.animations)) {
    assert.ok(a.fps > 0)
    for (const frames of Object.values(a.frames)) for (const frame of frames) {
      assert.ok(atlas.frames[frame], frame)
      assert.ok(atlas.frames[frame].frame.h * CHARACTER_SCALE * 0.85 >= 28, `${frame}: phone default character height`)
    }
  }
}
console.log('Isometric projection, hit-testing, depth, furniture footprints, room seats and animation frames passed.')
