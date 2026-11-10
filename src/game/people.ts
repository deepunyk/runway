// Employees with stories: growth and levels, raise asks and promises, rivalries and friendships,
// people leaving to found a competitor, anniversaries, and a per-person story log.
// Everything is plain data on Employee (all new fields optional, defaulted where read).
import { SALARY } from './data.ts'
import { addMessage, addMod, hasMod, logDecision, supportCapacity, supportLoad } from './core.ts'
import { money, monthLabel } from './format.ts'
import { chance, clamp, pick } from './rng.ts'
import { CITIES, HEAD_LABEL, ROOMS, forgetEmployee, headOf, headRoleOf, occupants, officeById } from './offices.ts'
import type { EventDef } from './events.ts'
import type { Employee, GameState, Role, Room } from './types.ts'

// ---------- tunables ----------

export const MAX_LEVEL = 4
/** XP needed to leave each level (index = current level). */
const XP_NEXT = [0, 14, 26, 40]
/** Skill gained on reaching each level (index = new level). */
const SKILL_GAIN = [0, 0, 0.15, 0.12, 0.1]
const LEVEL_PAY = [1, 1, 1, 1.15, 1.3]
/** Raise asked for on reaching each level (index = new level). */
const RAISE_STEP = [0, 0, 0.12, 0.1, 0.08]
const PROMISE_MONTHS = 4
const SPINOUT_NAMES = ['Northbeam', 'Sidecar', 'Tangent', 'Outpost', 'Second Draft', 'Kiln', 'Parallel', 'Offcut']

const TITLES: Record<Role, string[]> = {
  eng: ['', 'junior engineer', 'senior engineer', 'staff engineer', 'principal engineer'],
  sales: ['', 'junior account exec', 'senior account exec', 'strategic account exec', 'principal account exec'],
  support: ['', 'junior support specialist', 'senior support specialist', 'staff support specialist', 'principal support specialist'],
}

// ---------- read helpers (safe on old saves) ----------

export function levelOf(e: Employee): number {
  return e.level ?? (e.seniority === 'senior' ? 2 : 1)
}

export function levelTitle(e: Employee): string {
  return TITLES[e.role][levelOf(e)]
}

export function levelInfo(e: Employee): { level: number; title: string; xp: number; next: number | null; progress: number } {
  const level = levelOf(e)
  const next = level >= MAX_LEVEL ? null : XP_NEXT[level]
  const xp = e.xp ?? 0
  return { level, title: levelTitle(e), xp, next, progress: next ? clamp(xp / next, 0, 1) : 1 }
}

export function isFirstHire(s: GameState, e: Employee): boolean {
  return s.flags.firstHire !== undefined && s.flags.firstHire === Number(e.id.slice(1))
}

/** What the market would pay this person today, given level, skill and city. */
export function expectedSalary(s: GameState, e: Employee): number {
  const lvl = levelOf(e)
  const { junior, senior } = SALARY[e.role]
  const t = lvl === 1 ? 0 : clamp((e.skill - 0.8) / 0.45, 0.25, 1)
  const city = CITIES[officeById(s, e.officeId)?.city ?? s.homeCity].salary
  return Math.round(((junior + (senior - junior) * t) * LEVEL_PAY[lvl] * city * (0.75 + e.skill * 0.25)) / 100) * 100
}

/** True while their last level-up has not been matched by a raise yet. */
function owedPromotion(e: Employee): boolean {
  return e.promotedAt !== undefined && e.wantsRaiseSince !== undefined && e.wantsRaiseSince <= e.promotedAt
}

/** The salary they would ask for right now: a step up for a new level, a smaller one for a strong year. */
export function raiseTarget(e: Employee): number {
  const step = owedPromotion(e) ? RAISE_STEP[levelOf(e)] : 0.06
  return Math.round((e.salary * (1 + step)) / 100) * 100
}

