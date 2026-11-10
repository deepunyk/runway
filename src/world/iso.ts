/** Logical (1x) 2:1 projection. Positions are footprint minimum corners. */
export const TILE_W = 64
export const TILE_H = 32
export type IsoDirection = 'SW' | 'SE' | 'NE' | 'NW'
export const FACING: Record<IsoDirection, readonly [number, number]> = {
  SW: [0, 1], SE: [1, 0], NE: [0, -1], NW: [-1, 0],
}
export function toScreen(x: number, y: number) { return { x: (x - y) * 32, y: (x + y) * 16 } }
export function toTile(x: number, y: number) { return { x: x / 64 + y / 32, y: y / 32 - x / 64 } }
export function tileAt(x: number, y: number) {
  const p = toTile(x, y)
  return { x: Math.floor(p.x), y: Math.floor(p.y) }
}
export function footprint(x: number, y: number, w: number, h: number) {
  return [toScreen(x, y), toScreen(x + w, y), toScreen(x + w, y + h), toScreen(x, y + h)]
}
export function objectDepth(x: number, y: number, w = 1, h = 1) { return 100 + (x + w / 2 + y + h / 2) * 10 }
export function chairDepth(x: number, y: number, dir: IsoDirection) {
  return objectDepth(x, y) + (dir === 'NE' || dir === 'NW' ? 0.1 : -0.1)
}
export function officeBounds(w: number, h: number) {
  return { x: -h * 32 - 24, y: -96, w: (w + h) * 32 + 48, h: (w + h) * 16 + 136 }
}

export const CHARACTER_SCALE = 0.38
// Align reduced characters with the full-size chair seat, rather than its floor pivot.
export function characterPosition(x: number, y: number, seated = false) {
  const p = toScreen(x, y)
  return seated ? { x: p.x - 5, y: p.y - 18 } : p
}
export function characterTile(x: number, y: number, seated = false) {
  return toTile(x + (seated ? 5 : 0), y + (seated ? 18 : 0))
}
