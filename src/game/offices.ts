import { effectiveSkill, headsAllowed } from './skills.ts'
import { policyMult } from './policies.ts'
import { kitchenMorale, meetingBonus, roomOutputMultiplier, roomSeats } from './layoutEffects.ts'
import type { CityId, Employee, GameState, HeadRole, Office, Role, Room, RoomType, Segment } from './types.ts'

// ---------- data ----------

export interface CityDef {
  id: CityId
  name: string
  /** Multiplier on salaries of people hired here. */
  salary: number
  rentPerTile: number
  openCost: number
  floor: [number, number]
  eng: number
  sales: number
  support: number
  seniorChance: number
  /** Local hiring effects and persistent founding-city advantages. */
  identity: string
  living: number
  candidates: number
  quality: number
  investorInterest: number
  roundSize: number
  valuation: number
  founderSales: number
  garageFloor: [number, number]
  homeTradeoffs: string[]
  perks: string[]
}

export const CITIES: Record<CityId, CityDef> = {
  sf: {
    id: 'sf', name: 'San Francisco', salary: 1.1, rentPerTile: 44, openCost: 65_000, floor: [18, 11],
    eng: 1.05, sales: 1, support: 1, seniorChance: 0.1,
    identity: 'VC connections and senior talent, at a price', living: 1.5, candidates: 1, quality: 0.06,
    investorInterest: 8, roundSize: 1.4, valuation: 1.2, founderSales: 1, garageFloor: [10, 6],
    homeTradeoffs: ['+ Strongest investors: +8 interest, 40% larger rounds', '+ Better talent, extra candidates', '− Highest salaries and office rent', '− Living costs 50% above baseline'],
    perks: ['Top talent, top salaries', 'Sales here close more mid-market and enterprise deals (+10%)'],
  },
  nyc: {
    id: 'nyc', name: 'New York', salary: 1, rentPerTile: 42, openCost: 60_000, floor: [16, 10],
    eng: 1, sales: 1.25, support: 1, seniorChance: 0.05,
    identity: 'Enterprise sales thrive in a costly city', living: 1.3, candidates: 0, quality: 0.02,
    investorInterest: 4, roundSize: 1.2, valuation: 1.1, founderSales: 1.05, garageFloor: [10, 6],
    homeTradeoffs: ['+ Sales reps produce 25% more', '+ Enterprise conversion +15%', '+ Investors: +4 interest, 20% larger rounds', '− High living costs and rent'],
    perks: ['Sales reps 25% more productive', 'Enterprise conversion +15% with sales here', 'Expensive rent'],
  },
  austin: {
    id: 'austin', name: 'Austin', salary: 0.8, rentPerTile: 16, openCost: 35_000, floor: [18, 11],
    eng: 1, sales: 1, support: 1, seniorChance: 0,
    identity: 'A frugal home for an SMB business', living: 0.75, candidates: 0, quality: 0,
    investorInterest: -3, roundSize: 0.95, valuation: 0.95, founderSales: 1, garageFloor: [11, 6],
    homeTradeoffs: ['+ Salaries 20% below baseline', '+ SMB demand +15%, affordable rent', '+ Larger garage; living costs −25%', '− Investors: −3 interest, 5% smaller rounds'],
    perks: ['Salaries 20% lower', 'Cheap rent', 'Small-business leads +15% with sales here'],
  },
  london: {
    id: 'london', name: 'London', salary: 0.85, rentPerTile: 30, openCost: 50_000, floor: [16, 10],
    eng: 1, sales: 1, support: 1.1, seniorChance: 0,
    identity: 'European demand with a transatlantic sales gap', living: 1, candidates: 0, quality: 0.01,
    investorInterest: 1, roundSize: 0.95, valuation: 1, founderSales: 0.95, garageFloor: [10, 6],
    homeTradeoffs: ['+ Europe access: demand +15%', '+ Salaries 15% below baseline', '+ Support output +10%', '− US enterprise conversion −10%; 5% smaller rounds'],
    perks: ['Opens Europe: market demand +15% with sales here', 'Salaries 15% lower'],
  },
  bangalore: {
    id: 'bangalore', name: 'Bangalore', salary: 0.4, rentPerTile: 6, openCost: 30_000, floor: [22, 12],
    eng: 0.9, sales: 0.5, support: 1.3, seniorChance: -0.15,
    identity: 'A deep talent pool and a long runway', living: 0.4, candidates: 2, quality: 0.03,
    investorInterest: -12, roundSize: 0.55, valuation: 0.75, founderSales: 0.85, garageFloor: [12, 7],
    homeTradeoffs: ['+ Salaries and living costs −60%', '+ Two extra candidates, larger garage', '+ Support +30%; cheap, spacious offices', '− US sales harder; fewer seniors; 45% smaller rounds'],
    perks: ['Salaries 60% lower', 'Very cheap, very big floors', 'Support works around the clock (+30%)', 'Sales to US buyers is hard (-50%)', 'Fewer senior candidates'],
  },
}