/** Display lines for the employee card: notable moments, oldest first. */
export function employeeStory(e: Employee): string[] {
  if (e.story?.length) return [...e.story]
  return [e.monthsIn > 0 ? `Joined ${tenure(e.monthsIn)} ago.` : 'Just joined.']
}

/** Short labels for what is going on with this person right now. */
export function personStatus(s: GameState, e: Employee): { label: string; tone: 'good' | 'warn' | 'bad' }[] {
  const out: { label: string; tone: 'good' | 'warn' | 'bad' }[] = []
  const other = (id?: string) => (id ? s.team.find((x) => x.id === id) : undefined)
  if (isFirstHire(s, e)) out.push({ label: 'First hire', tone: 'good' })
  if (e.promotedAt !== undefined && s.month - e.promotedAt <= 2) out.push({ label: 'Just levelled up', tone: 'good' })
  if (e.raisePromisedBy !== undefined) out.push({ label: `Promised a raise by ${monthLabel(e.raisePromisedBy)}`, tone: 'warn' })
  else if (e.wantsRaiseSince !== undefined) out.push({ label: 'Wants a raise', tone: 'warn' })
  if (e.brokenPromises) out.push({ label: 'Remembers a broken promise', tone: 'bad' })
  if (e.interviewing) out.push({ label: 'Taking recruiter calls', tone: 'bad' })
  const rival = other(e.rival)
  if (rival) out.push({ label: `Rivalry with ${rival.name}`, tone: 'bad' })
  const friend = other(e.friend)
  if (friend) out.push({ label: `Friends with ${friend.name}`, tone: 'good' })
  return out
}

// ---------- small utilities ----------

const first = (e: Employee) => e.name.split(' ')[0]
const tenure = (months: number) =>
  months % 12 === 0 && months > 0 ? `${months / 12} year${months === 12 ? '' : 's'}` : `${months} month${months === 1 ? '' : 's'}`
const about = (months: number) => (months < 12 ? tenure(months) : months % 12 === 0 ? tenure(months) : `more than ${tenure(months - (months % 12))}`)
const bump = (e: Employee, d: number) => {
  e.morale = clamp(e.morale + d, e.trait === 'loyal' && d < 0 ? Math.min(e.morale, 45) : 0, 100)
}
const byId = (s: GameState, id: string | number | undefined) => s.team.find((e) => e.id === id)

function note(s: GameState, e: Employee, text: string, month = s.month) {
  const story = (e.story ??= [])
  story.push(`${monthLabel(Math.max(0, month))}: ${text}`)
  if (story.length > 24) story.splice(2, story.length - 24)
}

function depart(s: GameState, e: Employee, gone: Map<string, string>) {
  s.team = s.team.filter((x) => x.id !== e.id)
  forgetEmployee(s, e.id)
  s.flags.departures = (s.flags.departures ?? 0) + 1
  gone.set(e.id, e.name)
}

/** Drops friendships and rivalries that no longer hold (someone left, or rivals no longer share a room). */
function settleLinks(s: GameState, highlights: string[], gone: Map<string, string>) {
  for (const e of s.team) {
    if (e.friend && !byId(s, e.friend)) {
      const name = gone.get(e.friend)
      bump(e, -10)
      note(s, e, name ? `Lost a close friend at work when ${name} left` : 'A close friend left the company')
      highlights.push(`${e.name} is taking ${name ? `${name.split(' ')[0]}’s` : 'a friend’s'} departure hard.`)
      delete e.friend
    }
    if (e.rival) {
      const other = byId(s, e.rival)
      if (!other) {
        note(s, e, `The rivalry ended when ${gone.get(e.rival) ?? 'their rival'} left`)
        bump(e, 3)
      } else if (other.roomId === e.roomId) continue
      delete e.rival
      delete e.rivalSince
    }
  }
}

/** First names for two people, falling back to full names when they share one. */
function pairNames(a: Employee, b: Employee): [string, string] {
  return first(a) === first(b) ? [a.name, b.name] : [first(a), first(b)]
}

