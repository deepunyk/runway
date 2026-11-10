import type { Employee, GameState, Office, Room, RoomType } from './types.ts'
import { ROOMS, roomRect } from './offices.ts'

/** Shortest straight-line distance between rectangle edges, in floor tiles. */
export function roomDistance(a: Room, b: Room): number {
  const ra = roomRect(a), rb = roomRect(b)
  return Math.hypot(Math.max(0, ra.x - rb.x - rb.w, rb.x - ra.x - ra.w), Math.max(0, ra.y - rb.y - rb.h, rb.y - ra.y - ra.h))
}

export const roomLevel = (r: Room) => r.level ?? 1
export const roomSeats = (r: Room) => ROOMS[r.type].seats + (ROOMS[r.type].role ? roomLevel(r) - 1 : 0)
export const kitchenRadius = (r: Room) => 4 + 2 * (roomLevel(r) - 1)
export const meetingBonus = (r: Room) => 10 + 5 * (roomLevel(r) - 1)
const neighbours = (o: Office, r: Room) => o.rooms.filter((other) => other.id !== r.id && roomDistance(r, other) <= 1)

function outputEffects(o: Office, r: Room): { label: string; value: number }[] {
  const near = neighbours(o, r)
  const out: { label: string; value: number }[] = []
  if (ROOMS[r.type].role && roomLevel(r) > 1) out.push({ label: 'Room upgrade · output', value: (roomLevel(r) - 1) * 5 })
  if (r.type === 'eng') {
    if (near.some((n) => n.type === 'sales')) out.push({ label: 'Sales noise · output', value: -10 })
    if (near.some((n) => n.type === 'meeting' || n.type === 'kitchen')) out.push({ label: 'Foot traffic · output', value: -5 })
    if (near.some((n) => n.type === 'eng')) out.push({ label: 'Nearby engineers · output', value: 5 })
  }
  if (r.type === 'sales') {
    const bonus = Math.max(0, ...near.filter((n) => n.type === 'meeting').map(meetingBonus))
    if (bonus) out.push({ label: 'Nearby meeting room · output', value: bonus })
  }
  if (r.type === 'support' && near.some((n) => n.type === 'eng')) out.push({ label: 'Quick bug help · output', value: 10 })
  return out
}

export function kitchenMorale(o: Office, r?: Room): number {
  const kitchens = o.rooms.filter((n) => n.type === 'kitchen')
  return kitchens.some((n) => r && roomDistance(r, n) <= kitchenRadius(n)) ? 6 : kitchens.length ? 2 : 0
}

/** Only the best connected server room counts; duplicate rooms do not stack. */
export function outageMultiplier(s: GameState): number {
  return Math.min(1, ...s.offices.flatMap((o) => o.rooms
    .filter((r) => r.type === 'server' && neighbours(o, r).some((n) => n.type === 'eng'))
    .map((r) => 0.5 - 0.1 * (roomLevel(r) - 1))))
}

/** Percent values except labels explicitly marked morale or tiles. */
export function roomEffects(_s: GameState, office: Office, room: Room): { label: string; value: number }[] {
  const out = outputEffects(office, room)
  const morale = kitchenMorale(office, room)
  if (morale) out.push({ label: 'Kitchen · morale', value: morale })
  if (room.type === 'kitchen') out.push({ label: 'Kitchen reach · tiles', value: kitchenRadius(room) })
  if (room.type === 'meeting') out.push({ label: 'Nearby sales · output', value: meetingBonus(room) })
  if (room.type === 'server' && neighbours(office, room).some((n) => n.type === 'eng')) out.push({ label: 'Connected to engineers · outage risk', value: -50 - 10 * (roomLevel(room) - 1) })
  return out
}

export function roomOutputMultiplier(s: GameState, employee: Employee): number {
  const o = s.offices.find((o) => o.id === employee.officeId)
  const r = o?.rooms.find((r) => r.id === employee.roomId)
  if (!o || !r || ROOMS[r.type].role !== employee.role) return 1
  return 1 + outputEffects(o, r).reduce((sum, e) => sum + e.value, 0) / 100
}

export function previewEffects(s: GameState, office: Office, type: RoomType, x: number, y: number): { label: string; value: number }[] {
  const room: Room = { id: '__preview__', type, x, y }
  return roomEffects(s, { ...office, rooms: [...office.rooms, room] }, room)
}
