import { ensureEcosystem } from './ecosystem.ts'
import { addRoom, hq, makeOffice, seatOrBuild, upgradeHq } from './offices.ts'
import { CAREER_VERSION, newCareer } from './career.ts'
import { legacySkills, SKILLS, type Skills } from './skills.ts'
import { SAVE_VERSION } from './sim.ts'
import type { Career, Ending, GameState } from './types.ts'

const DB_NAME = 'runway'
const STORE = 'kv'
const memory = new Map<string, unknown>()
export type StorageStatus = 'checking' | 'available' | 'saved' | 'memory'
let storageStatus: StorageStatus = 'checking'
const failedKeys = new Set<string>()
const listeners = new Set<() => void>()
export const getStorageStatus = () => storageStatus
export function subscribeStorage(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function storageResult(key: string, success: boolean, wrote = false) {
  if (!success) failedKeys.add(key)
  else if (wrote) failedKeys.delete(key)
  const next = failedKeys.size ? 'memory' : wrote ? 'saved' : storageStatus === 'checking' || storageStatus === 'memory' ? 'available' : storageStatus
  if (next === storageStatus) return
  storageStatus = next
  listeners.forEach(listener => listener())
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function get<T>(key: string): Promise<T | undefined> {
  let db: IDBDatabase | undefined
  try {
    db = await openDb()
    const value = await new Promise<T | undefined>((resolve, reject) => {
      const req = db!.transaction(STORE).objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result as T | undefined)
      req.onerror = () => reject(req.error)
    })
    storageResult(key, true)
    return failedKeys.has(key) && memory.has(key) ? memory.get(key) as T : value
  } catch {
    storageResult(key, false)
    return memory.get(key) as T | undefined
  } finally {
    db?.close()
  }
}

async function set(key: string, value: unknown): Promise<void> {
  memory.set(key, value)
  let db: IDBDatabase | undefined
  try {
    db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    storageResult(key, true, true)
  } catch {
    // Storage unavailable (private mode, blocked site data): keep the in-memory copy.
    storageResult(key, false)
  } finally {
    db?.close()
  }
}

async function del(key: string): Promise<void> {
  memory.delete(key)
  let db: IDBDatabase | undefined
  try {
    db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    storageResult(key, true, true)
  } catch {
    storageResult(key, false)
  } finally {
    db?.close()
  }
}

/** Upgrades older saves to the current format. Add a step here whenever GameState changes shape. */
function migrate(s: GameState): GameState {
  if (s.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game.')
  if (s.version < 5) s.homeCity = 'sf'
  if (s.version < 2) {
    // v1 had one office with desks and no rooms: rebuild it as an HQ with rooms for everyone.
    s.offices = []
    s.heads = { eng: null, sales: null, support: null, people: null }
    const home = makeOffice(s, s.homeCity, true)
    s.offices.push(home)
    addRoom(s, home, 'ceo', 0, 0)
    if (s.flags.office) {
      upgradeHq(s, true)
      s.extraOverhead = Math.max(0, s.extraOverhead - 6_000)
    }
    for (const e of [...s.team, ...s.candidates]) {
      e.officeId = home.id
      e.roomId = null
    }
    for (const e of s.team) if (!seatOrBuild(s, e) && hq(s).garage) {
      upgradeHq(s, true)
      seatOrBuild(s, e)
    }
    s.version = 2
  }
  if (s.version < 3) {
    // v2 had one price and a 36-month run.
    const old = (s as unknown as { price?: number }).price ?? 99
    s.prices = { smb: old, mid: Math.max(old, 600), ent: Math.max(old, 3_500) }
    s.founderRep = s.founder === 'serial' ? 40 : 10
    if (s.seedRound) s.seedRound.stage = 'seed'
    if (s.ending && ['seriesA', 'hotSeriesA', 'lifestyle', 'zombie'].includes(s.ending.id) && s.stage !== 'garage') s.ending = null
    s.version = 3
  }
  if (s.version < 4) {
    // Historical companies keep their original market rules; drafts start next quarter.
    s.roadmap ??= { owned: [], offer: null, building: null }
    s.scenarioApplied ??= false
    s.version = 4
  }
  if (s.version < 5) s.version = 5
  if (s.version < 6) {
    if (s.flags.tutorial && !s.flags.tutorialDone) s.flags.tutorialStep = (s.flags.tutorialStep ?? 0) + 1
    s.skills = legacySkills(s.founder ?? 'dropout')
    s.skillXP = Object.fromEntries(SKILLS.map(k => [k, 0])) as Skills
    s.avatar = 0
    s.founderName = 'You'
    s.items = []
    s.skillUps = []
    s.version = 6
  }
  if (s.version < 7) s.version = 7
  ensureEcosystem(s)
  s.version = SAVE_VERSION
  return s
}

export function migrateCareer(c: Career): Career {
  if (c.version > CAREER_VERSION) throw new Error('This career comes from a newer version.')
  if (c.version < 2) {
    c.skills = legacySkills(c.archetype ?? 'dropout')
    c.skillXP = Object.fromEntries(SKILLS.map(k => [k, 0])) as Skills
    c.avatar = 0
    c.startingCash = c.wealth
    delete c.archetype
    c.version = CAREER_VERSION
  }
  return c
}

export async function loadCareer(): Promise<Career | null> {
  const c = await get<Career>('career')
  if (c) return migrateCareer(c)
  // Saves from before careers existed: wrap the current company in a career.
  const s = await get<GameState>('current')
  if (!s) return null
  const migrated = migrate(s)
  const career = { ...newCareer('You'), skills: migrated.skills, skillXP: migrated.skillXP, active: !s.ending, version: CAREER_VERSION }
  await set('career', career)
  return career
}

export async function saveCareer(c: Career): Promise<void> {
  await set('career', c)
}

export async function clearCareer(): Promise<void> {
  await del('career')
  await clearCurrent()
}

export function requestPersistence() {
  try {
    void navigator.storage?.persist?.().catch(() => {})
  } catch {
    // ignore
  }
}

export async function loadGame(): Promise<GameState | null> {
  const s = await get<GameState>('current')
  return s ? migrate(s) : null
}

let gameSaveQueue: Promise<void> = Promise.resolve()
export function saveGame(s: GameState): Promise<void> {
  const snapshot = structuredClone(s)
  const next = gameSaveQueue.then(() => writeGame(snapshot))
  gameSaveQueue = next.catch(() => {})
  return next
}

async function writeGame(s: GameState): Promise<void> {
  const prev = await get<GameState>('current')
  if (prev && prev.month !== s.month && !prev.ending) {
    const backups = (await get<GameState[]>('backups')) ?? []
    await set('backups', [prev, ...backups.filter((b) => b.month !== prev.month)].slice(0, 3))
  }
  await set('current', s)
}

export async function loadBackups(): Promise<GameState[]> {
  return ((await get<GameState[]>('backups')) ?? []).map(migrate)
}

export async function clearCurrent(): Promise<void> {
  await gameSaveQueue
  await del('current')
  await del('backups')
}

export interface RunRecord {
  companyName: string
  founder: string
  ending: Ending
  finishedAt: number
}

export async function recordRun(s: GameState): Promise<void> {
  if (!s.ending) return
  const runs = (await get<RunRecord[]>('runs')) ?? []
  if (runs.some((r) => r.finishedAt === s.lastPlayed && r.companyName === s.companyName)) return
  runs.push({ companyName: s.companyName, founder: s.founderName, ending: s.ending, finishedAt: s.lastPlayed })
  await set('runs', runs.sort((a, b) => b.ending.score - a.ending.score).slice(0, 20))
}

export async function loadRuns(): Promise<RunRecord[]> {
  return (await get<RunRecord[]>('runs')) ?? []
}

export function exportSave(s: GameState) {
  const blob = new Blob([JSON.stringify(s)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `runway-${s.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-month-${s.month}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export { migrate }

export async function importSave(file: File): Promise<GameState> {
  const s = JSON.parse(await file.text()) as GameState
  if (typeof s !== 'object' || typeof s.version !== 'number' || typeof s.month !== 'number' || !s.companyName || !Array.isArray(s.team)) {
    throw new Error('That file is not a Runway save.')
  }
  return migrate(s)
}