function endRivalry(a: Employee, b: Employee) {
  for (const e of [a, b]) {
    delete e.rival
    delete e.rivalSince
  }
}

function grantRaise(s: GameState, e: Employee, amount: number, text: string) {
  e.salary = Math.max(e.salary, Math.round(amount))
  delete e.wantsRaiseSince
  delete e.raisePromisedBy
  delete e.refusedAt
  delete e.interviewing
  note(s, e, `${text} (${money(e.salary)}/mo)`)
}

/** A free desk for this person somewhere other than their current room: same office first. */
function otherSeat(s: GameState, e: Employee): { room: Room; officeId: string } | null {
  const offices = [...s.offices].sort((a, b) => Number(b.id === e.officeId) - Number(a.id === e.officeId))
  for (const o of offices) {
    const room = o.rooms.find((r) => r.id !== e.roomId && ROOMS[r.type].role === e.role && occupants(s, r.id).length < ROOMS[r.type].seats)
    if (room) return { room, officeId: o.id }
  }
  return null
}

// ---------- decisions ----------

const PEOPLE_EVENT_IDS = ['raise_ask', 'raise_due', 'rivalry']

function peopleDecisionPending(s: GameState): boolean {
  return s.inbox.some((m) => m.choices && !m.resolved && !!m.eventId && PEOPLE_EVENT_IDS.includes(m.eventId))
}

function nextRaiseAsker(s: GameState): Employee | undefined {
  return s.team
    .filter((e) => e.wantsRaiseSince !== undefined && e.raisePromisedBy === undefined && (e.refusedAt === undefined || s.month - e.refusedAt >= 9))
    .sort((a, b) =>
      Number(isFirstHire(s, b)) - Number(isFirstHire(s, a)) || Number(!!headRoleOf(s, b.id)) - Number(!!headRoleOf(s, a.id)) ||
      levelOf(b) - levelOf(a) || (a.wantsRaiseSince ?? 0) - (b.wantsRaiseSince ?? 0))[0]
}

function askRaise(s: GameState, e: Employee) {
  const amount = raiseTarget(e)
  const deadline = s.month + PROMISE_MONTHS
  const promoted = owedPromotion(e)
  const again = e.refusedAt !== undefined
  const burned = (e.brokenPromises ?? 0) > 0
  const why = promoted
    ? `I've been doing ${levelTitle(e)} work for a while now, and I'd like my title and pay to say so.`
    : again
      ? `We talked about my pay ${about(s.month - e.refusedAt!)} ago and the answer was no. I'd like to ask again.`
      : `It's been a strong year, and after ${about(e.monthsIn)} here I think I've earned a raise.`
  addMessage(s, {
    from: e.name, role: headRoleOf(s, e.id) ? HEAD_LABEL[headRoleOf(s, e.id)!] : levelTitle(e), tone: 'info',
    subject: promoted ? `Can we talk about a promotion?` : `Can we talk about my pay?`,
    body: `${why} I'm at ${money(e.salary)} a month; ${money(amount)} would be fair for what I do now.${isFirstHire(s, e) ? ` I was the first person you hired. I'd like to be here for the rest of it.` : ''}${burned ? `\n\nAnd please don't say "later". I remember how that went last time.` : ''}`,
    eventId: 'raise_ask', params: { id: e.id, amount, deadline },
    choices: [
      { id: 'raise', label: `Raise to ${money(amount)}/mo`, hint: `+${money(amount - e.salary)}/mo on payroll. Morale up (now ${Math.round(e.morale)})` },
      ...(burned ? [] : [{ id: 'promise', label: `Promise it by ${monthLabel(deadline)}`, hint: `Free for now. ${first(e)} will remember the date` }]),
      { id: 'refuse', label: 'Not now', hint: 'Morale drops. They may start interviewing elsewhere' },
    ],
  })
}

