import { pendingDecisions } from '../game/events.ts'
import { BEDROOM_FLOOR, hq, reception, ROOMS } from '../game/offices.ts'
import { roomSeats } from '../game/layoutEffects.ts'
import type { GameState, Message, Office, Room, RoomType } from '../game/types.ts'
import { furnitureFrame, manifest } from './atlas.ts'
import type { IsoDirection } from './iso.ts'

export interface Furn { tex: string; dir: IsoDirection; x: number; y: number; w: number; h: number; solid: boolean }
export interface RoomLayout { floor: string; furniture: Furn[]; seats: [number, number][]; seatDirs: IsoDirection[]; visit?: [number, number][] }

/** Generate each layout within the simulation's unchanged room rectangle. */
export function layoutFor(room: Pick<Room, 'type' | 'level'>): RoomLayout {
  const type = room.type, d = ROOMS[type]
  const l: RoomLayout = { floor: type === 'server' ? 'floor_server' : type === 'kitchen' ? 'floor_kitchen' : `carpet_${type}`, furniture: [], seats: [], seatDirs: [] }
  const add = (tex: string, x: number, y: number, dir: IsoDirection = 'NE', solid = true) => {
    if (!manifest.furniture[tex].rooms.some(t => t === type || t === 'any' || t === 'office')) return
    const [w, h] = furnitureFrame(tex, dir).footprint
    if (x < 0 || y < 0 || x + w > d.w || y + h > d.h) return
    if (l.furniture.some(f => overlaps(f, { x, y, w, h }))) throw new Error(`Overlapping ${type} furniture: ${tex} at ${x},${y}`)
    l.furniture.push({ tex, x, y, dir, w, h, solid })
  }
  if (d.role || type === 'ceo') {
    const n = type === 'ceo' ? 1 : roomSeats(room as Room)
    const desk = type === 'sales' ? 'desk_laptop' : type === 'ceo' ? 'desk_laptop_plain' : (room.level ?? 1) > 1 ? 'desk_dual_monitor' : 'desk_monitor'
    for (let i = 0; i < n; i++) {
      // Back row faces NE. Upgraded seats face across the last row.
      const extra = i >= d.w
      const x = type === 'ceo' ? 1 : extra ? (i - d.w) * 2 : i
      const y = extra ? 2 : 1
      const dir: IsoDirection = extra ? x + 1 >= d.w ? 'NW' : 'SE' : 'NE'
      // A compact shared desk serves the two end seats in the upgraded support pod.
      const dx = extra ? dir === 'NW' ? x - 1 : x + 1 : x
      const dy = extra ? y : y - 1
      if (!l.furniture.some(f => f.tex === desk && f.x === dx && f.y === dy)) add(desk, dx, dy, dir)
      add('chair_office', x, y, dir, false)
      l.seats.push([x, y]); l.seatDirs.push(dir)
    }
    if (type === 'ceo') add('plant_medium', 0, 0)
  } else if (type === 'meeting') {
    add('meeting_table', 0, 1, 'SW')
    for (const x of [0, 1]) { add('chair_meeting', x, 0, 'SW', false); add('chair_meeting', x, 2, 'NE', false) }
    add('whiteboard', 2, 0, 'SW')
    l.visit = [[0, 2], [1, 2], [2, 2]]
  } else if (type === 'kitchen') {
    add('kitchen_coffee', 0, 0, 'SW'); add('kitchen_sink', 1, 0, 'SW'); add('fridge', 2, 0, 'SW')
    if ((room.level ?? 1) > 1) add('kitchen_counter', 2, 1, 'SW')
    l.visit = [[0, 1], [1, 1]]
  } else {
    add('server_rack', 0, 0, 'SW'); add('server_rack', 1, 0, 'SW')
    if ((room.level ?? 1) > 1) add('server_rack', 1, 1, 'SW')
  }
  if ((room.level ?? 1) > 1 && !d.role) {
    // Decorate an unused tile without blocking the visiting spots.
    let decorated = false
    for (let y = d.h - 1; y >= 0 && !decorated; y--) for (let x = d.w - 1; x >= 0 && !decorated; x--) {
      const occupied = l.furniture.some(f => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h)
      if (!occupied && !l.visit?.some(p => p[0] === x && p[1] === y)) { add('plant_medium', x, y, 'SW'); decorated = true }
    }
  }
  return l
}

