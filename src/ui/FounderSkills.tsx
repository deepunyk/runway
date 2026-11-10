import { SkillPips, SkillText } from './SkillLevel.tsx'
import { useState } from 'react'
import { ITEMS, SKILLS, buyItem, cancelItem, effectiveSkill, growthHint, itemBonus, skillName, xpNeeded } from '../game/skills.ts'
import type { GameState } from '../game/types.ts'
import { money } from '../game/format.ts'
import { Bar, SheetTabs, Pager, Info } from './bits.tsx'
import { characterPalette } from '../world/characterArt.ts'

export function Avatar({ index }: { index: number }) {
  const p = characterPalette(index)
  return <span className="founder-avatar"><svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="60" rx="20" ry="3" fill="#463e3918" /><rect x="14" y="37" width="36" height="24" rx="12" fill={p.shirt} /><ellipse cx="32" cy="26" rx="17" ry="20" fill={p.skin} /><path d="M15 26C9 0 55-3 49 28L43 19C31 28 24 15 15 26Z" fill={p.hair} /><circle cx="25" cy="29" r="1.8" fill="#473c38" /><circle cx="39" cy="29" r="1.8" fill="#473c38" /><path d="M28 37Q32 40 36 37" fill="none" stroke="#ac795f" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
}
export function FounderSkills({ s, update }: { s: GameState; update: (fn: (s: GameState) => void) => void }) {
  const [skill, setSkill] = useState(SKILLS[0] as typeof SKILLS[number])
  const [page, setPage] = useState(0)
  const [tab, setTab] = useState<'skills' | 'items'>('skills')
  return <div className="hud-box stack founder-skills">
    <div className="row"><Avatar index={s.avatar} /><h3>{s.founderName}</h3></div>
    <SheetTabs value={tab} onChange={setTab} tabs={[{ id: 'skills', label: 'Skills' }, { id: 'items', label: 'Items' }]} />
    {tab === 'skills' ? <>
      <SheetTabs value={skill} onChange={setSkill} tabs={SKILLS.map(k => ({ id: k, label: skillName(k) }))} />
      {[skill].map(k => <div key={k} className="stack skill-detail">
        <div className="skill-heading"><b>{skillName(k)} · Level {s.skills[k]}</b><SkillPips skill={k} level={s.skills[k]} bonus={itemBonus(s, k)} /></div>
        {itemBonus(s, k) > 0 && <span className="skill-numbers">+{itemBonus(s, k)} from items · effective level {effectiveSkill(s, k)} (teal pips)</span>}
        <Info label={`${skillName(k)} effects`}><SkillText skill={k} level={effectiveSkill(s, k)} unlocked={k === 'sales' && !!s.heads.sales} /></Info>
        <Bar value={s.skillXP[k]} max={xpNeeded(s.skills[k])} />
        <span className="small">{s.skills[k] === 10 ? 'Mastered' : `${Math.floor(s.skillXP[k])} / ${xpNeeded(s.skills[k])} XP · ${Math.ceil(xpNeeded(s.skills[k]) - s.skillXP[k])} to next level`}</span>
        <span className="muted small">{growthHint[k]}</span>
      </div>)}
    </> : <>
      <p className="small">Company cash: <b>{money(s.cash)}</b>. Equipment belongs to this company. Books and learned XP stay with you.</p>
      {ITEMS.slice(page * 2, page * 2 + 2).map(i => <div key={i.id} className="skill-detail stack"><b>{i.name}</b><Info label={`${i.name} effects`}>{i.description}</Info><span className="small">{money(i.cost)}{i.monthly ? ` + ${money(i.monthly)}/month` : ''}{i.equity ? ` · ${i.equity}% equity` : ''}</span>
        {s.items.includes(i.id) ? <div className="row"><span className="chip">{i.xp ? 'Consumed' : 'Owned'}</span>{i.monthly && <button className="btn" onClick={() => update(x => cancelItem(x, i.id))}>Cancel subscription</button>}</div> : <button className="btn" disabled={s.cash < i.cost || s.founderEquity <= (i.equity ?? 0)} onClick={() => update(x => { buyItem(x, i.id) })}>{s.cash < i.cost ? `Needs ${money(i.cost)} cash` : s.founderEquity <= (i.equity ?? 0) ? `Needs more than ${i.equity}% equity` : 'Buy'}</button>}
      </div>)}
      <Pager page={page} count={ITEMS.length} size={2} onChange={setPage} />
    </>}
  </div>
}