function askPromiseDue(s: GameState, e: Employee) {
  const amount = raiseTarget(e)
  addMessage(s, {
    from: e.name, role: levelTitle(e), tone: 'warning',
    subject: `You said ${monthLabel(e.raisePromisedBy ?? s.month)}`,
    body: `A few months ago you promised me a raise by ${monthLabel(e.raisePromisedBy ?? s.month)}. It's ${monthLabel(s.month)}. I'm still at ${money(e.salary)} a month; we talked about roughly ${money(amount)}.`,
    eventId: 'raise_due', params: { id: e.id, amount },
    choices: [
      { id: 'honour', label: `Keep your word: ${money(amount)}/mo`, hint: `+${money(amount - e.salary)}/mo on payroll. Trust earned` },
      { id: 'break', label: 'Ask for more time', hint: 'A broken promise. They will not forget it, and others will hear' },
    ],
  })
}

function askRivalry(s: GameState, a: Employee, b: Employee, again: boolean) {
  // The newer of the two (and never a head, if avoidable) is the one who would move.
  const [stay, mover] = [a, b].sort((x, y) => Number(!!headRoleOf(s, y.id)) - Number(!!headRoleOf(s, x.id)) || y.monthsIn - x.monthsIn)
  const seat = otherSeat(s, mover)
  const people = headOf(s, 'people')
  const [an, bn] = pairNames(a, b)
  const away = seat && seat.officeId !== mover.officeId ? CITIES[officeById(s, seat.officeId)!.city].name : null
  addMessage(s, {
    from: people && people.id !== a.id && people.id !== b.id ? people.name : 'Around the office', role: people ? HEAD_LABEL.people : 'Team', tone: 'warning',
    subject: again ? `${an} and ${bn} are still at it` : `${an} and ${bn} are not getting along`,
    body: again
      ? `It's been ${tenure(s.month - (a.rivalSince ?? s.month))} and ${a.name} and ${b.name} still can't share a room without a fight. Everyone near them is tired of it, and both are getting less done.`
      : `${a.name} and ${b.name} sit a few feet apart and have stopped speaking. It started with a disagreement over who owns what; now every review turns into a point-scoring match. Both are getting less done.`,
    eventId: 'rivalry', params: { a: a.id, b: b.id, mover: mover.id, room: seat?.room.id ?? '' },
    choices: [
      { id: 'mediate', label: 'Sit them both down', hint: people ? 'Your Head of People helps: usually works' : 'Works about half the time. If it fails, it gets worse' },
      ...(seat ? [{ id: 'move', label: away ? `Move ${mover.id === a.id ? an : bn} to ${away}` : `Move ${mover.id === a.id ? an : bn} to another room`, hint: `Ends it. ${mover.id === a.id ? an : bn} won’t love the move${away ? ' to another city' : ''}; ${stay.id === a.id ? an : bn} keeps the desk` }] : []),
      { id: 'ignore', label: 'Let them sort it out', hint: 'Output and morale stay low until it burns out on its own' },
    ],
  })
}

