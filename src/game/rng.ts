/** Seeded mulberry32 RNG whose state lives in the save, so loading a save continues the same sequence. */
export interface RngHolder {
  rng: number
}

export function rand(s: RngHolder): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function between(s: RngHolder, min: number, max: number): number {
  return min + rand(s) * (max - min)
}

export function intBetween(s: RngHolder, min: number, max: number): number {
  return Math.floor(between(s, min, max + 1))
}

export function pick<T>(s: RngHolder, items: readonly T[]): T {
  return items[Math.floor(rand(s) * items.length)]
}

export function chance(s: RngHolder, p: number): boolean {
  return rand(s) < p
}

/** Rounds a fractional count up or down at random, weighted by the fraction. */
export function stochasticRound(s: RngHolder, x: number): number {
  const base = Math.floor(x)
  return base + (rand(s) < x - base ? 1 : 0)
}

export function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x))
}
