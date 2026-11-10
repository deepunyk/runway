import { useEffect, useRef } from 'react'
import { totalCustomers } from '../game/core.ts'
import { pendingDecisions } from '../game/events.ts'
import type { GameState } from '../game/types.ts'
import { playAlert, playCoin, playFanfare, playGong, playHire, playMonthEnd, playSad } from './sfx.ts'

function snapshot(s: GameState) {
  return {
    startedAt: s.startedAt,
    companyName: s.companyName,
    month: s.month,
    customers: totalCustomers(s),
    decisions: new Set(pendingDecisions(s).map((m) => m.id)),
    stage: s.stage,
    team: s.team.length,
    skill: s.skillUps[s.skillUps.length - 1]?.id ?? 0,
    round: s.seedRound?.startMonth,
    rounds: s.raised?.length ?? 0,
    ending: s.ending?.id,
  }
}

/** Mount once in the active company screen. Copies values to support mutable updates. */
export function useSfxForState(s: GameState): void {
  const previous = useRef<ReturnType<typeof snapshot> | null>(null)
  useEffect(() => {
    const next = snapshot(s)
    const prev = previous.current
    previous.current = next
    // Loading another company/save should not sound like a turn being played.
    if (!prev || next.startedAt !== prev.startedAt || next.companyName !== prev.companyName || next.month < prev.month) return
    if (next.month > prev.month) playMonthEnd()
    const newEnding = next.ending && next.ending !== prev.ending
    if (newEnding) {
      if (next.ending === 'ipo' || next.ending === 'acquired') playFanfare()
      else playSad()
    } else {
      if (next.stage !== prev.stage || next.rounds > prev.rounds || next.round !== prev.round) playFanfare()
      else if (next.skill > prev.skill) playCoin()
      if (next.team > prev.team) playHire()
      if (next.team < prev.team) playSad()
    }
    if ([...next.decisions].some((id) => !prev.decisions.has(id))) playAlert()
    if (next.customers > prev.customers) {
      const gain = next.customers - prev.customers
      if (gain >= Math.max(10, prev.customers * 0.25)) playGong()
      else playCoin()
    }
  })
}
