import type { Skills } from './skills.ts'

export const FOUNDER_PRESETS: { name: string; icon: string; skills: Skills }[] = [
  { name: 'Hacker', icon: '⌘', skills: { engineering: 5, product: 4, sales: 1, fundraising: 1, leadership: 1, stamina: 3 } },
  { name: 'Hustler', icon: '↗', skills: { engineering: 1, product: 2, sales: 5, fundraising: 4, leadership: 1, stamina: 2 } },
  { name: 'Visionary', icon: '◇', skills: { engineering: 2, product: 5, sales: 2, fundraising: 2, leadership: 3, stamina: 1 } },
  { name: 'Bootstrapper', icon: 'ϟ', skills: { engineering: 3, product: 3, sales: 2, fundraising: 1, leadership: 1, stamina: 3 } },
]

export const DEFAULT_FOUNDER_PRESET = FOUNDER_PRESETS[3]
