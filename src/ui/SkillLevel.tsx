import { skillDescription, skillEffect, skillName, skillUnlock, type Skill } from '../game/skills.ts'

export function SkillPips({ skill, level, bonus = 0 }: { skill: Skill; level: number; bonus?: number }) {
  const effective = Math.min(10, level + bonus)
  const shownBonus = effective - level
  return <span className="skill-pips" role="img" aria-label={`${skillName(skill)}: level ${level} of 10${shownBonus > 0 ? `, plus ${shownBonus} from items, effective level ${effective}` : ''}`}>
    {Array.from({ length: 10 }, (_, i) => <span key={i} aria-hidden="true" className={i < level ? 'learned' : i < effective ? 'bonus' : ''} />)}
  </span>
}

export function SkillText({ skill, level, unlocked = false }: { skill: Skill; level: number; unlocked?: boolean }) {
  const gate = skillUnlock[skill]
  const reached = gate && (level >= gate.level || unlocked)
  return <div className="skill-copy">
    <div className="skill-description">{skillDescription(skill, level)}</div>
    <div className="skill-numbers">{skillEffect(skill, level)}</div>
    {gate && <span className={`skill-unlock ${reached ? 'reached' : ''}`}>
      <span aria-hidden="true">{reached ? '✓' : '◇'}</span> Lv {gate.level}: {gate.label}
      <span className="sr-only">{reached ? ' — unlocked' : ' — locked'}</span>
    </span>}
  </div>
}
