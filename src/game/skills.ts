import type { FounderId, GameState } from './types.ts'

export const SKILLS = ['engineering', 'product', 'sales', 'fundraising', 'leadership', 'stamina'] as const
export type Skill = typeof SKILLS[number]
export type Skills = Record<Skill, number>
export const skillName = (k: Skill) => k[0].toUpperCase() + k.slice(1)
export const baseSkills = (): Skills => ({ engineering: 1, product: 1, sales: 1, fundraising: 1, leadership: 1, stamina: 1 })
export function legacySkills(id: FounderId): Skills {
  const spreads: Record<FounderId, number[]> = { engineer: [5, 3, 1, 3, 2, 3], seller: [1, 2, 5, 3, 3, 2], dropout: [3, 3, 3, 2, 2, 3], serial: [5, 5, 5, 6, 5, 4] }
  return Object.fromEntries(SKILLS.map((k, i) => [k, spreads[id]?.[i] ?? 1])) as Skills
}
export const pointsSpent = (skills: Skills) => SKILLS.reduce((n, k) => n + skills[k] - 1, 0)
export const validCreation = (skills: Skills) => SKILLS.every((k) => Number.isInteger(skills[k]) && skills[k] >= 1 && skills[k] <= 5) && pointsSpent(skills) <= 12
export function creationCash(skills: Skills) {
  if (!validCreation(skills)) throw new Error('Choose levels 1–5 using at most 12 points.')
  return 3_000 + (12 - pointsSpent(skills)) * 3_000
}
export const xpNeeded = (level: number) => Math.round(35 * level ** 1.85)
export interface FounderItem { id: string; name: string; cost: number; monthly?: number; skill?: Skill; bonus?: number; xp?: number; equity?: number; description: string }
export const ITEMS: FounderItem[] = [
  { id: 'laptop', name: 'Sparrow notebook', cost: 2400, skill: 'engineering', bonus: 1, description: '+1 Engineering. Replaced by the workstation.' },
  { id: 'workstation', name: 'Kestrel workstation', cost: 9000, skill: 'engineering', bonus: 2, description: '+2 Engineering; replaces the notebook bonus.' },
  { id: 'desk', name: 'Rise desk', cost: 1800, skill: 'stamina', bonus: 1, description: '+1 Stamina.' },
  { id: 'gym', name: 'Second Wind club', cost: 200, monthly: 180, skill: 'stamina', bonus: 1, description: '+1 Stamina while subscribed.' },
  { id: 'crm', name: 'Handshake CRM', cost: 400, monthly: 300, skill: 'sales', bonus: 1, description: '+1 Sales while subscribed.' },
  { id: 'coach', name: 'Clear Story coach', cost: 800, monthly: 600, description: 'Fundraising XP ×1.5 while subscribed.' },
  { id: 'codebook', name: 'Small Systems, Strong Foundations', cost: 1200, skill: 'engineering', xp: 90, description: 'Read once: +90 Engineering XP, permanently.' },
  { id: 'peoplebook', name: 'The Listening Manager', cost: 1200, skill: 'leadership', xp: 90, description: 'Read once: +90 Leadership XP, permanently.' },
  { id: 'conference', name: 'Foundry Exchange ticket', cost: 3000, skill: 'sales', xp: 100, description: '+100 Sales XP and extra leads for three months.' },
  { id: 'mentor', name: 'Northlight mentor', cost: 0, equity: 1.5, skill: 'fundraising', bonus: 1, description: '+1 Fundraising for this company; costs 1.5% equity.' },
]
export function itemBonus(s: GameState, k: Skill): number {
  return ITEMS.filter((i) => s.items.includes(i.id) && i.skill === k && !(i.id === 'laptop' && s.items.includes('workstation'))).reduce((n, i) => n + (i.bonus ?? 0), 0)
}
export const effectiveSkill = (s: GameState, k: Skill) => Math.min(10, s.skills[k] + itemBonus(s, k))
export const skillMultiplier = (s: GameState, k: Skill) => 0.4 + effectiveSkill(s, k) * 0.17
export const itemMonthly = (s: GameState) => ITEMS.filter((i) => s.items.includes(i.id)).reduce((n, i) => n + (i.monthly ?? 0), 0)
export const enterpriseAllowed = (s: GameState) => effectiveSkill(s, 'sales') >= 4 || !!s.heads.sales
export const vcAllowed = (s: GameState) => effectiveSkill(s, 'fundraising') >= 3
export const headsAllowed = (s: GameState) => effectiveSkill(s, 'leadership') >= 3
export function gainXP(s: GameState, k: Skill, amount: number, reason: string) {
  if (s.skills[k] >= 10) return
  s.skillXP[k] += amount * (k === 'fundraising' && s.items.includes('coach') ? 1.5 : 1)
  while (s.skills[k] < 10 && s.skillXP[k] >= xpNeeded(s.skills[k])) {
    s.skillXP[k] -= xpNeeded(s.skills[k])
    s.skills[k]++
    s.skillUps.push({ id: ++s.nextId, month: s.month, text: `+1 ${skillName(k)}: ${reason}` })
  }
  if (s.skills[k] === 10) s.skillXP[k] = 0
  s.skillUps = s.skillUps.slice(-20)
}
export function buyItem(s: GameState, id: string): boolean {
  const i = ITEMS.find((x) => x.id === id)
  if (!i || s.ending || s.items.includes(id) || s.cash < i.cost || s.founderEquity <= (i.equity ?? 0)) return false
  s.cash -= i.cost
  s.founderEquity -= i.equity ?? 0
  s.items.push(id)
  if (i.skill && i.xp) gainXP(s, i.skill, i.xp, `${id === 'conference' ? 'you attended' : 'you read'} ${i.name}`)
  if (id === 'conference') s.modifiers.push({ id: 'conference', label: 'Foundry Exchange leads', until: s.month + 3 })
  return true
}
export function cancelItem(s: GameState, id: string) {
  if (ITEMS.find((i) => i.id === id)?.monthly) s.items = s.items.filter((x) => x !== id)
}
export const growthHint: Record<Skill, string> = {
  engineering: 'Grows when you Build or Freelance.',
  product: 'Grows when you Talk to customers.',
  sales: 'Grows when you Sell and close your first deals.',
  fundraising: 'Grows when you Fundraise or close your first round.',
  leadership: 'Grows when you Recruit, manage or hold a one-on-one.',
  stamina: 'Grows each month as you find your working rhythm.',
}

