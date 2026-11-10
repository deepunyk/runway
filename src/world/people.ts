export const PEOPLE_COUNT = 18
export const PEOPLE_SPRITESHEET = { frameWidth: 16, frameHeight: 16, spacing: 1, margin: 0 } as const
export const PEOPLE_TEXTURE_KEY = 'people'
export const PEOPLE_TEXTURE_URL = 'assets/people.png'
export type PeopleDirection = 'left' | 'down' | 'up' | 'right'
const DIR_COL: Record<PeopleDirection, number> = { left: 0, down: 1, up: 2, right: 3 }

/** row: 0 = idle, 1/2 = walk; direction columns match the source urban sheet. */
export function peopleFrame(char: number, row: 0 | 1 | 2, dir: PeopleDirection): number {
  return (char * 3 + row) * 4 + DIR_COL[dir]
}

/** Stable FNV-1a hash: visual variety without consuming the simulation RNG. */
export function charFor(id: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193)
  return (hash >>> 0) % PEOPLE_COUNT
}

export const ISO_PEOPLE_COUNT = 12
export function isoCharFor(id: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193)
  return (hash >>> 0) % ISO_PEOPLE_COUNT
}