export const BEDROOM_FLOOR: [number, number] = [5, 4]
/** Your parents' garage: free. Real rent starts when you move into an office. */
export const GARAGE_RENT = 0

export interface RoomDef {
  type: RoomType
  name: string
  w: number
  h: number
  cost: number
  seats: number
  role?: Role
  blurb: string
}

export const ROOMS: Record<RoomType, RoomDef> = {
  ceo: { type: 'ceo', name: 'Founder’s corner', w: 3, h: 2, cost: 0, seats: 0, blurb: 'Where you work.' },
  eng: { type: 'eng', name: 'Engineering pod', w: 4, h: 3, cost: 8_000, seats: 4, role: 'eng', blurb: 'Four engineer desks.' },
  sales: { type: 'sales', name: 'Sales floor', w: 4, h: 3, cost: 8_000, seats: 4, role: 'sales', blurb: 'Four account exec desks with phones.' },
  support: { type: 'support', name: 'Support desk', w: 3, h: 3, cost: 5_000, seats: 3, role: 'support', blurb: 'Three support desks.' },
  meeting: { type: 'meeting', name: 'Meeting room', w: 3, h: 3, cost: 10_000, seats: 0, blurb: 'Better demos: mid-market and enterprise conversion +10%. Customer insight fades slower.' },
  server: { type: 'server', name: 'Server room', w: 2, h: 2, cost: 15_000, seats: 0, blurb: 'Halves outage risk when next to engineers; cuts churn caused by tech debt.' },
  kitchen: { type: 'kitchen', name: 'Kitchen', w: 3, h: 2, cost: 6_000, seats: 0, blurb: '+6 morale within 4 tiles; +2 for the rest of this office.' },
}

export const BUILDABLE: RoomType[] = ['eng', 'sales', 'support', 'meeting', 'kitchen', 'server']

export const HEAD_LABEL: Record<HeadRole, string> = {
  eng: 'Head of Engineering',
  sales: 'Head of Sales',
  support: 'Head of Support',
  people: 'Head of People',
}

export const HEAD_BLURB: Record<HeadRole, string> = {
  eng: 'Engineers 12% more productive, tech debt builds 15% slower. Frees your time from managing engineers.',
  sales: 'Account execs 12% more productive. Frees your time from managing sales.',
  support: 'Support handles 20% more customers. Frees your time from managing support.',
  people: 'Runs hiring: more and better candidates, and interviews no longer take your time.',
}

// ---------- helpers ----------

function nid(s: GameState, prefix: string) {
  s.nextId += 1
  return `${prefix}${s.nextId}`
}

export const hq = (s: GameState) => s.offices[0]
export const officeById = (s: GameState, id: string) => s.offices.find((o) => o.id === id)
export const cityOf = (s: GameState, e: Employee) => CITIES[officeById(s, e.officeId)?.city ?? s.homeCity]