// Each entry describes the effective level, including equipment bonuses.
const skillDescriptions: Record<Skill, readonly string[]> = {
  engineering: [
    'Hobbyist: you build slowly and cut corners.',
    'Learner: you can piece together a prototype.',
    'Capable: you turn ideas into working features.',
    'Steady: you ship at a dependable pace.',
    'Solid: you ship about as fast as a good hire.',
    'Skilled: you move quickly through a build.',
    'Expert: you deliver features at a rapid pace.',
    'Veteran: you make short work of a build.',
    'Exceptional: you ship nearly twice the usual work.',
    'Master: you ship at more than twice the usual pace.',
  ],
  product: [
    'Curious: you pick up customer clues slowly.',
    'Listener: you learn a little more from each interview.',
    'Observer: you turn conversations into useful insights.',
    'Thoughtful: you get an extra roadmap choice.',
    'Solid: you learn quickly from customer interviews.',
    'Insightful: you get more insight from each conversation.',
    'Expert: you quickly uncover what customers need.',
    'Perceptive: you make every interview count for more.',
    'Exceptional: interviews yield nearly twice the insight.',
    'Master: interviews yield more than twice the insight.',
  ],
  sales: [
    'Shy: winning customers takes time.',
    'Beginner: you bring a little more power to selling.',
    'Persuasive: you can win customers more readily.',
    'Confident: you can sell to enterprise customers.',
    'Solid: your selling brings in larger deals.',
    'Skilled: you negotiate more valuable deals.',
    'Expert: you command a stronger deal price.',
    'Rainmaker: you bring serious power to selling.',
    'Exceptional: your selling power is nearly doubled.',
    'Master: your selling power is more than doubled.',
  ],
  fundraising: [
    'Unknown: your pitch has little pull with investors.',
    'Promising: your pitch carries more weight.',
    'Credible: you can pitch venture capitalists.',
    'Confident: your story has more pull with investors.',
    'Solid: you make a persuasive case for funding.',
    'Compelling: your pitch carries serious weight.',
    'Expert: you bring strong pitching power to a round.',
    'Seasoned: your pitch has substantial investor pull.',
    'Exceptional: your pitching power is nearly doubled.',
    'Master: your pitching power is more than doubled.',
  ],
  leadership: [
    'First-time manager: you can comfortably lead three people.',
    'Learning: you can comfortably lead four people.',
    'Trusted: you can appoint department heads.',
    'Steady: you can comfortably lead six people.',
    'Solid: you can comfortably lead seven people.',
    'Experienced: you can comfortably lead eight people.',
    'Expert: you can comfortably lead nine people.',
    'Seasoned: you can comfortably lead ten people.',
    'Exceptional: you can comfortably lead eleven people.',
    'Master: you can comfortably lead twelve people.',
  ],
  stamina: [
    'Finding your feet: you have a small monthly work budget.',
    'Settling in: you have more time to work each month.',
    'Steady: you can put in longer working months.',
    'Resilient: you are less prone to burnout.',
    'Solid: you have a healthy monthly work budget.',
    'Energized: you have more hours for founder work.',
    'Tough: you can sustain a larger monthly workload.',
    'Durable: you have strong resistance to burnout.',
    'Exceptional: you have a generous monthly work budget.',
    'Tireless: you have your largest monthly work budget.',
  ],
}
export const skillDescription = (k: Skill, level: number) =>
  skillDescriptions[k][Math.max(1, Math.min(10, Math.floor(level))) - 1]

