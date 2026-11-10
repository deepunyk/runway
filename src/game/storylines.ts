import { ecosystemRivalMove } from './ecosystem.ts'
// Storyline arcs: each company draws two multi-step stories that unfold over months.
// Later steps depend on what the player chose earlier. Progress lives on GameState.storylines
// as plain data; each step that needs a decision is a normal inbox event (see STORYLINE_EVENTS).
import { ACQUIRERS, ROLE_LABEL } from './data.ts'
import { SEGMENT_IDS, addMessage, addMod, makeEmployee, mrr, totalCustomers } from './core.ts'
import { money } from './format.ts'
import { productName } from './scenarios.ts'
import { chance, clamp, intBetween, pick, rand } from './rng.ts'
import { HEAD_LABEL, appointHead, findSpot, forgetEmployee, freeSeat, headOf, headRoleOf, hq, seatOrBuild } from './offices.ts'
import type { EventDef } from './events.ts'
import type { Employee, GameState, Message, Segment, StorylineState } from './types.ts'

type Params = Record<string, string | number>
type Draft = Omit<Message, 'id' | 'month' | 'read' | 'eventId'>

interface Step {
  /** Returns the message to send, 'wait' to try again next month, or 'end' to close the arc quietly. */
  fire(s: GameState, a: StorylineState): Draft | 'wait' | 'end'
  /** Steps with a decision. Must move the arc on with go() or finish(). */
  resolve?(s: GameState, a: StorylineState, choice: string, p: Params): string
}

interface Arc {
  id: string
  /** Earliest and latest month (after the company starts) for the first step. */
  start: [number, number]
  steps: Step[]
}

/** How many arcs each company draws. */
const ARCS_PER_RUN = 2
/** nextMonth while a decision is sitting in the inbox. */
const WAITING = 9_999
/** A step that keeps saying 'wait' is dropped after this many months. */
const MAX_WAIT = 18

// ---------- helpers ----------

const go = (s: GameState, a: StorylineState, step: number, minDelay: number, maxDelay = minDelay) => {
  a.step = step
  a.nextMonth = s.month + intBetween(s, minDelay, maxDelay)
}
const finish = (a: StorylineState) => {
  a.step = -1
}

const round = (n: number, to = 100) => Math.round(n / to) * to
const pctClamp = (n: number) => clamp(n, 0, 100)

/** A one-off cost sized to the company: a number of months of MRR, never below the floor, never more than a quarter of the bank. */
function cost(s: GameState, mrrMonths: number, floor: number): number {
  const cap = Math.max(floor, Math.max(0, s.cash) * 0.25)
  return round(clamp(mrr(s) * mrrMonths, floor, cap), 1_000)
}

const person = (s: GameState, id: string | number | undefined) => (id === undefined ? undefined : s.team.find((e) => e.id === String(id)))
const firstHire = (s: GameState) => (s.flags.firstHire === undefined ? undefined : person(s, `e${s.flags.firstHire}`))
const engineers = (s: GameState) => s.team.filter((e) => e.role === 'eng')
const firstName = (e: Employee) => e.name.split(' ')[0]
const bump = (e: Employee | undefined | null, d: number) => {
  if (e) e.morale = pctClamp(e.morale + d)
}
const bumpAll = (list: Employee[], d: number) => list.forEach((e) => bump(e, d))

function jobTitle(s: GameState, e: Employee): string {
  const head = headRoleOf(s, e.id)
  if (head) return HEAD_LABEL[head]
  if (firstHire(s)?.id === e.id) return 'Your first employee'
  return ROLE_LABEL[e.role]
}

function depart(s: GameState, e: Employee) {
  s.team = s.team.filter((x) => x.id !== e.id)
  forgetEmployee(s, e.id)
  s.flags.departures = (s.flags.departures ?? 0) + 1
}

/** Adds a modifier without shortening one that is already running. */
function mod(s: GameState, id: string, label: string, months: number) {
  const cur = s.modifiers.find((m) => m.id === id)
  if (cur && cur.until >= s.month + months) return
  addMod(s, id, label, months)
}

const mainSeg = (s: GameState): Segment =>
  [...SEGMENT_IDS].sort((x, y) => s.segments[y].customers * s.prices[y] - s.segments[x].customers * s.prices[x])[0]

function loseCustomers(s: GameState, frac: number): number {
  let lost = 0
  for (const id of SEGMENT_IDS) {
    const n = Math.min(s.segments[id].customers, Math.round(s.segments[id].customers * frac))
    s.segments[id].customers -= n
    lost += n
  }
  const seg = mainSeg(s)
  if (lost === 0 && s.segments[seg].customers > 0) {
    s.segments[seg].customers -= 1
    lost = 1
  }
  return lost
}

function gainCustomers(s: GameState, frac: number, min: number): number {
  const seg = mainSeg(s)
  const n = Math.max(min, Math.round(s.segments[seg].customers * frac))
  s.segments[seg].customers += n
  return n
}

/** Message params that anchor a decision to a person in the office view. */
const at = (e: Employee | null | undefined): Params | undefined => (e ? { id: e.id } : undefined)

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- the arcs ----------

const WHALES = ['Meridian Foods', 'Castellan Insurance', 'Brightline Rail', 'Halvorsen Group', 'Tessera Bank']
const FAR_CITIES = ['Lisbon', 'Montreal', 'Cape Town', 'Tallinn', 'Kyoto']