/** Inbox decisions about people; added to the SYSTEM list in events.ts and fired from peopleTick. */
export const PEOPLE_EVENTS: EventDef[] = [
  {
    id: 'raise_ask',
    weight: () => 0,
    fire(s) {
      const e = nextRaiseAsker(s)
      if (e) askRaise(s, e)
    },
    resolve(s, c, p) {
      const e = byId(s, p.id)
      if (!e) return 'They had already left.'
      if (c === 'raise') {
        grantRaise(s, e, Number(p.amount), owedPromotion(e) ? `Promoted to ${levelTitle(e)} with a raise` : 'Got a raise')
        bump(e, 12)
        return `${e.name} is now on ${money(e.salary)} a month, and it shows.`
      }
      if (c === 'promise') {
        e.raisePromisedBy = Number(p.deadline)
        bump(e, 3)
        note(s, e, `Was promised a raise by ${monthLabel(e.raisePromisedBy)}`)
        return `"${monthLabel(e.raisePromisedBy)}. I'll hold you to that." ${first(e)} wrote the date down.`
      }
      e.refusedAt = s.month
      bump(e, e.trait === 'ambitious' ? -18 : e.trait === 'loyal' ? -6 : -12)
      note(s, e, 'Asked for a raise and was refused')
      if (e.trait !== 'loyal' && chance(s, 0.5)) {
        e.interviewing = true
        return `${e.name} nodded and went back to work. Their professional network says "open to work" by the evening.`
      }
      return `${e.name} took it quietly. They will ask again.`
    },
  },
  {
    id: 'raise_due',
    weight: () => 0,
    fire(s) {
      const e = s.team.find((x) => x.raisePromisedBy !== undefined && s.month >= x.raisePromisedBy)
      if (e) askPromiseDue(s, e)
    },
    resolve(s, c, p) {
      const e = byId(s, p.id)
      if (!e) return 'They had already left.'
      if (c === 'honour') {
        grantRaise(s, e, Number(p.amount), owedPromotion(e) ? `Promoted to ${levelTitle(e)}, as promised` : 'The promised raise came through')
        bump(e, 10)
        return `You kept your word. ${e.name} tells the story to new hires.`
      }
      delete e.raisePromisedBy
      e.brokenPromises = (e.brokenPromises ?? 0) + 1
      e.refusedAt = s.month
      bump(e, -22)
      note(s, e, 'The promised raise never came')
      if (e.trait !== 'loyal') e.interviewing = true
      for (const x of s.team) if (x.id !== e.id && x.roomId === e.roomId) bump(x, -3)
      return `"Right." ${e.name} won't take your word for it again, and the people sitting near them heard all about it.`
    },
  },
  {
    id: 'rivalry',
    weight: () => 0,
    fire() {
      // Fired from peopleTick with the two people involved.
    },
    resolve(s, c, p) {
      const a = byId(s, p.a)
      const b = byId(s, p.b)
      if (!a || !b || a.rival !== b.id) return 'It had already resolved itself.'
      if (c === 'mediate') {
        if (chance(s, headOf(s, 'people') ? 0.8 : 0.5)) {
          endRivalry(a, b)
          for (const e of [a, b]) bump(e, 4)
          note(s, a, `Made peace with ${b.name}`)
          note(s, b, `Made peace with ${a.name}`)
          return `An awkward hour in a small room, and then a handshake. ${pairNames(a, b).join(' and ')} are working together again.`
        }
        for (const e of [a, b]) bump(e, -4)
        return `Each left the room sure the other one was the problem. The rivalry goes on.`
      }
      if (c === 'move') {
        const mover = byId(s, p.mover) ?? b
        const office = s.offices.find((o) => o.rooms.some((r) => r.id === p.room))
        const room = office?.rooms.find((r) => r.id === p.room)
        if (!office || !room || occupants(s, room.id).length >= ROOMS[room.type].seats) return 'That desk has been taken since. They stay where they are, glaring.'
        const away = office.id !== mover.officeId
        if (away) {
          const old = officeById(s, mover.officeId)
          if (old?.siteLead === mover.id) old.siteLead = null
          mover.officeId = office.id
        }
        mover.roomId = room.id
        endRivalry(a, b)
        bump(mover, away ? -10 : -5)
        const other = mover.id === a.id ? b : a
        bump(other, 3)
        note(s, mover, away ? `Moved to ${CITIES[office.city].name} after a falling-out with ${other.name}` : `Changed rooms after a falling-out with ${other.name}`)
        note(s, other, `${mover.name} was moved after their falling-out`)
        return `${mover.name} packed up and moved${away ? ` to ${CITIES[office.city].name}` : ' down the hall'}. Quieter, if a little colder.`
      }
      return 'You stayed out of it. So far, so has everyone else.'
    },
  },
]

// ---------- the monthly hook ----------