export const skillUnlock: Partial<Record<Skill, { level: number; label: string }>> = {
  sales: { level: 4, label: 'enterprise deals' },
  fundraising: { level: 3, label: 'pitch VCs' },
  leadership: { level: 3, label: 'appoint heads' },
}

export function skillEffect(k: Skill, level: number): string {
  const mult = (0.4 + level * 0.17).toFixed(2)
  switch (k) {
    case 'engineering': return `Build speed ×${mult} · ${level * 3}% fewer coding shortcuts.`
    case 'product': return `Interview learning ×${mult} · ${level >= 4 ? '4' : '3'} roadmap choices.`
    case 'sales': return `Selling power ×${mult} · Deal size +${(level - 1) * 2}% · A Head of Sales also unlocks enterprise.`
    case 'fundraising': return `Pitching power ×${mult} · Angel pitches available at every level.`
    case 'leadership': return `Comfortable team size: ${2 + level} direct reports.`
    case 'stamina': return `${65 + level * 5} work hours/month · Burnout event risk −${level * 6}%.`
  }
}
export function monthlyLearning(s: GameState) {
  const focus = { build: 'engineering', customers: 'product', sell: 'sales', fundraise: 'fundraising', recruit: 'leadership', freelance: 'engineering' } as const
  gainXP(s, focus[s.founderFocus], s.founderFocus === 'freelance' ? 9 : 24, `you practiced ${s.founderFocus === 'customers' ? 'customer conversations' : s.founderFocus}`)
  if (s.team.length) gainXP(s, 'leadership', 6, 'you managed your team')
  gainXP(s, 'stamina', 5, 'you built a working rhythm')
  const milestones: [string, boolean, Skill, string][] = [
    ['customer', Object.values(s.segments).some((x) => x.customers > 0) || s.contractMrr > 0, 'sales', 'you closed your first deal'],
    ['hire', s.team.length > 0, 'leadership', 'you made your first hire'],
    ['round', !!s.seedRound, 'fundraising', 'you closed your first round'],
    ['enterprise', s.segments.ent.customers > 0, 'sales', 'you closed your first enterprise deal'],
  ]
  for (const [id, done, k, reason] of milestones) if (done && !s.flags[`xp_${id}`]) {
    s.flags[`xp_${id}`] = 1
    gainXP(s, k, 65, reason)
  }
}

/** One focused conversation per month; prevents repeat-click XP farming. */
export function oneOnOne(s: GameState, employeeId: string): boolean {
  const employee = s.team.find(e => e.id === employeeId)
  if (s.ending || !employee || s.flags.oneOnOneMonth === s.month) return false
  s.flags.oneOnOneMonth = s.month
  employee.morale = Math.min(100, employee.morale + 5)
  gainXP(s, 'leadership', 12, `you listened to ${employee.name}`)
  return true
}