/** Tiles reserved for the entrance and reception (bottom middle of the floor). */
export function reception(o: Office): { x: number; y: number; w: number; h: number } {
  const w = o.garage ? 2 : 4
  return { x: Math.floor(o.w / 2) - w / 2, y: o.h - 2, w, h: 2 }
}

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function roomRect(r: Room) {
  const d = ROOMS[r.type]
  return { x: r.x, y: r.y, w: d.w, h: d.h }
}

export function canPlace(o: Office, type: RoomType, x: number, y: number, ignoreId?: string): boolean {
  const d = ROOMS[type]
  const rect = { x, y, w: d.w, h: d.h }
  if (x < 0 || y < 0 || x + d.w > o.w || y + d.h > o.h) return false
  if (overlaps(rect, reception(o))) return false
  return !o.rooms.some((r) => r.id !== ignoreId && overlaps(rect, roomRect(r)))
}

export function findSpot(o: Office, type: RoomType): [number, number] | null {
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (canPlace(o, type, x, y)) return [x, y]
  return null
}

export function occupants(s: GameState, roomId: string) {
  return s.team.filter((e) => e.roomId === roomId)
}

export function freeSeat(s: GameState, officeId: string, role: Role): Room | null {
  const o = officeById(s, officeId)
  if (!o) return null
  return o.rooms.find((r) => ROOMS[r.type].role === role && occupants(s, r.id).length < roomSeats(r)) ?? null
}

export function seatCount(s: GameState, officeId: string, role: Role) {
  const o = officeById(s, officeId)
  if (!o) return { used: 0, total: 0 }
  const rooms = o.rooms.filter((r) => ROOMS[r.type].role === role)
  return {
    used: rooms.reduce((n, r) => n + occupants(s, r.id).length, 0),
    total: rooms.reduce((n, r) => n + roomSeats(r), 0),
  }
}

export function hasRoom(s: GameState, type: RoomType, officeId?: string) {
  return s.offices.some((o) => (!officeId || o.id === officeId) && o.rooms.some((r) => r.type === type))
}

export function makeOffice(s: GameState, city: CityId, garage: boolean, bedroom = false): Office {
  const [w, h] = bedroom ? BEDROOM_FLOOR : garage ? CITIES[city].garageFloor : CITIES[city].floor
  const rent = bedroom ? 0 : garage ? GARAGE_RENT : Math.round((w * h * CITIES[city].rentPerTile) / 100) * 100
  return { id: nid(s, 'o'), city, garage, w, h, rooms: [], rent, siteLead: null }
}

/** First hire: you can't fit a team in your bedroom, so you rent a garage. */
export function moveToGarage(s: GameState) {
  const o = hq(s)
  o.w = CITIES[s.homeCity].garageFloor[0]
  o.h = CITIES[s.homeCity].garageFloor[1]
  o.rent = GARAGE_RENT
  s.stage = 'garage'
}

export function addRoom(s: GameState, o: Office, type: RoomType, x: number, y: number): Room {
  const r = { id: nid(s, 'r'), type, x, y }
  o.rooms.push(r)
  return r
}

export function buildRoom(s: GameState, officeId: string, type: RoomType, x: number, y: number): boolean {
  const o = officeById(s, officeId)
  if (s.stage === 'bedroom' || !o || !canPlace(o, type, x, y) || s.cash < ROOMS[type].cost) return false
  s.cash -= ROOMS[type].cost
  addRoom(s, o, type, x, y)
  return true
}

export function demolishRoom(s: GameState, officeId: string, roomId: string): boolean {
  const o = officeById(s, officeId)
  const r = o?.rooms.find((x) => x.id === roomId)
  if (!o || !r || r.type === 'ceo' || occupants(s, roomId).length > 0) return false
  o.rooms = o.rooms.filter((x) => x.id !== roomId)
  s.cash += Math.round(ROOMS[r.type].cost / 2)
  return true
}