/** Runs once a month from advanceMonth, after the month has closed. Fires at most one people decision. */
export function peopleTick(s: GameState, highlights: string[]) {
  const gone = new Map<string, string>()
  settleLinks(s, highlights, gone)

  const prev = s.history[s.history.length - 2]
  const cur = s.history[s.history.length - 1]
  const busy: Record<Role, boolean> = {
    eng: s.engFocus === 'ship' || hasMod(s, 'diverted') || hasMod(s, 'rewrite'),
    sales: !!prev && !!cur && cur.customers > prev.customers,
    support: supportLoad(s) > supportCapacity(s) * 0.8,
  }
  const mentors = new Set(s.team.filter((m) => m.trait === 'mentor').map((m) => m.role))

  const levelUps: string[] = []
  const anniversaries: Employee[] = []
  for (const e of s.team) {
    const firstHire = isFirstHire(s, e)
    const head = headRoleOf(s, e.id)

    // First time we see this person: start their story.
    if (!e.story) {
      e.story = []
      if (e.monthsIn <= 1) {
        note(s, e, firstHire ? `Joined ${s.companyName} on day one as its first employee` : e.alumniOf ? `Followed you from ${e.alumniOf} to join as a ${levelTitle(e)}` : `Joined as a ${levelTitle(e)}`, s.month - e.monthsIn)
      } else {
        note(s, e, `Joined ${s.companyName}`, s.month - e.monthsIn)
        if (head) e.lastHead = head
      }
    }

    // Became or stopped being a head of department.
    if (head !== (e.lastHead ?? null)) {
      if (head) {
        note(s, e, `Became ${HEAD_LABEL[head]}`)
        if (firstHire) highlights.push(`Your first hire, ${e.name}, is now ${HEAD_LABEL[head]}.`)
        else if (e.monthsIn >= 12) highlights.push(`After ${tenure(e.monthsIn)} at ${s.companyName}, ${e.name} is now ${HEAD_LABEL[head]}.`)
        e.lastHead = head
      } else {
        note(s, e, `Stepped down as ${HEAD_LABEL[e.lastHead!]}`)
        delete e.lastHead
      }
    }

    // Growth: more when busy, when a head of their department or a mentor is around.
    const lvl = levelOf(e)
    if (lvl < MAX_LEVEL && !hasMod(s, `rest_${e.id}`)) {
      let g = 1
      if (busy[e.role]) g += 0.5
      const boss = headOf(s, e.role)
      if (boss && boss.id !== e.id) g += 0.4
      if (lvl === 1 && mentors.has(e.role) && e.trait !== 'mentor') g += 0.4
      if (head) g += 0.3
      if (e.trait === 'ambitious') g += 0.2
      if (e.morale < 35) g *= 0.5
      e.xp = (e.xp ?? 0) + g
      if (e.xp >= XP_NEXT[lvl]) {
        e.xp -= XP_NEXT[lvl]
        e.level = lvl + 1
        e.seniority = 'senior'
        e.skill = Math.round(Math.min(Math.max(e.skill, 2.4), e.skill + SKILL_GAIN[lvl + 1]) * 100) / 100
        e.promotedAt = s.month
        e.wantsRaiseSince ??= s.month
        bump(e, 5)
        note(s, e, `Grew into a ${levelTitle(e)}`)
        if (firstHire) highlights.push(`Your first hire, ${e.name}, has grown into a ${levelTitle(e)}.`)
        else levelUps.push(`${e.name} (${levelTitle(e)})`)
      }
    }

    // Anniversaries, and asking for a raise after a strong year.
    if (e.monthsIn > 0 && e.monthsIn % 12 === 0) {
      const years = e.monthsIn / 12
      note(s, e, `${years} year${years > 1 ? 's' : ''} at ${s.companyName}`)
      anniversaries.push(e)
      const underpaid = e.salary < expectedSalary(s, e) * 0.8
      const pushy = e.trait === 'ambitious' || e.trait === 'tenx' || e.trait === 'hustler'
      if (e.wantsRaiseSince === undefined && e.raisePromisedBy === undefined && e.morale >= 60 && chance(s, underpaid ? 0.5 : pushy ? 0.3 : 0)) e.wantsRaiseSince = s.month
    }

    // Friends lift each other; rivals wear each other down; being ignored on pay stings.
    if (e.friend) bump(e, 1)
    if (e.rival) bump(e, -1.5)
    if (e.wantsRaiseSince !== undefined && e.raisePromisedBy === undefined && e.refusedAt === undefined && s.month - e.wantsRaiseSince > 6) bump(e, -1)
  }

  if (levelUps.length) highlights.push(`Levelled up: ${levelUps.slice(0, 3).join(', ')}${levelUps.length > 3 ? ` and ${levelUps.length - 3} more` : ''}.`)
  anniversaries.sort((a, b) => Number(isFirstHire(s, b)) - Number(isFirstHire(s, a)) || b.monthsIn - a.monthsIn || levelOf(b) - levelOf(a))
  for (const e of anniversaries.slice(0, 2)) {
    const years = e.monthsIn / 12
    highlights.push(`${first(e)}’s ${years} year${years > 1 ? 's' : ''} at ${s.companyName}${isFirstHire(s, e) ? ': your first hire is still here.' : '.'}`)
  }

  // Rivalries sometimes burn out on their own.
  for (const e of s.team) {
    const other = byId(s, e.rival)
    if (other && e.id < other.id && chance(s, 0.1)) {
      endRivalry(e, other)
      note(s, e, `Buried the hatchet with ${other.name}`)
      note(s, other, `Buried the hatchet with ${e.name}`)
      highlights.push(`${pairNames(e, other).join(' and ')} seem to have buried the hatchet.`)
    }
  }

  // People who were refused keep taking recruiter calls until they are happy again or gone.
  for (const e of [...s.team]) {
    if (!e.interviewing) continue
    if (e.morale >= 72) delete e.interviewing
    else if (chance(s, 0.18)) {
      depart(s, e, gone)
      addMessage(s, {
        from: e.name, role: 'Resignation', tone: 'bad', subject: `${e.name} has resigned`,
        body: e.brokenPromises
          ? `You promised a raise and it never came. ${first(e)} found an employer who put the number in writing.`
          : `After the conversation about pay went nowhere, ${first(e)} started taking recruiter calls. One of them paid off.`,
      })
      logDecision(s, `${e.name} quit over pay`)
      highlights.push(`${e.name} resigned after ${tenure(e.monthsIn)}${isFirstHire(s, e) ? '. That was your first hire.' : '.'}`)
    }
  }

  // Rarely, an unhappy senior person leaves to start a competitor.
  if (s.month - (s.flags.spinout ?? -99) >= 24) {
    const founder = s.team.find((e) =>
      e.trait !== 'loyal' && e.monthsIn >= 12 && (levelOf(e) >= 3 || (levelOf(e) === 2 && e.trait === 'ambitious' && e.monthsIn >= 18)) &&
      (e.morale < 40 || !!e.brokenPromises || (e.refusedAt !== undefined && s.month - e.refusedAt <= 6)) && chance(s, 0.06))
    if (founder) {
      const startup = pick(s, SPINOUT_NAMES)
      const why = founder.brokenPromises ? 'You told me to wait, and I waited. I am done waiting.' : founder.refusedAt !== undefined ? 'When I asked where I was going here, the answer was "not now". So I am going somewhere else.' : 'I have not been happy here for a while, and I would rather build my own thing than complain about yours.'
      depart(s, founder, gone)
      s.flags.spinout = s.month
      s.competitor.strength = clamp(s.competitor.strength + 6, 0, 90)
      addMod(s, 'spinout', `${founder.name}’s startup ${startup} is chasing your customers`, 8)
      addMessage(s, {
        from: founder.name, role: 'Resignation', tone: 'bad', subject: `I'm leaving to start ${startup}`,
        body: `${why}\n\nI'm starting a company called ${startup}. Same market, same customers: I know exactly where ${s.companyName} is weak, because I built most of it. No hard feelings. May the better product win.`,
      })
      logDecision(s, `${founder.name} left to found ${startup}`)
      highlights.push(`${isFirstHire(s, founder) ? `Your first hire, ${founder.name},` : founder.name} left after ${tenure(founder.monthsIn)} to found ${startup}, a new competitor.`)
    }
  }

  settleLinks(s, highlights, gone)

  // New friendships form between people who have shared a room for a while.
  if (s.team.length >= 2 && chance(s, 0.1)) {
    const free = s.team.filter((e) => !e.friend && e.monthsIn >= 3)
    if (free.length >= 2) {
      const a = pick(s, free)
      const near = free.filter((e) => e.id !== a.id && e.roomId === a.roomId && e.rival !== a.id)
      if (near.length) {
        const b = pick(s, near)
        a.friend = b.id
        b.friend = a.id
        note(s, a, `Became good friends with ${b.name}`)
        note(s, b, `Became good friends with ${a.name}`)
        highlights.push(`${a.name} and ${b.name} have become good friends.`)
      }
    }
  }

  // With a Head of People and a bigger team, routine raises no longer reach your desk.
  const people = headOf(s, 'people')
  if (people && s.team.length >= 12) {
    let n = 0
    let cost = 0
    for (const e of s.team) {
      if (e.wantsRaiseSince === undefined || e.raisePromisedBy !== undefined || e.refusedAt !== undefined) continue
      if (levelOf(e) > 2 || headRoleOf(s, e.id) || isFirstHire(s, e)) continue
      const was = e.salary
      grantRaise(s, e, raiseTarget(e), 'Got a raise')
      bump(e, 6)
      n += 1
      cost += e.salary - was
    }
    if (n > 0) highlights.push(`${people.name} signed off ${n} routine raise${n > 1 ? 's' : ''} (+${money(cost)}/mo).`)
  }

  // ----- at most one decision about people each month -----
  if (s.ending || peopleDecisionPending(s)) return
  const due = s.team.find((e) => e.raisePromisedBy !== undefined && s.month >= e.raisePromisedBy)
  if (due) {
    s.flags.peopleAsk = s.month
    askPromiseDue(s, due)
    return
  }
  if (s.month - (s.flags.peopleAsk ?? -9) < 2) return

  // A rivalry nobody dealt with comes back every six months.
  const sore = s.team.find((e) => e.rival && e.rivalSince !== undefined && s.month > e.rivalSince && (s.month - e.rivalSince) % 6 === 0)
  const soreOther = sore && byId(s, sore.rival)
  if (sore && soreOther) {
    s.flags.peopleAsk = s.month
    askRivalry(s, sore, soreOther, true)
    return
  }

  // A new rivalry between two people in the same room.
  if (s.team.filter((e) => e.rival).length < 4 && chance(s, 0.06)) {
    const calm = s.team.filter((e) => !e.rival && e.roomId && e.monthsIn >= 2)
    const pairs = calm.filter((e) => calm.some((x) => x.id !== e.id && x.roomId === e.roomId && x.friend !== e.id))
    if (pairs.length) {
      const a = pick(s, pairs)
      const b = pick(s, calm.filter((x) => x.id !== a.id && x.roomId === a.roomId && x.friend !== a.id))
      a.rival = b.id
      b.rival = a.id
      a.rivalSince = b.rivalSince = s.month
      note(s, a, `Fell out with ${b.name}`)
      note(s, b, `Fell out with ${a.name}`)
      s.flags.peopleAsk = s.month
      askRivalry(s, a, b, false)
      return
    }
  }

  const asker = nextRaiseAsker(s)
  if (asker) {
    s.flags.peopleAsk = s.month
    askRaise(s, asker)
  }
}
