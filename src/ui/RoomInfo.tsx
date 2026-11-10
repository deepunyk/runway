import { Info, Paged } from './bits.tsx'
import type { GameState } from '../game/types.ts'
import { ROOMS } from '../game/offices.ts'
import { roomEffects, roomLevel, roomSeats } from '../game/layoutEffects.ts'
import { upgradeCost, upgradeRoom } from '../game/roomUpgrades.ts'
import { money } from '../game/format.ts'
import './RoomInfo.css'

export function RoomEffects({ s, officeId, roomId, update }: {
  s: GameState
  officeId: string
  roomId: string
  update: (fn: (s: GameState) => void) => void
}) {
  const office = s.offices.find((o) => o.id === officeId)
  const room = office?.rooms.find((r) => r.id === roomId)
  if (!office || !room) return null
  const effects = roomEffects(s, office, room)
  const cost = upgradeCost(room)
  const seats = roomSeats(room)
  return <section className="runway-room-info" aria-label={`${ROOMS[room.type].name} effects`}>
    <p>Level {roomLevel(room)}{seats > 0 ? ` · ${seats} seats` : ''}</p>
    {effects.length ? <ul><Paged>{effects.map(({ label, value }) => <li key={label}>
      <span>{label}</span><strong>{value < 0 ? '−' : '+'}{Math.abs(value)}{label.endsWith('morale') || label.endsWith('tiles') ? '' : '%'}</strong>
    </li>)}</Paged></ul> : <p>No neighbour effects.</p>}
    {Number.isFinite(cost) ? <>
      <Info>{ROOMS[room.type].role ? 'Next level: +1 seat and +5% output.' : room.type === 'kitchen' ? 'Next level: kitchen reaches 2 tiles farther.' : room.type === 'meeting' ? 'Next level: sales bonuses rise by 5%.' : 'Next level: outage risk falls another 10% when next to engineers.'}</Info>
      <button type="button" disabled={!!s.ending || s.cash < cost} onClick={() => update((draft) => { upgradeRoom(draft, officeId, roomId) })}>Upgrade · {money(cost)}</button>
      {s.cash < cost && <p>Need {money(cost - s.cash)} more.</p>}
    </> : <p>{room.type === 'ceo' ? 'No upgrades for this room.' : 'Fully upgraded.'}</p>}
  </section>
}
