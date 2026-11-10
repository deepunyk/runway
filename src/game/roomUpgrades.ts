import type { GameState, Room } from './types.ts'
import { ROOMS } from './offices.ts'
import { roomLevel } from './layoutEffects.ts'

/** No further upgrade is available for the founder's corner or level 3 rooms. */
export function upgradeCost(room: Room): number {
  return room.type === 'ceo' || roomLevel(room) >= 3 ? Infinity : Math.round(ROOMS[room.type].cost * (roomLevel(room) === 1 ? 1.5 : 3))
}

export function upgradeRoom(s: GameState, officeId: string, roomId: string): boolean {
  const r = s.offices.find((o) => o.id === officeId)?.rooms.find((r) => r.id === roomId)
  if (!r || s.ending) return false
  const cost = upgradeCost(r)
  if (!Number.isFinite(cost) || s.cash < cost) return false
  s.cash -= cost
  r.level = roomLevel(r) === 1 ? 2 : 3
  s.log.push({ month: s.month, text: `Upgraded ${ROOMS[r.type].name} to level ${r.level}` })
  return true
}
