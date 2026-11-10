import { pendingDecisions } from '../game/events.ts'
import { hq, reception } from '../game/offices.ts'
import { roomSeats } from '../game/layoutEffects.ts'
import type { GameState, Message, Office, Room, RoomType } from '../game/types.ts'

/** A piece of furniture inside a room, relative to the room's top-left tile. */
export interface Furn {
  minLevel?: 1 | 2 | 3
  tex: string
  frame?: number
  x: number
  y: number
  w?: number
  h?: number
  solid?: boolean
  /** Drawn above whatever sits on the same tile (monitors on desks). */
  over?: boolean
  /** Vertical nudge in tiles, for things that sit on top of desks. */
  dy?: number
}

export interface RoomLayout {
  floor: string
  furniture: Furn[]
  /** Chair tiles, one per seat. */
  seats: [number, number][]
  /** Where people stand when they visit (kitchen counter, meeting table). */
  visit?: [number, number][]
}

const deskRow = (n: number, top: 'monitor' | 'phoneset'): Furn[] =>
  Array.from({ length: n }, (_, i) => [
    { tex: 'desk', x: i, y: 0, dy: 0.3, solid: true },
    { tex: top, x: i, y: 0, dy: -0.1, over: true },
    { tex: 'chair', x: i, y: 1, dy: 0 },
  ]).flat()

/** Two extra workstations fit along the otherwise empty back row. */
const upgradeDesks = (top: 'monitor' | 'phoneset'): Furn[] =>
  ([2, 3] as const).flatMap((minLevel, i) => [
    { tex: 'desk', x: i * 2, y: 2, dy: 0.3, minLevel },
    { tex: top, x: i * 2, y: 2, dy: -0.1, over: true, minLevel },
    { tex: 'chair', x: i * 2, y: 2, dy: 0.6, minLevel },
  ])

export const LAYOUTS: Record<RoomType, RoomLayout> = {
  ceo: {
    floor: 'floor_ceo',
    furniture: [
      { tex: 'plant', x: 0, y: 0, solid: true },
      { tex: 'desk', x: 1, y: 0, solid: true },
      { tex: 'laptop', x: 1, y: 0, dy: -0.4, over: true },
      { tex: 'chair', x: 1, y: 1, dy: -0.3 },
      { tex: 'shelf', x: 2, y: 0, solid: true },
    ],
    seats: [[1, 1]],
  },
  eng: { floor: 'floor_eng', furniture: [...deskRow(4, 'monitor'), ...upgradeDesks('monitor')], seats: [[0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [2, 2]] },
  sales: { floor: 'floor_sales', furniture: [...deskRow(4, 'phoneset'), ...upgradeDesks('phoneset')], seats: [[0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [2, 2]] },
  support: { floor: 'floor_support', furniture: [...deskRow(3, 'monitor'), ...upgradeDesks('monitor')], seats: [[0, 1], [1, 1], [2, 1], [0, 2], [2, 2]] },
  meeting: {
    floor: 'floor_meeting',
    furniture: [
      { tex: 'table_wide', x: 0, y: 1, w: 3, solid: true },
      { tex: 'chair', x: 0, y: 0, dy: 0.2 },
      { tex: 'chair', x: 1, y: 0, dy: 0.2 },
      { tex: 'chair', x: 2, y: 0, dy: 0.2 },
      { tex: 'chair', x: 0, y: 2, dy: -0.3 },
      { tex: 'chair', x: 2, y: 2, dy: -0.3 },
    ],
    seats: [],
    visit: [[0, 2], [2, 2], [1, 2]],
  },
  server: {
    floor: 'floor_tile',
    furniture: [
      { tex: 'server', x: 0, y: 0, h: 2, solid: true },
      { tex: 'server', x: 1, y: 0, h: 2, solid: true },
    ],
    seats: [],
  },
  kitchen: {
    floor: 'floor_tile',
    furniture: [
      { tex: 'counter', x: 0, y: 0, solid: true },
      { tex: 'coffee', x: 0, y: 0, dy: -0.5, over: true },
      { tex: 'counter', x: 1, y: 0, solid: true },
      { tex: 'fridge', x: 2, y: 0, h: 2, solid: true },
      { tex: 'table_small', x: 0, y: 1, solid: true },
    ],
    seats: [],
    visit: [[1, 1]],
  },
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
  const seat = idx < roomSeats(room) ? LAYOUTS[room.type].seats[idx] : undefined
  return seat ? [room.x + seat[0], room.y + seat[1]] : null
}

export function receptionTiles(o: Office): [number, number][] {
  const r = reception(o)
  const out: [number, number][] = []
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push([x, y])
  return out
}