export function moveRoom(s: GameState, officeId: string, roomId: string, x: number, y: number): boolean {
  const o = officeById(s, officeId)
  const r = o?.rooms.find((q) => q.id === roomId)
  if (!o || !r || !canPlace(o, r.type, x, y, r.id)) return false
  r.x = x
  r.y = y
  return true
}

export const officeOpenCost = (s: GameState, city: CityId) => city === s.homeCity ? 0 : CITIES[city].openCost

export function openOffice(s: GameState, city: CityId): Office | null {
  if (s.offices.some((o) => o.city === city)) return null
  const cost = officeOpenCost(s, city)
  if (s.cash < cost) return null
  s.cash -= cost
  const o = makeOffice(s, city, false)
  s.offices.push(o)
  return o
}

/** Move HQ out of the garage into a proper office in the same city. Rooms keep their positions. */
export function upgradeHq(s: GameState, free = false): boolean {
  const o = hq(s)
  if (!o.garage) return false
  if (!free) {
    if (s.cash < 20_000) return false
    s.cash -= 20_000
  }
  const [w, h] = CITIES[o.city].floor
  const old = reception(o)
  o.garage = false
  o.w = w
  o.h = h
  o.rent = Math.round((w * h * CITIES[o.city].rentPerTile) / 100) * 100
  // Rooms that would now sit on the new reception get moved somewhere free.
  for (const r of o.rooms) {
    if (!canPlace(o, r.type, r.x, r.y, r.id)) {
      const spot = (() => {
        for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (canPlace(o, r.type, x, y, r.id)) return [x, y]
        return null
      })()
      if (spot) [r.x, r.y] = spot
    }
  }
  void old
  s.flags.office = 1
  return true
}

/** Puts an employee in a free seat of their role, building a room if needed (used for migration and bots). */
export function seatOrBuild(s: GameState, e: Employee): boolean {
  let room = freeSeat(s, e.officeId, e.role)
  if (!room) {
    const o = officeById(s, e.officeId)!
    const type = e.role as RoomType
    const spot = findSpot(o, type)
    if (!spot) return false
    room = addRoom(s, o, type, spot[0], spot[1])
  }
  e.roomId = room.id
  return true
}

// ---------- heads and the founder's time ----------

export function headOf(s: GameState, role: HeadRole): Employee | null {
  const id = s.heads[role]
  return id ? s.team.find((e) => e.id === id) ?? null : null
}

export function headRoleOf(s: GameState, id: string): HeadRole | null {
  return (Object.keys(s.heads) as HeadRole[]).find((r) => s.heads[r] === id) ?? null
}

export function canHead(e: Employee, role: HeadRole) {
  return role === 'people' || e.role === role
}

export function appointHead(s: GameState, role: HeadRole, id: string | null) {
  if (id && !headsAllowed(s)) return
  if (id) {
    const e = s.team.find((x) => x.id === id)
    if (!e || !canHead(e, role)) return
    for (const r of Object.keys(s.heads) as HeadRole[]) if (s.heads[r] === id) s.heads[r] = null
    if (!s.flags[`promoted_${id}`]) {
      s.flags[`promoted_${id}`] = 1
      e.salary = Math.round((e.salary * 1.15) / 100) * 100
      e.morale = Math.min(100, e.morale + 15)
    }
  }
  s.heads[role] = id
}

export function setSiteLead(s: GameState, officeId: string, id: string | null) {
  const o = officeById(s, officeId)
  if (!o) return
  if (id && s.team.find((e) => e.id === id)?.officeId !== officeId) return
  o.siteLead = id
}

/** Clears every reference to someone who left. */
export function forgetEmployee(s: GameState, id: string) {
  for (const r of Object.keys(s.heads) as HeadRole[]) if (s.heads[r] === id) s.heads[r] = null
  for (const o of s.offices) if (o.siteLead === id) o.siteLead = null
}

export interface TimeItem {
  label: string
  pct: number
}