/** Footprints may touch edges, but may never share floor space. */
export function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** Loose props use the same manifest footprints as the renderer and collision map. */
export function officeFurniture(o: Office): Furn[] {
  const occupied = o.rooms.map(r => ({ x: r.x, y: r.y, w: ROOMS[r.type].w, h: ROOMS[r.type].h }))
  const furniture: Furn[] = []
  const rec = reception(o)
  const bedroom = o.garage && o.w <= BEDROOM_FLOOR[0]
  const names = bedroom ? ['bed_single', 'wardrobe'] : o.garage ? ['workbench', 'boxes_stack', 'shelves'] : ['plant_large', 'water_cooler']
  for (const tex of names) {
    const dir = 'SW', [w, h] = furnitureFrame(tex, dir).footprint
    let placed = false
    // Place tall storage on the far right, away from the founder's workstation.
    for (let y = 0; y <= o.h - h && !placed; y++) for (let x = o.w - w; x >= 0 && !placed; x--) {
      const f: Furn = { tex, dir, x, y, w, h, solid: true }
      if ([...occupied, ...furniture, rec].some(other => overlaps(f, other))) continue
      furniture.push(f)
      placed = true
    }
  }
  return furniture
}

// ---------- where decisions show up ----------

export type Anchor =
  | { officeId: string; kind: 'employee'; id: string }
  | { officeId: string; kind: 'visitor' }
  | { officeId: string; kind: 'room'; roomId: string }
  | { officeId: string; kind: 'founder' }

const VISITOR_EVENTS = new Set(['angel', 'investor_coffee', 'term_sheet', 'acquisition', 'acquihire', 'bridge'])
const ROOM_FOR_EVENT: Record<string, RoomType[]> = {
  outage: ['server', 'eng'],
  price_war: ['sales'],
  conference: ['sales'],
  launch: ['sales'],
  custom_feature: ['sales'],
  churn_threat: ['support', 'sales'],
  soc2: ['sales'],
  support_flood: ['support'],
}

export function anchorFor(s: GameState, m: Message): Anchor {
  const home = hq(s).id
  const empId = m.params?.id
  if (typeof empId === 'string') {
    const e = s.team.find((x) => x.id === empId)
    if (e) return { officeId: e.officeId, kind: 'employee', id: e.id }
  }
  if (m.eventId && VISITOR_EVENTS.has(m.eventId)) return { officeId: home, kind: 'visitor' }
  for (const type of ROOM_FOR_EVENT[m.eventId ?? ''] ?? []) {
    for (const o of s.offices) {
      const r = o.rooms.find((x) => x.type === type)
      if (r) return { officeId: o.id, kind: 'room', roomId: r.id }
    }
  }
  return { officeId: home, kind: 'founder' }
}

export function anchors(s: GameState) {
  return pendingDecisions(s).map((m) => ({ m, a: anchorFor(s, m) }))
}

export function seatOf(s: GameState, room: Room, employeeId: string): [number, number] | null {
  const idx = s.team.filter((e) => e.roomId === room.id).findIndex((e) => e.id === employeeId)
  const seat = idx < roomSeats(room) ? layoutFor(room).seats[idx] : undefined
  return seat ? [room.x + seat[0], room.y + seat[1]] : null
}

export function receptionTiles(o: Office): [number, number][] {
  const r = reception(o)
  const out: [number, number][] = []
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push([x, y])
  return out
}
