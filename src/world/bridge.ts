import type { GuideTarget } from '../game/tutorial.ts'
import type { GameState, RoomType } from '../game/types.ts'

/** What the player clicked in the world. */
export type Interaction =
  | { kind: 'room'; officeId: string; roomId: string }
  | { kind: 'employee'; id: string }
  | { kind: 'candidate'; id: string }
  | { kind: 'founder' }
  | { kind: 'decision'; messageId: string }

export interface BuildMode {
  type: RoomType
  /** Set when moving an existing room instead of building a new one. */
  roomId?: string
}

/** Shared between React and the Phaser scene. */
export interface Bridge {
  state: GameState | null
  /** Which office the camera shows. */
  view: string | null
  build: BuildMode | null
  /** True while a React panel is open: the world ignores clicks. */
  blocked: boolean
  onInteract: (i: Interaction) => void
  onHover: (label: string | null) => void
  onPlace: (x: number, y: number) => void
  /** Screen area covered by the React HUD (CSS pixels), so the scene can fit the camera to what is visible. */
  insets?: { top: number; bottom: number; left: number }
  /** Touch build mode: the scene reports where the ghost room sits and whether it fits there. */
  onPreview?: (x: number, y: number, ok: boolean) => void
  /** Touch build mode: set by the scene; places the ghost room at its current spot. */
  confirmPlace?: () => void
  /** Onboarding: something in the office to point at with a bouncing arrow (see guide.ts). */
  highlight?: GuideTarget | null
  listeners: Set<() => void>
  monthListeners: Set<() => void>
  lastMonth: number | null
}

export function createBridge(): Bridge {
  return {
    state: null,
    view: null,
    build: null,
    blocked: false,
    onInteract: () => {},
    onHover: () => {},
    onPlace: () => {},
    listeners: new Set(),
    monthListeners: new Set(),
    lastMonth: null,
  }
}

/** Tells the world something changed (state, office shown, or build mode). */
export function notify(b: Bridge) {
  b.listeners.forEach((l) => l())
  if (b.state && b.lastMonth !== null && b.lastMonth !== b.state.month) b.monthListeners.forEach((l) => l())
  if (b.state) b.lastMonth = b.state.month
}
