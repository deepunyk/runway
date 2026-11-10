import type { GameState, Office, Room, RoomType } from '../src/game/types.ts'
import { canPlace, ROOMS } from '../src/game/offices.ts'
import { previewEffects, roomEffects } from '../src/game/layoutEffects.ts'
import { runwayMonths } from '../src/game/core.ts'
import { upgradeCost, upgradeRoom } from '../src/game/roomUpgrades.ts'

const outputScore = (effects: { label: string; value: number }[]) => effects.filter((e) => e.label.endsWith('output')).reduce((n, e) => n + e.value, 0)

/** Score both the proposed room and the neighbours it would affect. Ties pack rooms. */
export function sensibleSpot(s: GameState, office: Office, type: RoomType): [number, number] | null {
  let best: [number, number] | null = null
  let bestScore = -Infinity
  const before = office.rooms.map((r) => outputScore(roomEffects(s, office, r)))
  for (let y = 0; y < office.h; y++) for (let x = 0; x < office.w; x++) {
    if (!canPlace(office, type, x, y)) continue
    const ghost: Room = { id: '__preview__', type, x, y }
    const proposed = { ...office, rooms: [...office.rooms, ghost] }
    const effects = previewEffects(s, office, type, x, y)
    let score = outputScore(effects)
    score += office.rooms.reduce((n, r, i) => n + outputScore(roomEffects(s, proposed, r)) - before[i], 0)
    if (!ROOMS[type].role) {
      score += effects.filter((e) => e.label.endsWith('outage risk')).reduce((n, e) => n - e.value, 0)
      score += office.rooms.reduce((n, r) => n + (roomEffects(s, proposed, r).find((e) => e.label.endsWith('morale'))?.value ?? 0), 0)
    }
    if (score > bestScore) { bestScore = score; best = [x, y] }
  }
  return best
}

export function upgradeWithSpareCash(s: GameState) {
  if (s.cash < 300_000 || runwayMonths(s) < 18) return
  for (const o of s.offices) for (const r of o.rooms) {
    if (!ROOMS[r.type].role || !s.team.some((e) => e.roomId === r.id)) continue
    if (upgradeCost(r) < s.cash * 0.04 && upgradeRoom(s, o.id, r.id)) return
  }
}
