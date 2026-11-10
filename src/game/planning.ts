import { freelancePay, monthlyCosts, productWork } from './core.ts'
import { money } from './format.ts'
import { enterpriseAllowed, vcAllowed } from './skills.ts'
import type { FounderFocus, GameState } from './types.ts'

/** Estimates use the current team and costs; events and month-end changes can alter them. */
export function focusPreview(s: GameState, focus: FounderFocus = s.founderFocus): string {
  const planned = { ...s, founderFocus: focus }
  switch (focus) {
    case 'build': return `Est. +${Math.max(0, Math.min(100 - s.product, productWork(planned).gain)).toFixed(1)} product points`
    case 'freelance': return `Est. ${money(freelancePay(planned))} client income; ${money(monthlyCosts(planned))} running costs`
    case 'sell': return s.targetSegment === 'ent' && !enterpriseAllowed(s)
      ? 'Enterprise locked: needs Sales 4 or a Head of Sales'
      : 'Pitch your target market; customer wins are uncertain'
    case 'customers': return `Learn buyer demand and prices; target knowledge +${Number(Math.max(0, Math.min(30, 100 - s.segments[s.targetSegment].known)).toFixed(1))} points`
    case 'fundraise': return !vcAllowed(s) ? 'Practice with friends and angels; VC rounds need Fundraising 3'
      : s.stage === 'bedroom' ? 'Make your first hire before raising a seed round'
      : 'Build the funding pipeline and reassure your board'
    case 'recruit': return 'Attract more and stronger candidates next month'
  }
}