const ARCS: Arc[] = [
  // 1. Your first engineer wants to be a co-founder.
  {
    id: 'cofounder',
    start: [5, 9],
    steps: [
      {
        fire(s, a) {
          const first = firstHire(s)
          const e = first ?? [...engineers(s)].filter((x) => x.monthsIn >= 4).sort((x, y) => y.monthsIn - x.monthsIn)[0]
          if (!e) return 'wait'
          a.memory.emp = e.id
          a.memory.name = e.name
          const since = first ? 'I was here when the company was you, me and a folding table.' : 'I have been here almost from the start, and I have written more of this product than anyone.'
          return {
            from: e.name, role: jobTitle(s, e), tone: 'info',
            subject: 'I want to be a co-founder',
            body: `Can I be direct? ${since} I am doing a co-founder's job on an employee's deal. I'd like the title, a real stake, and a say in the big calls, not just the pull requests.\n\nI'm not threatening anything. I just want what I do and what I own to match.`,
            params: { id: e.id },
            choices: [
              { id: 'title', label: 'Make them co-founder and CTO', hint: `You give up 4% equity. ${firstName(e)} is all in${s.heads.eng ? '' : ' and takes over engineering'}, and will expect to be heard.` },
              { id: 'middle', label: '"Founding engineer" and 1.5%', hint: 'You give up 1.5% equity. A decent morale boost, and the question is not really settled.' },
              { id: 'no', label: 'There is one founder', hint: 'Keeps your equity. A sharp morale hit for the person who knows the code best.' },
            ],
          }
        },
        resolve(s, a, c) {
          const e = person(s, a.memory.emp)
          if (!e) {
            finish(a)
            return 'They had already left.'
          }
          a.memory.deal = c
          a.memory.trust = 0
          go(s, a, 1, 4, 6)
          if (c === 'title') {
            s.founderEquity = Math.max(5, s.founderEquity - 4)
            bump(e, 25)
            if (!s.heads.eng) appointHead(s, 'eng', e.id)
            return `${e.name} updated their email signature within the minute. You now have a co-founder, and co-founders have opinions.`
          }
          if (c === 'middle') {
            s.founderEquity = Math.max(5, s.founderEquity - 1.5)
            bump(e, 10)
            return `${e.name} said thank you and meant most of it. "Founding engineer" goes on the team page.`
          }
          bump(e, -20)
          return `${e.name} nodded, said "understood", and went back to their desk. The headphones stayed on all week.`
        },
      },
      {
        fire(s, a) {
          const e = person(s, a.memory.emp)
          if (!e) return 'end'
          const seller = headOf(s, 'sales') ?? s.team.find((x) => x.role === 'sales')
          const amount = round(Math.max(1_500, mrr(s) * 0.08))
          a.memory.amount = amount
          a.memory.seller = seller?.id ?? ''
          const who = seller ? `${seller.name} (${jobTitle(s, seller)})` : 'A prospect you have been chasing yourself'
          const cofounder = a.memory.deal === 'title'
          return {
            from: e.name, role: jobTitle(s, e), tone: 'warning',
            subject: 'We should not sign this deal',
            body: `${who} has a ${money(amount)}/mo contract ready to sign, if we ship an "executive dashboard" by the end of the quarter. Nobody on the roadmap asked for it and no other customer wants it.\n\n${firstName(e)} is against it: "We'd be building a demo, not a product. Every one of these is a month we never get back."${cofounder ? ' Then, more quietly: "You gave me a say. This is me using it."' : ''}`,
            params: { id: e.id },
            choices: [
              { id: 'back', label: `Back ${firstName(e)}: turn the deal down`, hint: `No contract. Tech debt -6, engineers happier${seller ? `, ${firstName(seller)} is not` : ''}.` },
              { id: 'scope', label: 'Make them scope a smaller version together', hint: `About half the contract, +4 tech debt, and you spend the month refereeing.` },
              { id: 'overrule', label: 'Sign it. Revenue is revenue', hint: `+${money(amount)} MRR, +10 tech debt. ${firstName(e)} will take it personally.` },
            ],
          }
        },
        resolve(s, a, c) {
          const e = person(s, a.memory.emp)
          const seller = person(s, a.memory.seller || undefined)
          const amount = Number(a.memory.amount)
          go(s, a, 2, 4, 6)
          if (c === 'back') {
            a.memory.trust = 1
            s.debt = pctClamp(s.debt - 6)
            bumpAll(engineers(s), 5)
            bump(seller, -10)
            return `The deal is dead and the roadmap is intact. ${e ? firstName(e) : 'Engineering'} bought the team lunch.${seller ? ` ${firstName(seller)} ate at their desk.` : ''}`
          }
          if (c === 'scope') {
            s.contractMrr += round(amount / 2)
            s.debt = pctClamp(s.debt + 4)
            mod(s, 'founder_distracted', 'Refereeing sales and engineering', 1)
            return `Three meetings later there is a smaller dashboard that both sides can live with. Signed at ${money(round(amount / 2))}/mo.`
          }
          a.memory.trust = -1
          s.contractMrr += amount
          s.debt = pctClamp(s.debt + 10)
          bump(e, a.memory.deal === 'title' ? -22 : -15)
          bump(seller, 8)
          return `Signed. The dashboard ships on the last day of the quarter with a commit message that just says "fine".`
        },
      },
      {
        fire(s, a) {
          const e = person(s, a.memory.emp)
          if (!e) return 'end'
          const score = (a.memory.deal === 'title' ? 2 : a.memory.deal === 'middle' ? 1 : 0) + Number(a.memory.trust ?? 0) + (e.morale >= 60 ? 1 : 0)
          if (score >= 3) {
            s.debt = pctClamp(s.debt - 8)
            bumpAll(engineers(s), 8)
            s.boardConfidence = pctClamp(s.boardConfidence + 6)
            s.interest = pctClamp(s.interest + 4)
            finish(a)
            return {
              from: e.name, role: jobTitle(s, e), tone: 'good',
              subject: 'A year of doing this together',
              body: `${firstName(e)} sent you a long note, mostly about what they'd fix next. Along the way they have rebuilt the on-call rota, talked two engineers out of leaving, and told an investor "no" on your behalf without being asked.\n\nYou argue more than you used to. The company is better for it.\n\nTech debt -8, engineers happier, and investors like a founding team that can disagree and stay.`,
            }
          }
          const bad = score <= 0
          a.memory.ending = bad ? 'bad' : 'mid'
          const sev = round(e.salary * 3, 1_000)
          a.memory.sev = sev
          if (bad) {
            return {
              from: e.name, role: jobTitle(s, e), tone: 'bad',
              subject: 'I’m leaving, and we need to talk about how',
              body: `"I asked for a seat at the table and found out it was a chair in the hallway." ${firstName(e)} is resigning. A draft blog post called "What I learned as employee number one" is open on their second monitor, and two engineers have been seen having long coffees with them.\n\nThey are going either way. How they go is up to you.`,
              params: { id: e.id },
              choices: [
                { id: 'generous', label: 'Make it a good exit', hint: `${money(sev)} severance and 1% equity for their unvested shares. A clean handover and no blog post.` },
                { id: 'contract', label: 'Stick to the contract', hint: `Costs nothing today. Reputation and engineer morale drop, another engineer may follow, and ${s.competitor.name} is hiring.` },
              ],
            }
          }
          return {
            from: e.name, role: jobTitle(s, e), tone: 'warning',
            subject: 'I’ve been offered a CTO job',
            body: `A seed-stage company wants ${firstName(e)} as CTO and co-founder: the title${a.memory.deal === 'title' ? ' they have here, with the say they feel they don’t' : ' you would not give them'}. They came to you before answering, which says something.\n\n"I'd rather build this one. But I need a reason."`,
            params: { id: e.id },
            choices: [
              { id: 'counter', label: 'Give them a reason', hint: `A 20% raise and 1% more equity. They stay, properly this time.` },
              { id: 'bless', label: 'Tell them to take it', hint: 'They leave on good terms after a careful handover. You lose your most experienced engineer.' },
            ],
          }
        },
        resolve(s, a, c) {
          const e = person(s, a.memory.emp)
          finish(a)
          if (!e) return 'They had already left.'
          if (a.memory.ending === 'mid') {
            if (c === 'counter') {
              e.salary = round(e.salary * 1.2)
              s.founderEquity = Math.max(5, s.founderEquity - 1)
              bump(e, 20)
              return `${e.name} turned the offer down. "Fine. But next time I disagree with you, you have to actually listen."`
            }
            depart(s, e)
            s.reputation = pctClamp(s.reputation + 2)
            s.debt = pctClamp(s.debt - 3)
            return `${e.name} spent their last month writing down everything only they knew. You are their first reference call, and they are yours.`
          }
          depart(s, e)
          if (c === 'generous') {
            s.cash -= Number(a.memory.sev)
            s.founderEquity = Math.max(5, s.founderEquity - 1)
            return `${e.name} left with a handshake and a fair deal. The blog post was never published. The team noticed how you handled it.`
          }
          s.reputation = pctClamp(s.reputation - 5)
          bumpAll(engineers(s), -8)
          s.competitor.strength = clamp(s.competitor.strength + 4, 0, 90)
          const follower = [...engineers(s)].filter((x) => x.trait !== 'loyal').sort((x, y) => x.morale - y.morale)[0]
          if (follower && engineers(s).length > 1 && chance(s, 0.5)) {
            depart(s, follower)
            return `The post went up on a Tuesday and was on the front page by lunch. ${e.name} joined ${s.competitor.name}, and ${follower.name} followed a week later.`
          }
          return `The post went up on a Tuesday and was on the front page by lunch. ${e.name} now works at ${s.competitor.name}.`
        },
      },
    ],
  },

  // 2. A patent troll sends a demand letter.
  {
    id: 'troll',
    start: [8, 14],
    steps: [
      {
        fire(s, a) {
          if (mrr(s) < 3_000) return 'wait'
          const demand = cost(s, 2.5, 20_000)
          a.memory.demand = demand
          return {
            from: 'Blackacre IP Holdings LLC', role: 'Licensing counsel', tone: 'warning',
            subject: 'Notice of infringement: U.S. Patent 7,204,551',
            body: `Blackacre owns a 2004 patent on "a method for displaying user data on a screen via a network". They believe ${s.companyName} infringes it, as does most of the internet. They have no product, no employees you can find, and a mailbox in a strip mall.\n\nThey will license it to you for ${money(demand)}. The letter is polite and mentions the cost of litigation four times.`,
            choices: [
              { id: 'settle', label: `Pay the ${money(demand)}`, hint: 'It goes away today. Companies that pay tend to get more letters.' },
              { id: 'fight', label: 'Hire a patent litigator', hint: `${money(round(demand * 0.4, 1_000))} now and more later; you are distracted for 2 months. Winning is good for your name.` },
              { id: 'ignore', label: 'Put it in the drawer', hint: 'Free. They may lose interest, or they may sue.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.path = c
          go(s, a, 1, 3, 5)
          const demand = Number(a.memory.demand)
          if (c === 'settle') {
            s.cash -= demand
            return 'Wire sent. Their lawyer replied "Pleasure doing business" within four minutes.'
          }
          if (c === 'fight') {
            s.cash -= round(demand * 0.4, 1_000)
            mod(s, 'founder_distracted', 'Patent fight (founder distracted)', 2)
            return 'You hired Dana Okafor, who has beaten these people twice. Her first email: "Do not reply to them. Do not tweet about them. Send me everything."'
          }
          return 'The letter is in the drawer with the conference lanyards. Maybe it was a form letter.'
        },
      },
      {
        fire(s, a) {
          const demand = Number(a.memory.demand)
          if (a.memory.path === 'settle') {
            const second = round(demand * 0.6, 1_000)
            a.memory.second = second
            return {
              from: 'Greyfield Licensing Partners', role: 'Licensing counsel', tone: 'warning',
              subject: 'Notice of infringement: U.S. Patent 6,881,930',
              body: `A different shell company, a different strip mall, the same font. Greyfield owns a patent on "storing a customer record in a database" and understands that ${s.companyName} is "a company that resolves these matters sensibly".\n\nThey want ${money(second)}. Word that you pay has clearly got around.`,
              choices: [
                { id: 'pool', label: 'Join a defensive patent pool', hint: 'About $1k a month from now on. Members rarely get letters, and your engineers approve.' },
                { id: 'pay', label: `Pay the ${money(second)}`, hint: 'Gone again, until the next one.' },
                { id: 'refuse', label: 'Tell them you are done paying', hint: 'Even odds: they move on, or they file and it costs you more.' },
              ],
            }
          }
          if (a.memory.path === 'fight') {
            const more = round(demand * 0.5, 1_000)
            const low = round(demand * 0.25, 1_000)
            a.memory.more = more
            a.memory.low = low
            return {
              from: 'Dana Okafor', role: 'Your patent litigator', tone: 'info',
              subject: 'Good news, and an invoice',
              body: `"We found prior art: a 1997 mailing-list post that describes their 'invention' in more detail than the patent does. I think we can get the whole thing thrown out.\n\nBlackacre has noticed. They will now walk away for ${money(low)}. Finishing the job costs about ${money(more)} more. Your call. I know which one I'd enjoy."`,
              choices: [
                { id: 'finish', label: 'Finish them', hint: `${money(more)} more. A likely win, which founders and engineers will hear about.` },
                { id: 'settle_low', label: `Take the ${money(low)} exit`, hint: 'Cheaper and certain. The patent lives to bother someone else.' },
              ],
            }
          }
          // Ignored.
          if (chance(s, 0.45)) {
            finish(a)
            return {
              from: 'Your accountant', role: 'Finance', tone: 'good',
              subject: 'Whatever happened to that patent letter?',
              body: 'Nothing, as it turns out. Blackacre went after a public company instead and is now busy losing in court. The letter can stay in the drawer.',
            }
          }
          s.interest = pctClamp(s.interest - 6)
          const late = round(demand * 1.5, 1_000)
          const fightLate = round(demand * 0.8, 1_000)
          a.memory.late = late
          a.memory.fightLate = fightLate
          return {
            from: 'A process server', role: 'Legal', tone: 'bad',
            subject: 'You have been served',
            body: `Blackacre filed suit in the Eastern District of Texas, where you have never been. An open lawsuit shows up in every investor's diligence checklist, and investor interest has already dipped.\n\nThe price went up while the letter sat in the drawer: they now want ${money(late)}.`,
            choices: [
              { id: 'settle_late', label: `Settle for ${money(late)}`, hint: 'Expensive, and over.' },
              { id: 'fight_late', label: 'Fight it now', hint: `${money(fightLate)} in legal fees, you are distracted for 3 months, and the board is uneasy.` },
            ],
          }
        },
        resolve(s, a, c) {
          finish(a)
          if (c === 'pool') {
            s.extraOverhead += 1_000
            bumpAll(engineers(s), 3)
            return 'You joined the pool. Greyfield withdrew the letter the day your name appeared on the member list.'
          }
          if (c === 'pay') {
            s.cash -= Number(a.memory.second)
            return 'Paid. You have started recognising the letterhead.'
          }
          if (c === 'refuse') {
            if (chance(s, 0.5)) {
              s.reputation = pctClamp(s.reputation + 2)
              return 'You sent a two-line reply. They never wrote back.'
            }
            s.cash -= Number(a.memory.second)
            mod(s, 'founder_distracted', 'Patent suit (founder distracted)', 1)
            return `They filed. A month of depositions and ${money(Number(a.memory.second))} in fees later, they dropped it.`
          }
          if (c === 'finish') {
            s.cash -= Number(a.memory.more)
            go(s, a, 2, 2, 3)
            return 'Dana filed the challenge. "See you in a couple of months. Bring champagne or a chequebook."'
          }
          if (c === 'settle_low') {
            s.cash -= Number(a.memory.low)
            return 'Settled for a fraction of the first demand. Dana is disappointed in you, professionally.'
          }
          if (c === 'settle_late') {
            s.cash -= Number(a.memory.late)
            s.interest = pctClamp(s.interest + 4)
            return 'Settled. The suit is withdrawn and your lawyer suggests reading your mail in future.'
          }
          s.cash -= Number(a.memory.fightLate)
          mod(s, 'founder_distracted', 'Patent suit (founder distracted)', 3)
          s.boardConfidence = pctClamp(s.boardConfidence - 5)
          s.reputation = pctClamp(s.reputation + 3)
          return 'You fought. Three months of depositions later Blackacre dropped the case the night before the hearing.'
        },
      },
      {
        fire(s, a) {
          finish(a)
          if (chance(s, 0.75)) {
            s.reputation = pctClamp(s.reputation + 8)
            s.interest = pctClamp(s.interest + 5)
            bumpAll(s.team, 4)
            return {
              from: 'Dana Okafor', role: 'Your patent litigator', tone: 'good',
              subject: 'Patent 7,204,551 is dead',
              body: `"Invalidated, every claim. Blackacre can't use it on you or anyone else."\n\nA founder you have never met posted "${s.companyName} just did the whole industry a favour" and it is doing numbers. Reputation and investor interest are up, and the team is proud.`,
            }
          }
          const fee = round(Number(a.memory.demand) * 0.4, 1_000)
          s.cash -= fee
          return {
            from: 'Dana Okafor', role: 'Your patent litigator', tone: 'warning',
            subject: 'We lost on a technicality',
            body: `"The panel kept two claims alive. I think they're wrong and I'd appeal, but you have a company to run." You settle the remainder for ${money(fee)} and close the file.\n\nIt cost more than paying on day one. Nobody has sent you a letter since.`,
          }
        },
      },
    ],
  },

  // 3. Big tech enters your market.
  {
    id: 'bigtech',
    start: [12, 18],
    steps: [
      {
        fire(s, a) {
          if (mrr(s) < 8_000) return 'wait'
          const co = pick(s, ACQUIRERS)
          const prod = `${co} ${pick(s, ['Assist', 'Flow', 'Workbench'])}`
          a.memory.co = co
          a.memory.prod = prod
          a.memory.announced = s.month
          s.interest = pctClamp(s.interest - 6)
          return {
            from: 'Venture Ledger', role: 'News', tone: 'bad',
            subject: `${co} launches ${prod}, free for all customers`,
            body: `Forty minutes into its annual keynote, ${co} announced ${prod}: "${productName(s)}, built right in". One slide looked a lot like your homepage.\n\nIt is free, it is bundled, and it is not very good yet. Three investors have forwarded you the article with no comment, which is a comment.`,
            choices: [
              { id: 'partner', label: `Become a ${co} launch partner`, hint: 'Build on their marketplace: half your roadmap for 2 months, then a burst of leads. You will depend on them.' },
              { id: 'niche', label: 'Go deep where they are shallow', hint: 'A month of roadmap on the hard parts they will never build. Better customer insight and a better reputation.' },
              { id: 'ignore', label: 'Keep calm and keep shipping', hint: 'No change of plan. Some customers will try the free one for a few months.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.path = c
          go(s, a, 1, 4, 6)
          if (c === 'partner') {
            mod(s, 'diverted', `${a.memory.co} marketplace integration`, 2)
            mod(s, 'conference', `${a.memory.co} marketplace leads`, 2)
            s.reputation = pctClamp(s.reputation + 3)
            s.debt = pctClamp(s.debt + 4)
            return `You are a "featured launch partner". Your logo is on slide 31 of their partner deck, slightly stretched.`
          }
          if (c === 'niche') {
            mod(s, 'diverted', 'Building the hard parts', 1)
            s.insight = pctClamp(s.insight + 12)
            s.reputation = pctClamp(s.reputation + 4)
            return `New homepage headline: "For teams who have outgrown ${a.memory.prod}." It has been out for three weeks.`
          }
          mod(s, 'price_war', `${a.memory.prod} is free (customers tempted)`, 3)
          return 'You told the team that big companies ship press releases, not products. Then you checked their changelog twice a day for a month.'
        },
      },
      {
        fire(s, a) {
          const co = String(a.memory.co)
          const prod = String(a.memory.prod)
          const path = a.memory.path
          if (chance(s, 0.5)) {
            a.memory.twist = 'shutdown'
            const frac = path === 'partner' ? 0.12 : path === 'niche' ? 0.09 : 0.06
            a.memory.frac = frac
            return {
              from: `${co} product blog`, role: 'News', tone: 'good',
              subject: `An update on ${prod}`,
              body: `"As we focus on our core AI journey, we have made the difficult decision to sunset ${prod}." It lasted ${plural(s.month - Number(a.memory.announced), 'month')}.\n\nTheir users have 60 days to find a new home${path === 'partner' ? ', and as a launch partner you are listed first on the migration page' : path === 'niche' ? ', and the serious ones already know your name' : ''}.`,
              choices: [
                { id: 'importer', label: 'Build a one-click importer', hint: 'Half your roadmap for a month. Roughly twice as many of their users move to you.' },
                { id: 'welcome', label: 'Write a welcome post and carry on', hint: 'Free. Some of them find you anyway.' },
              ],
            }
          }
          a.memory.twist = 'acquire'
          s.competitor.strength = clamp(s.competitor.strength + 12, 0, 90)
          if (!s.competitor.funded) ecosystemRivalMove(s, 'raise')
          s.competitor.funded = true
          const push = cost(s, 1, 15_000)
          a.memory.push = push
          return {
            from: 'Venture Ledger', role: 'News', tone: 'bad',
            subject: `${co} acquires ${s.competitor.name}`,
            body: `${prod} was not catching on, so ${co} bought your rival instead. ${s.competitor.name} now has a sales force of four thousand and a bundle discount.${path === 'partner' ? ` Your marketplace listing has moved to page six.` : ''}\n\nThe ${s.competitor.name} founders posted a photo holding branded hoodies. They do not look like people who will be there in two years.`,
            choices: [
              { id: 'independent', label: 'Be the independent alternative', hint: `${money(push)} on a campaign. Reputation up and extra leads for 2 months${path === 'niche' ? '; your niche work makes it land harder' : ''}.` },
              { id: 'price', label: 'Undercut them for six months', hint: 'Prices in your main market drop 15%. Their pressure on you halves for 6 months.' },
              { id: 'call', label: `Call ${co}: maybe they want two`, hint: 'You are distracted for a month. Investors hear you are in play; a buyer may make an offer.' },
            ],
          }
        },
        resolve(s, a, c) {
          go(s, a, 2, 3, 5)
          if (a.memory.twist === 'shutdown') {
            const frac = Number(a.memory.frac)
            if (c === 'importer') {
              mod(s, 'diverted', 'Building the importer', 1)
              s.reputation = pctClamp(s.reputation + 4)
              const n = gainCustomers(s, frac * 2, 4)
              return `The importer shipped in nine days. ${plural(n, 'customer')} moved over, most of them relieved.`
            }
            const n = gainCustomers(s, frac, 2)
            return `Your post "Welcome, ${a.memory.prod} refugees" brought in ${plural(n, 'customer')}. The rest went to whoever had an importer.`
          }
          if (c === 'independent') {
            s.cash -= Number(a.memory.push)
            s.reputation = pctClamp(s.reputation + (a.memory.path === 'niche' ? 8 : 5))
            mod(s, 'viral', 'Independent-alternative campaign (more leads)', 2)
            return `The billboard outside their office reads "${s.companyName}: not for sale, not a feature." Their employees keep photographing it.`
          }
          if (c === 'price') {
            const seg = mainSeg(s)
            s.prices[seg] = Math.max(10, Math.round(s.prices[seg] * 0.85))
            mod(s, 'matched_price', 'Undercutting the acquired rival', 6)
            return `New price: ${money(s.prices[seg])}/mo. Customers comparing the two keep choosing the one that answers email.`
          }
          mod(s, 'founder_distracted', 'Corp dev conversations', 1)
          s.interest = pctClamp(s.interest + 5)
          if (mrr(s) >= 5_000) s.flags.seekingBuyer = 1
          return `Their corp dev lead took the call from an airport. "Send me your numbers." Word that you are talking has already reached two investors.`
        },
      },
      {
        fire(s, a) {
          finish(a)
          const co = String(a.memory.co)
          if (a.memory.twist === 'shutdown') {
            s.reputation = pctClamp(s.reputation + 3)
            s.interest = pctClamp(s.interest + 4)
            return {
              from: `A former ${co} product manager`, role: 'professional network', tone: 'good',
              subject: `"What we got wrong with ${a.memory.prod}"`,
              body: `The PM who ran ${a.memory.prod} wrote a long, honest post-mortem. The key line: "We treated it as a feature. ${s.companyName} treats it as the whole job, and customers could tell."\n\nInvestors who forwarded you the launch article are now forwarding you this one.`,
            }
          }
          s.competitor.strength = clamp(s.competitor.strength - 10, 0, 90)
          mod(s, 'viral', `${s.competitor.name} customers shopping around`, 2)
          return {
            from: 'Sales channel', role: 'Market intel', tone: 'good',
            subject: `${s.competitor.name} is being "integrated"`,
            body: `The acquisition is going the way acquisitions go. ${s.competitor.name} has a new logo, a mandatory ${co} login, and a roadmap frozen until "alignment". One of their founders has already left to "spend time on new ideas".\n\nTheir customers are taking demos. Expect extra leads for a couple of months and a weaker rival.`,
          }
        },
      },
    ],
  },

  // 4. A customer's post goes viral.
  {
    id: 'viral',
    start: [6, 12],
    steps: [
      {
        fire(s, a) {
          if (totalCustomers(s) < 5 || s.product < 25) return 'wait'
          const lead = headOf(s, 'support') ?? s.team.find((e) => e.role === 'support')
          const poster = pick(s, ['Marguerite', 'Tobias', 'Ifeoma', 'Callum', 'Priyanka'])
          a.memory.poster = poster
          const extra = cost(s, 1, 12_000)
          a.memory.extra = extra
          return {
            from: lead ? lead.name : 'Support inbox', role: lead ? jobTitle(s, lead) : 'Helpdesk', tone: 'warning',
            subject: 'Have you looked at the signup graph?',
            body: `${poster}, an operations manager at one of your customers, posted a 40-second screen recording titled "I got my Friday afternoons back". It has 2.1 million views and climbing.\n\nSignups are running at twenty times normal. So are the "how do I…" emails${lead ? `, and ${firstName(lead)} has not left the queue since yesterday` : ', and nobody is answering them'}. This lasts a couple of months at most.`,
            params: at(lead),
            choices: [
              { id: 'scale', label: 'Scale support up fast', hint: `${money(extra)} on contractors for 3 months. Catch the wave and keep people happy.` },
              { id: 'ride', label: 'Ride it out with the team you have', hint: 'Free. Same wave of leads, slow replies, a tired team.' },
              { id: 'waitlist', label: 'Put up a waitlist', hint: 'Let people in at a pace you can handle. Fewer signups now, a better first impression, and investors love a queue.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.path = c
          go(s, a, 1, 2, 3)
          if (c === 'scale') {
            s.cash -= Number(a.memory.extra)
            mod(s, 'viral', 'Viral post (more leads)', 2)
            mod(s, 'support_contractor', 'Support contractors', 3)
            s.reputation = pctClamp(s.reputation + 4)
            return 'Six contractors started on Monday with a shared doc titled "Things people ask". Reply times held.'
          }
          if (c === 'ride') {
            mod(s, 'viral', 'Viral post (more leads)', 2)
            bumpAll(s.team, -5)
            bumpAll(s.team.filter((e) => e.role === 'support'), -8)
            return 'Everyone is on support, including you. The office smells of cold pizza and the queue is still growing.'
          }
          s.reputation = pctClamp(s.reputation + 3)
          s.interest = pctClamp(s.interest + 5)
          return 'The waitlist passed four thousand names in a weekend. Someone is selling a spot on it, which you choose to take as a compliment.'
        },
      },
      {
        fire(s, a) {
          const poster = String(a.memory.poster)
          if (a.memory.path === 'ride') {
            s.reputation = pctClamp(s.reputation - 5)
            const credit = cost(s, 0.5, 6_000)
            a.memory.credit = credit
            return {
              from: 'Social', role: 'Mentions', tone: 'bad',
              subject: `${poster} posted a follow-up`,
              body: `"Update: a lot of you signed up for ${s.companyName} because of me. A lot of you have told me you waited six days for a reply. Not great, folks." It has a third of the views of the first post, and every one of them is a prospect.\n\nReputation has taken a hit already.`,
              choices: [
                { id: 'apologise', label: 'Apologise in public and answer every thread', hint: 'You are distracted for a month. Wins most of the goodwill back.' },
                { id: 'credit', label: 'Give every new customer a free month', hint: `About ${money(credit)}. Recovers some goodwill without taking your time.` },
                { id: 'quiet', label: 'Say nothing; it will pass', hint: 'Free. Extra churn for 2 months.' },
              ],
            }
          }
          const fee = cost(s, 0.3, 5_000)
          a.memory.fee = fee
          const waitlist = a.memory.path === 'waitlist'
          if (waitlist) a.memory.drip = gainCustomers(s, 0.1, 3)
          return {
            from: poster, role: 'The customer who made you famous', tone: 'good',
            subject: 'So, that got out of hand',
            body: `"My post is the most interesting thing that has happened to me at work. Two conferences have asked me to speak, and people keep asking how we set it up."${waitlist ? `\n\nMeanwhile the waitlist has been letting people in steadily: ${plural(Number(a.memory.drip), 'new customer')} so far, all properly onboarded.` : ''}\n\n"I'm happy to do more, if you are."`,
            choices: [
              { id: 'study', label: 'Film a proper case study', hint: `${money(fee)}. Reputation up and a month of launch-level leads.` },
              { id: 'ambassador', label: `Put ${poster} on a retainer`, hint: 'About $1.5k a month from now on. Three more months of extra leads.' },
              { id: 'thanks', label: 'Send a thank-you box', hint: 'A hoodie and a handwritten card. Cheap and sincere.' },
            ],
          }
        },
        resolve(s, a, c) {
          go(s, a, 2, 3, 4)
          const poster = String(a.memory.poster)
          if (c === 'apologise') {
            mod(s, 'founder_distracted', 'Answering every thread', 1)
            s.reputation = pctClamp(s.reputation + 7)
            return `You replied to 340 comments by hand. ${poster} reposted your apology with "This is how you do it."`
          }
          if (c === 'credit') {
            s.cash -= Number(a.memory.credit)
            s.reputation = pctClamp(s.reputation + 3)
            return 'The free month went out with a short, honest email. Most people forgave you. A few asked for two months.'
          }
          if (c === 'quiet') {
            mod(s, 'outage_fallout', 'Slow-support backlash (extra churn)', 2)
            return 'You said nothing. The internet moved on in a week. The customers who waited six days took a little longer.'
          }
          if (c === 'study') {
            s.cash -= Number(a.memory.fee)
            s.reputation = pctClamp(s.reputation + 6)
            mod(s, 'launch_boost', 'Case study (more leads)', 1)
            return `The video is three minutes long and ${poster} is a natural. Sales now opens every call with it.`
          }
          if (c === 'ambassador') {
            s.extraOverhead += 1_500
            mod(s, 'viral', `${poster} keeps posting (more leads)`, 3)
            return `${poster} now has a ring light and a posting schedule. The second video did half the numbers of the first, which is still a lot.`
          }
          s.reputation = pctClamp(s.reputation + 1)
          return `${poster} posted a photo of the hoodie. 900 likes. A good ending to a good month.`
        },
      },
      {
        fire(s, a) {
          if (a.memory.path === 'waitlist') {
            finish(a)
            s.insight = pctClamp(s.insight + 6)
            return {
              from: 'You', role: 'Founder', tone: 'good',
              subject: 'The waitlist, three months on',
              body: 'The spike is long gone, and almost everyone who came in through the waitlist is still here and still using the product. You grew a little slower and learned a lot more about who actually needs this.\n\nCustomer insight is up.',
            }
          }
          const lead = headOf(s, 'sales') ?? headOf(s, 'support')
          return {
            from: lead ? lead.name : 'Your dashboard', role: lead ? jobTitle(s, lead) : 'Analytics', tone: 'warning',
            subject: 'Half the viral signups have gone quiet',
            body: `The numbers from the spike are in. About half the people who signed up that month have not logged in for weeks. They came for a 40-second video, not for ${productName(s)}.\n\n${lead ? `${firstName(lead)} thinks` : 'It looks like'} most of them could be won back with some hand-holding. Otherwise they will cancel one by one, each with a slightly annoyed email.`,
            params: at(lead),
            choices: [
              { id: 'onboard', label: 'Run a proper onboarding push', hint: 'Half your roadmap for a month. Keeps most of them and teaches you a lot about new users.' },
              { id: 'let_go', label: 'Let the tourists leave', hint: 'Lose about 8% of customers. No distraction.' },
            ],
          }
        },
        resolve(s, a, c) {
          finish(a)
          if (c === 'onboard') {
            mod(s, 'diverted', 'Onboarding push', 1)
            s.insight = pctClamp(s.insight + 10)
            s.reputation = pctClamp(s.reputation + 2)
            return 'A new setup guide, five emails and a lot of calls later, most of the quiet accounts are active. You now know exactly where new users get stuck.'
          }
          const n = loseCustomers(s, 0.08)
          return `${plural(n, 'customer')} cancelled over the next few weeks. The ones who stayed are the ones you built it for.`
        },
      },
    ],
  },

  // 5. The whale customer who grows with you.
  {
    id: 'whale',
    start: [5, 10],
    steps: [
      {
        fire(s, a) {
          if (s.product < 30) return 'wait'
          const whale = pick(s, WHALES)
          const pilot = round(Math.max(800, mrr(s) * 0.06))
          a.memory.whale = whale
          a.memory.pilot = pilot
          return {
            from: whale, role: 'Director of Operations', tone: 'good',
            subject: 'A small pilot, to start',
            body: `${whale} has 9,000 employees and a famously slow IT department. One director is tired of waiting for them and wants to try ${s.companyName} with a team of ten, at ${money(pilot)} a month.\n\n"If this works I'll take it upstairs. If it doesn't, we never spoke."`,
            choices: [
              { id: 'white_glove', label: 'Run the pilot yourself', hint: `+${money(pilot)} MRR. You are distracted for a month, and they will remember the attention.` },
              { id: 'self_serve', label: 'Send them the signup link', hint: `+${money(round(pilot * 0.6))} MRR for a smaller team. No effort, and no relationship either.` },
            ],
          }
        },
        resolve(s, a, c) {
          const pilot = Number(a.memory.pilot)
          go(s, a, 1, 4, 6)
          if (c === 'white_glove') {
            a.memory.care = 1
            a.memory.mrr = pilot
            s.contractMrr += pilot
            mod(s, 'founder_distracted', `Running the ${a.memory.whale} pilot`, 1)
            return `You ran every onboarding call yourself. The director now texts you directly, sometimes on Sundays.`
          }
          a.memory.care = 0
          a.memory.mrr = round(pilot * 0.6)
          s.contractMrr += round(pilot * 0.6)
          return `Six people at ${a.memory.whale} signed up. One of them uses it every day. You are not sure which.`
        },
      },
      {
        fire(s, a) {
          const whale = String(a.memory.whale)
          const care = Number(a.memory.care) === 1
          const exp = round(Math.max(3_000, mrr(s) * 0.15) * (care ? 1 : 0.6))
          a.memory.exp = exp
          const seller = headOf(s, 'sales')
          return {
            from: whale, role: care ? 'Director of Operations' : 'A new Director of Operations', tone: 'good',
            subject: 'Three more departments want in',
            body: `${care ? `"The pilot team will not stop talking about it. I took it upstairs, as promised."` : `"I've just taken over this team and found your tool on someone's expense report. People seem to like it."`}\n\n${whale} wants to roll out to three more departments: ${money(exp)} a month on top of the pilot. Their IT team has finally noticed, and has a list: single sign-on, audit logs, and a named account manager.${seller ? ` ${seller.name} has already volunteered.` : ''}`,
            params: at(seller),
            choices: [
              { id: 'expand', label: 'Build the list and roll out', hint: `+${money(exp)} MRR. +8 tech debt and half your roadmap for a month.` },
              { id: 'slow', label: 'Expand on your own schedule', hint: `+${money(round(exp / 2))} MRR for now, no detour. They will grumble.` },
              { id: 'hold', label: 'Keep it a pilot', hint: 'No change. One customer should not run your roadmap.' },
            ],
          }
        },
        resolve(s, a, c) {
          const exp = Number(a.memory.exp)
          go(s, a, 2, 5, 7)
          if (c === 'expand') {
            a.memory.mrr = Number(a.memory.mrr) + exp
            s.contractMrr += exp
            s.debt = pctClamp(s.debt + 8)
            mod(s, 'diverted', `${a.memory.whale} rollout`, 1)
            return `Rolled out to 400 people. ${a.memory.whale} is now on your homepage and on your engineers' minds.`
          }
          if (c === 'slow') {
            a.memory.mrr = Number(a.memory.mrr) + round(exp / 2)
            a.memory.cool = 1
            s.contractMrr += round(exp / 2)
            return `One department now, the others "when single sign-on lands". Their IT team has put a reminder in the calendar.`
          }
          a.memory.cool = 1
          s.reputation = pctClamp(s.reputation + 1)
          return 'You kept it small. The director sounded surprised, then a little impressed, then mostly surprised.'
        },
      },
      {
        fire(s, a) {
          const whale = String(a.memory.whale)
          const w = Math.min(Number(a.memory.mrr), s.contractMrr)
          if (w <= 0) return 'end'
          a.memory.mrr = w
          const share = Math.round((w / Math.max(1, mrr(s))) * 100)
          return {
            from: `Gerald at ${whale}`, role: 'Strategic Procurement', tone: 'warning',
            subject: 'Renewal terms (redline attached)',
            body: `You have never met Gerald. Gerald has read your contract more closely than you have.\n\n${whale} pays you ${money(w)} a month${share >= 5 ? `, about ${share}% of your revenue,` : ''} and Gerald would like that to be 30% less. He would also like 90-day payment terms, your source code in escrow, and unlimited liability. He mentions that ${s.competitor.name} has been "very flexible".`,
            choices: [
              { id: 'negotiate', label: 'Trade: 10% off for a two-year term', hint: `Works more often if they like you (${Number(a.memory.care) === 1 && !a.memory.cool ? 'they do' : Number(a.memory.care) === 1 || !a.memory.cool ? 'they mostly do' : 'they barely know you'}). If it fails, they leave.` },
              { id: 'cave', label: 'Sign Gerald’s version', hint: `Lose ${money(round(w * 0.3))} MRR and take +5 tech debt for the custom terms. They stay.` },
              { id: 'walk', label: 'Let them walk', hint: `Lose ${money(w)} MRR. Engineers get their roadmap back; a board would not enjoy it.` },
            ],
          }
        },
        resolve(s, a, c) {
          finish(a)
          const whale = String(a.memory.whale)
          const w = Math.min(Number(a.memory.mrr), s.contractMrr)
          const drop = (n: number) => {
            s.contractMrr = Math.max(0, s.contractMrr - n)
          }
          const leave = () => {
            drop(w)
            s.debt = pctClamp(s.debt - 5)
            bumpAll(engineers(s), 6)
            if (s.stage !== 'garage') s.boardConfidence = pctClamp(s.boardConfidence - 6)
          }
          if (c === 'cave') {
            drop(round(w * 0.3))
            s.debt = pctClamp(s.debt + 5)
            return `Signed. Gerald sent a calendar invite for next year's renewal, titled "Round 2".`
          }
          if (c === 'negotiate') {
            const odds = 0.35 + (Number(a.memory.care) === 1 ? 0.3 : 0) + (a.memory.cool ? 0 : 0.15) + s.reputation / 500
            if (chance(s, odds)) {
              drop(round(w * 0.1))
              s.reputation = pctClamp(s.reputation + 5)
              s.interest = pctClamp(s.interest + 4)
              return `The director went over Gerald's head. Two years, 10% off, and a quote for your website. Gerald has not replied to the thank-you email.`
            }
            leave()
            return `Gerald took your counter-offer to ${s.competitor.name}, who matched it by lunchtime. ${whale} is gone. Your engineers quietly deleted a lot of special cases.`
          }
          leave()
          return `You wished them well. ${whale} left, and the roadmap is yours again. Gerald seemed almost hurt.`
        },
      },
    ],
  },

  // 6. A security scare.
  {
    id: 'breach',
    start: [9, 16],
    steps: [
      {
        fire(s, a) {
          if (totalCustomers(s) < 8) return 'wait'
          const lead = headOf(s, 'eng')
          const bounty = cost(s, 0.3, 5_000)
          a.memory.bounty = bounty
          return {
            from: 'null_ptr_dave', role: 'Independent security researcher', tone: 'warning',
            subject: 'Found something of yours on the public internet',
            body: `"Hi. One of your storage buckets is world-readable and holds a database backup from last spring. I have not downloaded it. I will publish a write-up in 30 days, as is customary. Do you have a bug bounty?"\n\nYou do not have a bug bounty. ${lead ? `${lead.name} checked and went pale: it is real` : 'You checked, and it is real'}. As far as anyone can tell, Dave is the only one who has noticed.`,
            params: at(lead),
            choices: [
              { id: 'bounty', label: 'Thank Dave, pay him, fix it properly', hint: `${money(bounty)} bounty and half your roadmap for a month. -5 tech debt, and the write-up will be kind.` },
              { id: 'quiet', label: 'Lock the bucket and say nothing', hint: 'Ten minutes of work. Whatever else is misconfigured stays that way.' },
              { id: 'ignore', label: 'It is probably a scam', hint: 'Free. You are very busy.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.path = c
          go(s, a, 1, 2, 4)
          if (c === 'bounty') {
            s.cash -= Number(a.memory.bounty)
            mod(s, 'diverted', 'Security clean-up', 1)
            s.debt = pctClamp(s.debt - 5)
            return 'Dave was paid within the hour and sent a list of four more things, free of charge. Engineering spent the month closing every one.'
          }
          if (c === 'quiet') {
            s.debt = pctClamp(s.debt + 3)
            return 'The bucket is private now. Nobody replied to Dave. He has marked the thread "no response from vendor".'
          }
          return 'You archived the email. Dave followed up twice, then stopped.'
        },
      },
      {
        fire(s, a) {
          if (a.memory.path === 'bounty') {
            s.reputation = pctClamp(s.reputation + 5)
            const test = cost(s, 0.5, 15_000)
            a.memory.test = test
            return {
              from: 'null_ptr_dave', role: 'Independent security researcher', tone: 'good',
              subject: 'Write-up is live',
              body: `Dave's post is titled "A startup that actually answered" and it is the nicest thing anyone has written about ${s.companyName}. Reputation is up.\n\nA large prospect read it and has one question: when was your last independent penetration test? The honest answer is "never".`,
              choices: [
                { id: 'pentest', label: 'Commission a full penetration test', hint: `${money(test)}. Reputation and investor interest up, -6 tech debt from what it finds.` },
                { id: 'later', label: 'Not this quarter', hint: 'Keep the cash. You got lucky once.' },
              ],
            }
          }
          const ignored = a.memory.path === 'ignore'
          return {
            from: 'An unfamiliar address', role: 'No signature', tone: 'bad',
            subject: 'is this yours?',
            body: `The email is a link to a paste site and nothing else. The paste is ${ignored ? 'the whole backup' : 'part of an old backup'}: customer names, emails and billing addresses${ignored ? ', plus some API keys that still work' : ''}. Someone found ${ignored ? 'the bucket Dave told you about' : 'a copy before you locked the bucket'}.\n\nNo customer has noticed yet. You have a day or two before one does.`,
            choices: [
              { id: 'disclose', label: 'Tell every customer today', hint: `Lose about ${ignored ? 8 : 5}% of customers now and a month of your time. People remember who told them the truth.` },
              { id: 'minimal', label: 'Notify only the affected accounts', hint: 'The legal minimum. Smaller losses now; a risk if a journalist picks it up.' },
              { id: 'bury', label: 'Rotate the keys and say nothing', hint: 'Free today. If it comes out later, it comes out as a cover-up.' },
            ],
          }
        },
        resolve(s, a, c) {
          if (c === 'pentest') {
            finish(a)
            s.cash -= Number(a.memory.test)
            s.reputation = pctClamp(s.reputation + 4)
            s.interest = pctClamp(s.interest + 3)
            s.debt = pctClamp(s.debt - 6)
            return 'The testers found eleven issues, none of them embarrassing. The report now goes out with every security questionnaire.'
          }
          if (c === 'later') {
            finish(a)
            return 'You told the prospect it is "on the roadmap". They said they would check back.'
          }
          a.memory.handled = c
          go(s, a, 2, 3, 5)
          const ignored = a.memory.path === 'ignore'
          if (c === 'disclose') {
            const n = loseCustomers(s, ignored ? 0.08 : 0.05)
            s.reputation = pctClamp(s.reputation - 4)
            mod(s, 'founder_distracted', 'Breach response', 1)
            return `You wrote the email yourself and signed it with your mobile number. ${plural(n, 'customer')} left. A surprising number replied just to say thanks for being straight with them.`
          }
          if (c === 'minimal') {
            const n = loseCustomers(s, 0.03)
            s.reputation = pctClamp(s.reputation - 2)
            return `A carefully lawyered notice went to the affected accounts. ${plural(n, 'customer')} left. Everyone else is none the wiser, for now.`
          }
          bumpAll(engineers(s), -4)
          return 'Keys rotated, ticket closed, nothing said. The engineers who know have stopped making eye contact in standup.'
        },
      },
      {
        fire(s, a) {
          const how = a.memory.handled
          if (how === 'disclose') {
            finish(a)
            s.reputation = pctClamp(s.reputation + 9)
            s.interest = pctClamp(s.interest + 3)
            return {
              from: 'A customer', role: 'Head of IT', tone: 'good',
              subject: 'Re: what happened, and what we are doing about it',
              body: `"We renewed today. I wanted you to know why: every vendor gets breached eventually, and almost none of them tell us before we read about it. You did."\n\nYour incident write-up is now being passed around as an example of how to do it. Reputation has more than recovered.`,
            }
          }
          if (how === 'minimal') {
            finish(a)
            if (chance(s, 0.5)) {
              return {
                from: 'Your lawyer', role: 'Outside counsel', tone: 'info',
                subject: 'Closing the incident file',
                body: 'No regulator, no journalist, no follow-up. The breach notice did its job, which was to be technically sufficient. You may never know how close that was.',
              }
            }
            s.reputation = pctClamp(s.reputation - 6)
            mod(s, 'outage_fallout', 'Breach coverage (extra churn)', 2)
            return {
              from: 'Venture Ledger', role: 'News', tone: 'bad',
              subject: `${s.companyName} told some customers about a breach. Not all of them`,
              body: 'A customer who did not get the notice heard about it from one who did, and a journalist heard about it from both. The article is short and the comments are long. Expect a reputation hit and extra churn for a couple of months.',
            }
          }
          const credit = cost(s, 1, 10_000)
          a.memory.credit = credit
          return {
            from: 'A journalist', role: 'Venture Ledger', tone: 'bad',
            subject: 'Comment request: deadline 5pm',
            body: `"We have seen the leaked data and an internal ticket showing ${s.companyName} knew months ago. We are publishing tonight. Do you have a comment?"\n\nSomeone inside sent them the ticket. The story will run with or without you.`,
            choices: [
              { id: 'own', label: 'Own it, on the record', hint: `Apologise, explain, and give every customer a credit (${money(credit)}). Still painful, but it is your story.` },
              { id: 'spin', label: '"We take security seriously"', hint: 'Free. The story writes itself, and the team reads it too.' },
            ],
          }
        },
        resolve(s, a, c) {
          finish(a)
          if (c === 'own') {
            s.cash -= Number(a.memory.credit)
            s.reputation = pctClamp(s.reputation - 7)
            s.boardConfidence = pctClamp(s.boardConfidence - 5)
            const n = loseCustomers(s, 0.05)
            return `The headline was bad and your quote was the second paragraph: "We should have told you. That was my decision and it was wrong." ${plural(n, 'customer')} left. The rest are watching what you do next.`
          }
          s.reputation = pctClamp(s.reputation - 15)
          s.interest = pctClamp(s.interest - 10)
          s.boardConfidence = pctClamp(s.boardConfidence - 12)
          bumpAll(s.team, -8)
          const n = loseCustomers(s, 0.1)
          mod(s, 'outage_fallout', 'Cover-up coverage (extra churn)', 2)
          return `"${s.companyName} knew for months" ran with your statement at the bottom, in italics. ${plural(n, 'customer')} cancelled this week, and your team found out the details from the article.`
        },
      },
    ],
  },

  // 7. A star candidate with unusual terms.
  {
    id: 'star',
    start: [7, 13],
    steps: [
      {
        fire(s, a) {
          const home = hq(s)
          if (!freeSeat(s, home.id, 'eng') && !findSpot(home, 'eng')) return 'wait'
          const draft = makeEmployee(s, 'eng', 'senior', 0.4, home.id)
          const city = pick(s, FAR_CITIES)
          const co = pick(s, ACQUIRERS)
          a.memory.name = draft.name
          a.memory.skill = draft.skill
          a.memory.salary = draft.salary
          a.memory.city = city
          a.memory.co = co
          const bonus = cost(s, 0.5, 10_000)
          a.memory.bonus = bonus
          const intro = headOf(s, 'people') ?? headOf(s, 'eng')
          return {
            from: intro ? intro.name : 'A mutual friend', role: intro ? jobTitle(s, intro) : 'Intro', tone: 'good',
            subject: `${draft.name} wants to talk`,
            body: `${draft.name} built the billing system at ${co}, the one everybody else copies. They are bored there, they like ${productName(s)}, and they would join ${s.companyName} tomorrow.\n\nTwo conditions. They live in ${city} and are not moving: "I'll fly in once a quarter and I'll be awake for your mornings." And they want 2% of the company, which is more than anyone but you has.\n\nPeople like this come along about once per company.`,
            params: at(intro),
            choices: [
              { id: 'equity', label: 'Yes to both', hint: `You give up 2% equity. They join at ${money(draft.salary)}/mo, working from ${city}.` },
              { id: 'cash', label: 'Remote yes, equity no: pay top of market', hint: `${money(round(draft.salary * 1.4))}/mo and a ${money(bonus)} signing bonus. They join, for the money.` },
              { id: 'pass', label: 'Pass', hint: 'No special deals. They will not be on the market long.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.deal = c
          go(s, a, 1, 3, 4)
          const name = String(a.memory.name)
          if (c === 'pass') return `You wished ${name} well. They replied with a thumbs up.`
          const e = makeEmployee(s, 'eng', 'senior', 0, hq(s).id)
          e.name = name
          e.skill = Number(a.memory.skill)
          e.trait = 'mentor'
          e.morale = 88
          e.salary = c === 'cash' ? round(Number(a.memory.salary) * 1.4) : Number(a.memory.salary)
          if (!seatOrBuild(s, e)) {
            a.memory.deal = 'pass'
            return `There was nowhere to put them, not even a desk for the quarterly visits. ${name} took it as a sign and withdrew.`
          }
          s.team.push(e)
          a.memory.emp = e.id
          if (c === 'equity') {
            s.founderEquity = Math.max(5, s.founderEquity - 2)
            return `${name} signed that night. Their desk in the office has a laptop stand, a plant and a sign: "In ${a.memory.city}. Back in March."`
          }
          s.cash -= Number(a.memory.bonus)
          return `${name} signed after one round of negotiation that you lost. Their first pull request arrived before the contract did.`
        },
      },
      {
        fire(s, a) {
          const name = String(a.memory.name)
          const city = String(a.memory.city)
          if (a.memory.deal === 'pass') {
            s.competitor.strength = clamp(s.competitor.strength + 6, 0, 90)
            const target = [...engineers(s)].filter((x) => x.trait !== 'loyal').sort((x, y) => y.skill - x.skill)[0]
            if (!target) {
              finish(a)
              return {
                from: 'Venture Ledger', role: 'News', tone: 'warning',
                subject: `${s.competitor.name} hires ${name} as chief architect`,
                body: `${s.competitor.name} said yes to ${city} and yes to the equity. Their announcement calls it "a statement of intent". Your rival just got stronger.`,
              }
            }
            a.memory.target = target.id
            return {
              from: target.name, role: jobTitle(s, target), tone: 'warning',
              subject: `${name} just called me`,
              body: `${s.competitor.name} said yes to ${city} and yes to the equity, and ${name} is now their chief architect. Their first job is building a team, and they started with your org chart.\n\n"They offered me a lot. I said I'd think about it. I'm telling you because I'd rather stay, but two others got the same call."`,
              params: { id: target.id },
              choices: [
                { id: 'retain', label: 'Raise your best engineers before they ask', hint: '+10% salary for your top engineers. Nobody leaves.' },
                { id: 'shrug', label: 'Trust the mission', hint: `Free. ${firstName(target)} may well go.` },
              ],
            }
          }
          const e = person(s, a.memory.emp)
          if (!e) return 'end'
          const lead = headOf(s, 'eng')
          const sender = lead && lead.id !== e.id ? lead : engineers(s).find((x) => x.id !== e.id)
          const reloc = cost(s, 0.5, 25_000)
          a.memory.reloc = reloc
          return {
            from: sender ? sender.name : 'Team survey', role: sender ? jobTitle(s, sender) : 'Anonymous feedback', tone: 'warning',
            subject: `About ${firstName(e)}'s arrangement`,
            body: `Nobody disputes that ${e.name} is very good. But standup moved to 7am to suit ${city}, design reviews happen in long documents instead of at the whiteboard, and three people have now asked why they can't work from wherever they like too.\n\n"It's not about ${firstName(e)}. It's about whether there is one set of rules."`,
            params: at(sender),
            choices: [
              { id: 'policy', label: 'Make remote work the rule for everyone', hint: 'A small monthly cost per person for tools and travel. Everyone is happier; +3 tech debt from slower coordination.' },
              { id: 'special', label: 'It is a special case, and that is that', hint: `Free. The other engineers will resent it.` },
              { id: 'relocate', label: `Ask ${firstName(e)} to move here`, hint: `${money(reloc)} relocation. Fixes the friction; ${firstName(e)} was clear they did not want this.` },
            ],
          }
        },
        resolve(s, a, c) {
          if (a.memory.deal === 'pass') {
            finish(a)
            const target = person(s, a.memory.target)
            if (c === 'retain') {
              const top = [...engineers(s)].sort((x, y) => y.skill - x.skill).slice(0, 3)
              for (const e of top) {
                e.salary = round(e.salary * 1.1)
                bump(e, 8)
              }
              return `Raises went out the same afternoon. ${target ? firstName(target) : 'Everyone'} stayed, and ${a.memory.name} moved on to someone else's org chart.`
            }
            if (target && engineers(s).length > 1 && chance(s, 0.4 + (60 - target.morale) / 100)) {
              depart(s, target)
              s.competitor.strength = clamp(s.competitor.strength + 3, 0, 90)
              return `${target.name} took the offer. "Nothing personal. They asked, and you didn't."`
            }
            bump(target, 5)
            return `${target ? target.name : 'Your engineer'} thought about it for a week and stayed. You got away with it.`
          }
          const e = person(s, a.memory.emp)
          go(s, a, 2, 4, 5)
          if (c === 'policy') {
            s.extraOverhead += 300 * s.team.length
            bumpAll(s.team, 6)
            s.debt = pctClamp(s.debt + 3)
            return 'The new policy is one paragraph long. Half the team still comes in every day, but now it is their idea.'
          }
          if (c === 'special') {
            bumpAll(engineers(s).filter((x) => x.id !== e?.id), -6)
            return `You said ${e ? firstName(e) : 'the arrangement'} was an exception and the subject was closed. The subject moved to a private channel.`
          }
          s.cash -= Number(a.memory.reloc)
          bump(e, a.memory.deal === 'cash' ? -25 : -15)
          bumpAll(engineers(s).filter((x) => x.id !== e?.id), 3)
          return `${e ? e.name : 'They'} agreed, eventually. Standup is back at ten. Their new desk faces the window and they look out of it a lot.`
        },
      },
      {
        fire(s, a) {
          const e = person(s, a.memory.emp)
          if (!e) return 'end'
          const co = String(a.memory.co)
          if (e.morale < 50) {
            finish(a)
            depart(s, e)
            return {
              from: e.name, role: 'Resignation', tone: 'bad',
              subject: 'This isn’t what we agreed',
              body: `"I joined for the work and the deal we made. One of those changed." ${e.name} is going back to ${a.memory.city} and to a job at ${co}.\n\nThey left tidy code and a long handover document, which somehow makes it worse.`,
            }
          }
          if (a.memory.deal === 'cash') {
            return {
              from: e.name, role: jobTitle(s, e), tone: 'warning',
              subject: `${co} wants me back`,
              body: `"They've offered me VP of Engineering. It's a lot of money and a lot of meetings. I like it here more, but you did hire me on the basis that money matters to me, so I can hardly pretend it doesn't."\n\nIn six months ${firstName(e)} has untangled the worst of the codebase and half the team now writes code like them.`,
              params: { id: e.id },
              choices: [
                { id: 'equity', label: 'Offer the equity they first asked for', hint: 'You give up 1.5% equity. They stay, and this time they own a piece of it.' },
                { id: 'match', label: 'Match the money', hint: `Salary goes to ${money(round(e.salary * 1.25))}/mo. They stay until the next offer.` },
                { id: 'let_go', label: 'Shake hands', hint: 'They leave. What they built stays.' },
              ],
            }
          }
          finish(a)
          s.product = pctClamp(s.product + 5)
          s.debt = pctClamp(s.debt - 10)
          s.reputation = pctClamp(s.reputation + 4)
          bumpAll(engineers(s), 4)
          return {
            from: e.name, role: jobTitle(s, e), tone: 'good',
            subject: 'Shipped. Also, I gave a talk',
            body: `The new billing core went live on a Tuesday and nobody noticed, which is the highest praise there is. ${firstName(e)} then gave a talk about it, "Boring systems from ${a.memory.city}", and two good engineers have applied because of it.\n\nProduct +5, tech debt -10, and a better name among engineers. The 2% looks cheap now.`,
          }
        },
        resolve(s, a, c) {
          finish(a)
          const e = person(s, a.memory.emp)
          if (!e) return 'They had already left.'
          s.debt = pctClamp(s.debt - 6)
          if (c === 'equity') {
            s.founderEquity = Math.max(5, s.founderEquity - 1.5)
            bump(e, 20)
            return `${e.name} turned ${a.memory.co} down. "You could have just done this the first time."`
          }
          if (c === 'match') {
            e.salary = round(e.salary * 1.25)
            bump(e, 8)
            return `${e.name} stays. Payroll winced. Other engineers will hear the number eventually.`
          }
          depart(s, e)
          return `${e.name} went back to ${a.memory.co}. The systems they rebuilt keep running, and the team keeps writing code the way they taught.`
        },
      },
    ],
  },

  // 8. Burnout and culture under ship-fast pressure.
  {
    id: 'crunch',
    start: [8, 14],
    steps: [
      {
        fire(s, a) {
          const engs = engineers(s)
          const waited = Number(a.memory.waited ?? 0)
          if (engs.length < 2) return 'wait'
          if (waited < 8 && s.debt < 30 && (s.flags.shipStreak ?? 0) < 2) return 'wait'
          const sender = headOf(s, 'people') ?? headOf(s, 'eng') ?? [...engs].sort((x, y) => x.morale - y.morale)[0]
          a.memory.debt0 = Math.round(s.debt)
          return {
            from: sender.name, role: jobTitle(s, sender), tone: 'warning',
            subject: 'The team survey came back',
            body: `"I ran the anonymous survey. With ${s.team.length} people it is not very anonymous, but people were honest anyway."\n\nThe three most common words were "tired", "pager" and "Friday". One answer, in full: "We ship fast because we never go back. I have not been proud of a commit since spring."${s.debt >= 25 ? ` Tech debt is at ${Math.round(s.debt)}.` : ''}\n\n"They are not asking for much. They are asking whether anyone has noticed."`,
            params: { id: sender.id },
            choices: [
              { id: 'fixit', label: 'Call a fix-it fortnight', hint: 'Half your roadmap this month. -8 tech debt and engineers feel heard.' },
              { id: 'promise', label: 'Promise it gets better after the next release', hint: 'Free, and a small lift today. They will remember that you said it.' },
              { id: 'pizza', label: 'Order pizza and a ping-pong table', hint: '$3k. It is the thought that counts.' },
            ],
          }
        },
        resolve(s, a, c) {
          a.memory.path = c
          go(s, a, 1, 3, 4)
          if (c === 'fixit') {
            mod(s, 'diverted', 'Fix-it fortnight', 1)
            s.debt = pctClamp(s.debt - 8)
            bumpAll(engineers(s), 8)
            return 'Two weeks, no features. The team closed 140 tickets, deleted a service nobody could explain, and renamed the "temp_final_v2" table.'
          }
          if (c === 'promise') {
            bumpAll(engineers(s), 3)
            return 'You said the words "after this release" at the all-hands. Someone wrote the date on the whiteboard.'
          }
          s.cash -= 3_000
          bumpAll(engineers(s), -4)
          return 'The table arrived on Thursday. By Monday it was a standing desk with two monitors on it.'
        },
      },
      {
        fire(s, a) {
          const engs = engineers(s)
          if (engs.length === 0) return 'end'
          const e = [...engs].sort((x, y) => x.morale - y.morale)[0]
          a.memory.oncall = e.id
          mod(s, 'outage_fallout', 'Bad deploy (extra churn)', 1)
          const promised = a.memory.path === 'promise'
          const kept = s.debt <= Number(a.memory.debt0)
          return {
            from: e.name, role: jobTitle(s, e), tone: 'bad',
            subject: 'I broke production at 3am. I’m sorry',
            body: `${firstName(e)} was on call for the third night running, was paged at 3am, and ran a clean-up script against the wrong database. Customers lost about four hours of data before the restore finished. Expect some extra churn this month.\n\n"I should have double-checked. I was so tired I couldn't read my own terminal."${promised ? (kept ? '\n\nThe date on the whiteboard has passed. Things did get a bit better, though not for whoever holds the pager.' : '\n\nThe date on the whiteboard passed some time ago. Nobody has wiped it off.') : ''}`,
            params: { id: e.id },
            choices: [
              { id: 'blameless', label: 'Blameless review and a real on-call rota', hint: 'Paid time off after night pages: a small monthly cost per engineer. -5 tech debt, engineers trust you more.' },
              { id: 'hero', label: 'Thank them for the save and move on', hint: 'Free. Nothing changes, and they notice.' },
              { id: 'blame', label: 'Put them on a performance plan', hint: `Sends a message. ${firstName(e)} and every engineer who has ever been tired will hear it.` },
            ],
          }
        },
        resolve(s, a, c) {
          const e = person(s, a.memory.oncall)
          go(s, a, 2, 4, 5)
          if (c === 'blameless') {
            a.memory.culture = 1
            s.extraOverhead += 400 * engineers(s).length
            s.debt = pctClamp(s.debt - 5)
            bumpAll(engineers(s), 8)
            bump(e, 6)
            return `The review found five causes, none of them "${e ? firstName(e) : 'a person'}". The script now asks "are you sure?" and names the database in red.`
          }
          if (c === 'hero') {
            a.memory.culture = 0
            bumpAll(engineers(s), -4)
            return `You thanked ${e ? firstName(e) : 'them'} at standup for the fast restore. ${e ? firstName(e) : 'They'} had the pager again that night.`
          }
          a.memory.culture = -1
          bump(e, -30)
          bumpAll(engineers(s).filter((x) => x.id !== e?.id), -10)
          return 'The performance plan was meant to be private. It took about a day to stop being private.'
        },
      },
      {
        fire(s, a) {
          const engs = engineers(s)
          if (engs.length === 0) return 'end'
          const score = (a.memory.path === 'fixit' ? 1 : 0) + Number(a.memory.culture ?? 0) + (s.debt < 40 ? 1 : 0) - (s.engFocus === 'ship' ? 1 : 0)
          if (score >= 2) {
            finish(a)
            bumpAll(s.team, 8)
            s.reputation = pctClamp(s.reputation + 3)
            s.debt = pctClamp(s.debt - 5)
            s.flags.departures = 0
            const author = [...engs].sort((x, y) => y.monthsIn - x.monthsIn)[0]
            return {
              from: author.name, role: jobTitle(s, author), tone: 'good',
              subject: 'I stopped answering recruiters',
              body: `${firstName(author)} wrote an internal post that someone leaked to the public blog with permission: "Why I stopped answering recruiters." It is mostly about being allowed to finish things.\n\nTwo engineers have referred friends this month. Morale is up across the company, and the codebase is quietly getting better without anyone being told to fix it.`,
            }
          }
          const names = [...engs].sort((x, y) => x.morale - y.morale).slice(0, 3).map((x) => firstName(x))
          const sender = headOf(s, 'eng') ?? engs[0]
          return {
            from: sender.name, role: jobTitle(s, sender), tone: 'bad',
            subject: 'A letter from engineering',
            body: `"I've been asked to pass this on, and for what it's worth I agree with it."\n\nThe letter is signed by ${names.join(', ')}${engs.length > 3 ? ' and others' : ''}. It is polite and specific: no Friday deploys, one day a week for paying down tech debt (now ${Math.round(s.debt)}), and pay for night pages.\n\nThe last line: "We want to build this company. We would like to still be able to in a year."`,
            params: { id: sender.id },
            choices: [
              { id: 'accept', label: 'Agree to all three', hint: 'Half your roadmap for 2 months and a monthly on-call cost. -12 tech debt and a big morale lift.' },
              { id: 'partial', label: 'On-call pay now, the rest "soon"', hint: 'A monthly cost per engineer. A small lift; the letter stays pinned.' },
              { id: 'refuse', label: '"This is a startup"', hint: 'Free. Your least happy engineers will take you at your word and find another one.' },
            ],
          }
        },
        resolve(s, a, c) {
          finish(a)
          const engs = engineers(s)
          if (c === 'accept') {
            mod(s, 'diverted', 'Paying down tech debt', 2)
            s.extraOverhead += 400 * engs.length
            s.debt = pctClamp(s.debt - 12)
            bumpAll(engs, 12)
            return 'You signed the letter yourself and pinned it in the channel. The Friday deploy button now shows a picture of a beach.'
          }
          if (c === 'partial') {
            s.extraOverhead += 400 * engs.length
            bumpAll(engs, 4)
            return 'On-call pay starts this month. The other two items have a ticket each, assigned to you.'
          }
          bumpAll(engs, -8)
          s.reputation = pctClamp(s.reputation - 3)
          const leavers = [...engs].filter((x) => x.trait !== 'loyal').sort((x, y) => x.morale - y.morale).slice(0, Math.min(2, engs.length - 1))
          leavers.forEach((x) => depart(s, x))
          if (leavers.length === 0) return 'Nobody quit. Nobody stayed late either.'
          return `${leavers.map((x) => x.name).join(' and ')} resigned within the month. The exit interviews were short: "You told us what kind of company this is."`
        },
      },
    ],
  },
]

// ---------- wiring ----------

const eventId = (arc: Arc, step: number) => `story_${arc.id}_${step}`

/** One inbox event per decision step, so the normal dialog and resolveChoice handle storylines. */
export const STORYLINE_EVENTS: EventDef[] = ARCS.flatMap((arc) =>
  arc.steps.flatMap((step, i): EventDef[] => {
    const resolve = step.resolve
    if (!resolve) return []
    return [{
      id: eventId(arc, i),
      weight: () => 0,
      fire: () => {},
      resolve(s, choice, p) {
        const a = (s.storylines ?? []).find((x) => x.id === arc.id)
        if (!a) return 'That story is over.'
        return resolve(s, a, choice, p)
      },
    }]
  }),
)

function startArc(s: GameState, arc: Arc, delay = intBetween(s, arc.start[0], arc.start[1])): StorylineState {
  return { id: arc.id, step: 0, nextMonth: s.month + delay, memory: {} }
}

function drawArcs(s: GameState): StorylineState[] {
  const pool = [...ARCS]
  const out: StorylineState[] = []
  while (out.length < ARCS_PER_RUN && pool.length > 0) {
    const arc = pool.splice(Math.floor(rand(s) * pool.length), 1)[0]
    // Keep the openings a few months apart.
    const last = out[out.length - 1]
    const a = startArc(s, arc)
    if (last && Math.abs(a.nextMonth - last.nextMonth) < 4) a.nextMonth = last.nextMonth + 4
    out.push(a)
  }
  return out
}

/** Called once a month after random events are drawn: sends at most one storyline message. */
export function storylineTick(s: GameState) {
  if (s.ending) return
  if (!s.storylines) s.storylines = drawArcs(s)
  const due = s.storylines.filter((a) => a.step >= 0 && s.month >= a.nextMonth).sort((x, y) => x.nextMonth - y.nextMonth)
  for (const a of due) {
    const arc = ARCS.find((x) => x.id === a.id)
    const index = a.step
    const step = arc?.steps[index]
    if (!arc || !step) {
      a.step = -1
      continue
    }
    const out = step.fire(s, a)
    if (out === 'end') {
      a.step = -1
      continue
    }
    if (out === 'wait') {
      a.nextMonth = s.month + 1
      a.memory.waited = Number(a.memory.waited ?? 0) + 1
      if (Number(a.memory.waited) > MAX_WAIT) {
        // This story never found its moment. If it had not begun, try a different one.
        a.step = -1
        const unused = ARCS.filter((x) => !s.storylines!.some((y) => y.id === x.id))
        if (index === 0 && unused.length > 0) s.storylines.push(startArc(s, pick(s, unused), 2))
      }
      continue
    }
    if (step.resolve && out.choices?.length) {
      a.nextMonth = WAITING
      addMessage(s, { ...out, eventId: eventId(arc, index), params: { ...out.params, arc: arc.id } })
    } else {
      addMessage(s, out)
    }
    return
  }
}
