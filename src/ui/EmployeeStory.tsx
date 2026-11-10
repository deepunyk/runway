import { employeeStory, levelInfo, personStatus } from '../game/people.ts'
import type { GameState } from '../game/types.ts'
import { Bar, KV, Paged, Info } from './bits.tsx'

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Level, progress to the next level, what is going on with them, and their story so far. */
export function EmployeeStory({ s, id }: { s: GameState; id: string }) {
  const e = s.team.find((x) => x.id === id)
  if (!e) return null
  const info = levelInfo(e)
  const status = personStatus(s, e)
  const lines = employeeStory(e)
  return (
    <div className="card">
      <h3>Story</h3>
      <KV k={capital(info.title)} v={`Level ${info.level} of 4`} />
      <Bar value={info.progress} max={1} tone={info.next === null ? 'good' : undefined} />
      <div className="muted small" style={{ marginTop: 4 }}>
        {info.next === null ? 'Top of the ladder.' : <>{Math.round(info.progress * 100)}% to next level <Info>People grow faster when busy and when their department has a head.</Info></>}
      </div>
      {status.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {status.map((st) => (
            <span key={st.label} className={`chip ${st.tone}`}>{st.label}</span>
          ))}
        </div>
      )}
      <ul className="small" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
        <Paged>{[...lines].reverse().map((line, i) => (
          <li key={`${lines.length - i}-${line}`} style={{ marginTop: 2 }}>{line}</li>
        ))}</Paged>
      </ul>
    </div>
  )
}