/** How much of your week goes to running things nobody else runs. */
export function founderTime(s: GameState): { items: TimeItem[]; free: number } {
  const items: TimeItem[] = []
  const directReports = s.team.filter(e => !headOf(s, e.role)).length
  const overloadShare = directReports ? Math.max(0, directReports - (2 + effectiveSkill(s, 'leadership'))) / directReports : 0
  const names: Record<Role, string> = { eng: 'engineers', sales: 'account execs', support: 'support staff' }
  for (const role of ['eng', 'sales', 'support'] as Role[]) {
    const n = s.team.filter((e) => e.role === role).length
    // Policy hook: remote-first makes managing without a head take more time.
    const m = policyMult(s, 'manage')
    if (n > 0 && !headOf(s, role)) items.push({ label: `Managing ${n} ${names[role]} (no head)`, pct: Math.round(Math.min(25 * m, n * overloadShare * 5 * m)) })
  }
  const hires = s.flags.hiresThisMonth ?? 0
  if (hires > 0 && !headOf(s, 'people')) items.push({ label: `Interviewing and onboarding ${hires} hire${hires > 1 ? 's' : ''}`, pct: Math.min(30, hires * 6) })
  for (const o of s.offices.slice(1)) {
    const lead = o.siteLead && s.team.some((e) => e.id === o.siteLead && e.officeId === o.id)
    if (!lead) items.push({ label: `Running ${CITIES[o.city].name} remotely (no site lead)`, pct: 10 })
  }
  if (s.flags.oneOnOneMonth === s.month) items.push({ label: 'Focused 1:1 conversation', pct: 5 })
  const used = items.reduce((n, i) => n + i.pct, 0)
  return { items, free: Math.max(10, 65 + effectiveSkill(s, 'stamina') * 5 - used) }
}

// ---------- effects on the simulation ----------

export function roleMultiplier(s: GameState, e: Employee): number {
  const city = cityOf(s, e)
  let m = e.role === 'eng' ? city.eng : e.role === 'sales' ? city.sales : city.support
  const head = headOf(s, e.role as HeadRole)
  if (head && head.id !== e.id) m *= 1.12
  if (headRoleOf(s, e.id)) m *= 0.5
  // Engineering split across time zones needs coordination.
  const o = officeById(s, e.officeId)
  if (e.role === 'eng' && o && o !== hq(s)) m *= o.siteLead && s.team.some((x) => x.id === o.siteLead) ? 0.9 : 0.72
  return m * roomOutputMultiplier(s, e)
}

export function officeMorale(s: GameState, e: Employee): [string, number][] {
  const o = officeById(s, e.officeId)
  if (!o) return []
  const out: [string, number][] = []
  const kitchen = kitchenMorale(o, o.rooms.find((r) => r.id === e.roomId))
  if (kitchen) out.push(['Kitchen', kitchen])
  if (o !== hq(s) && !(o.siteLead && s.team.some((x) => x.id === o.siteLead && x.officeId === o.id))) out.push(['No site lead', -8])
  if (headRoleOf(s, e.id) || o.siteLead === e.id) out.push(['Promoted', 4])
  return out
}

/** Market bonuses from where your sales people sit. */
export function cityMarket(s: GameState, seg: Segment): { demand: number; conv: number } {
  const salesIn = (c: CityId) => s.homeCity === c || s.team.some((e) => e.role === 'sales' && officeById(s, e.officeId)?.city === c)
  let demand = 1
  let conv = 1
  if (salesIn('london')) demand *= 1.15
  if (seg === 'smb' && salesIn('austin')) demand *= 1.15
  if (seg !== 'smb' && salesIn('sf')) conv *= 1.1
  if (seg === 'ent' && salesIn('nyc')) conv *= 1.15
  if (seg === 'ent' && s.homeCity === 'london') conv *= 0.9
  if (seg !== 'smb') conv *= 1 + Math.max(0, ...s.offices.flatMap((o) => o.rooms.filter((r) => r.type === 'meeting').map(meetingBonus))) / 100
  return { demand, conv }
}
