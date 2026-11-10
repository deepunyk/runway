import { STAGES } from './data.ts'
import { money } from './format.ts'
import type { GameState, Stage } from './types.ts'

/** Older saves retain only their latest round and decision log. */
export function fundingSummary(s: GameState): string[] {
  const lines: string[] = []
  const starting = s.flags.startingAngels ?? 0
  if (starting > 0) lines.push(`Starting angels: ${money(starting)}`)
  if (s.flags.angelRaised || s.inbox.some((m) => m.eventId === 'angel' && m.resolved === 'accept') || s.log.some((l) => l.text === 'Want $150k? → Take the money')) {
    lines.push(`Angel cheque: ${money(150_000)} from Orin Bellweather`)
  }
  if (s.flags.bridge) lines.push('Emergency bridge')
  const rounds = s.raised ?? (s.seedRound ? [{ stage: s.seedRound.stage ?? s.stage, investor: s.seedRound.investor, amount: s.seedRound.raised }] : [])
  for (const round of rounds) lines.push(`${STAGES[round.stage as Stage]?.name ?? round.stage}: ${money(round.amount)} from ${round.investor}`)
  return lines.length ? lines : ['Bootstrapped']
}
