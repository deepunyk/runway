import { CUSTOMER_NAMES, ensureEcosystem, recordCustomerWin } from './ecosystem.ts'
import { effectiveSkill, skillMultiplier, vcAllowed } from './skills.ts'
import { outageMultiplier } from './layoutEffects.ts'
import { INVESTORS, ROLE_LABEL, SEGMENTS, STAGES, TOP_VC } from './data.ts'
import {
  addMessage, addMod, burn, endGame, growthRate, logDecision, mrr, runwayMonths,
  supportCapacity, supportLoad, totalCustomers, valuation,
} from './core.ts'
import { rivalEvent } from './rival.ts'
import { scenarioEffects, scenarioOf } from './scenarios.ts'
import { money } from './format.ts'
import { between, chance, clamp, pick, rand } from './rng.ts'
import { CITIES, forgetEmployee, hq, upgradeHq } from './offices.ts'
import { POLICY_EVENT, policyMult } from './policies.ts'
import { STORYLINE_EVENTS } from './storylines.ts'
import { PEOPLE_EVENTS } from './people.ts'
import type { Employee, GameState } from './types.ts'

type Params = Record<string, string | number>

export interface EventDef {
  id: string
  /** Fires at most once per run. */
  once?: boolean
  /** Minimum months between two firings. */
  cooldown?: number
  /** 0 means not eligible right now. */
  weight(s: GameState): number
  fire(s: GameState): void
  resolve?(s: GameState, choice: string, p: Params): string
}

const CLIENTS = CUSTOMER_NAMES

const emp = (s: GameState, id: string | number) => s.team.find((e) => e.id === id)
const removeEmp = (s: GameState, id: string | number) => {
  s.team = s.team.filter((e) => e.id !== id)
  forgetEmployee(s, String(id))
}
const engineers = (s: GameState) => s.team.filter((e) => e.role === 'eng')
const bump = (e: Employee | undefined, d: number) => {
  if (e) e.morale = clamp(e.morale + d, 0, 100)
}

const DECK: EventDef[] = [
  {
    id: 'custom_feature',
    cooldown: 12,
    weight: (s) => (s.month >= 4 && s.product >= 25 ? 1 : 0),
    fire(s) {
      const client = pick(s, CLIENTS)
      const amount = Math.round(between(s, 1_500, 3_500) / 100) * 100
      addMessage(s, {
        from: `${client}`, role: 'VP Operations', tone: 'info',
        subject: `${money(amount)}/mo contract — if you build our integration`,
        body: `We'll sign a contract at ${money(amount)} a month, but only if you build a custom integration with our in-house ERP. Your engineers think it will eat about two months of roadmap, and someone will have to maintain it forever.`,
        eventId: 'custom_feature', params: { client, amount },
        choices: [
          { id: 'build', label: 'Build it', hint: `+${money(amount)} MRR, +15 tech debt now and a little more every month, roadmap at half speed for 2 months` },
          { id: 'decline', label: 'Politely decline', hint: 'Stay focused on the core product' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'build') {
        recordCustomerWin(s, s.targetSegment, String(p.client))
        s.contractMrr += Number(p.amount)
        s.debt = clamp(s.debt + 15, 0, 100)
        s.flags.integrations = (s.flags.integrations ?? 0) + 1
        addMod(s, 'diverted', 'Custom integration work', 2)
        return `Signed. ${p.client} is now your biggest contract. Your engineers have started calling the integration module "the swamp".`
      }
      s.reputation = clamp(s.reputation + 1, 0, 100)
      return `${p.client} went with a consultancy. Your roadmap stays yours.`
    },
  },
  {
    id: 'poach',
    cooldown: 6,
    weight: (s) => (!s.rivalPlan && s.competitor.funded && s.month >= 6 && s.team.some((e) => e.skill > 1 && e.trait !== 'loyal') ? 1.1 : 0),
    fire(s) {
      const targets = s.team.filter((e) => e.skill > 1 && e.trait !== 'loyal').sort((a, b) => b.skill - a.skill)
      const e = targets[0]
      const offer = Math.round((e.salary * 1.35) / 100) * 100
      addMessage(s, {
        from: e.name, role: ROLE_LABEL[e.role], tone: 'warning',
        subject: `${s.competitor.name} offered me ${money(offer)}/mo`,
        body: `Hey, wanted to be upfront: ${s.competitor.name} made me an offer at ${money(offer)} a month. I like it here, but that's a lot more than I'm making. Can we talk?`,
        eventId: 'poach', params: { id: e.id, offer },
        choices: [
          { id: 'match', label: `Counter at ${money(Math.round(offer * 0.95))}/mo`, hint: 'Keeps them, raises your burn, boosts their morale' },
          { id: 'talk', label: 'Talk about the mission', hint: `Free. Works if their morale is high (now ${Math.round(e.morale)})` },
          { id: 'let_go', label: 'Wish them well', hint: 'They leave, and your rival gets stronger' },
        ],
      })
    },
    resolve(s, c, p) {
      const e = emp(s, p.id)
      if (!e) return 'They had already left.'
      if (c === 'match') {
        e.salary = Math.round(Number(p.offer) * 0.95)
        bump(e, 15)
        return `${e.name} stays, at a higher salary. Others may hear about it.`
      }
      if (c === 'talk' && chance(s, e.morale / 110)) {
        bump(e, 5)
        return `${e.name} turned the offer down. "I want to see this through."`
      }
      removeEmp(s, e.id)
      s.competitor.strength = clamp(s.competitor.strength + 4, 0, 100)
      return `${e.name} joined ${s.competitor.name}.`
    },
  },
  {
    id: 'outage',
    cooldown: 4,
    // Server rooms next to engineering cut outage risk; move-fast policy raises it.
    weight: (s) => (s.debt > 35 && totalCustomers(s) > 0 ? ((s.debt - 30) / 40) * outageMultiplier(s) * policyMult(s, 'outage') : 0),
    fire(s) {
      addMessage(s, {
        from: 'PagerBot', role: 'On-call alerts', tone: 'bad',
        subject: 'SEV-1: production is down',
        body: `The app has been down for 3 hours. ${totalCustomers(s)} customers are affected and your support inbox is on fire. The root cause is a tangle of quick fixes from the last few months.`,
        eventId: 'outage',
        choices: [
          { id: 'fix', label: 'Stop and fix the root cause', hint: '-5 product progress, -10 tech debt, small reputation hit' },
          { id: 'patch', label: 'Hotfix and move on', hint: '+5 tech debt, bigger reputation hit, extra churn for 2 months' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'fix') {
        s.product = clamp(s.product - 5, 0, 100)
        s.debt = clamp(s.debt - 10, 0, 100)
        s.reputation = clamp(s.reputation - 2, 0, 100)
        return 'A painful week, but the post-mortem fixed the underlying problem.'
      }
      s.debt = clamp(s.debt + 5, 0, 100)
      s.reputation = clamp(s.reputation - 6, 0, 100)
      addMod(s, 'outage_fallout', 'Outage fallout (extra churn)', 2)
      return 'Back up in an hour. Nobody is sure why it works now.'
    },
  },
  {
    id: 'launch',
    cooldown: 5,
    weight: (s) => (!s.flags.launched && s.product >= 25 && s.month >= 3 ? 1.3 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Jess (friend in marketing)', role: 'Advisor', tone: 'info',
        subject: 'Launch on Hacker Digest this week?',
        body: `Your launch post is ready. A good launch can bring a flood of signups and investor attention. A bad one gets you roasted in public, and the internet doesn't forget. Your product is at ${Math.round(s.product)}% and tech debt is ${Math.round(s.debt)}.`,
        eventId: 'launch',
        choices: [
          { id: 'launch', label: 'Launch now', hint: 'Works best with product above 45 and tech debt below 50' },
          { id: 'wait', label: 'Wait until it’s better', hint: 'You can launch later' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'wait') return 'Launch postponed.'
      s.flags.launched = s.month
      if (s.product >= 45 && s.debt < 50) {
        addMod(s, 'launch_boost', 'Launch buzz (more leads)', 2)
        s.reputation = clamp(s.reputation + 12, 0, 100)
        s.interest = clamp(s.interest + 8, 0, 100)
        return 'Front page for 14 hours. Signups are pouring in and two investors DMed you.'
      }
      if (s.product >= 30) {
        addMod(s, 'launch_boost', 'Launch buzz (more leads)', 1)
        s.reputation = clamp(s.reputation + 3, 0, 100)
        return 'A decent launch: some signups, some useful criticism.'
      }
      s.reputation = clamp(s.reputation - 8, 0, 100)
      return 'Top comment: "This is a spreadsheet with extra steps." It got 900 upvotes.'
    },
  },
  {
    id: 'burnout',
    cooldown: 5,
    // Policy hook: wellbeing makes burnout rarer.
    weight: (s) => (engineers(s).length > 0 && ((s.flags.shipStreak ?? 0) >= 2 || s.debt > 60) ? 1.2 * (1 - effectiveSkill(s, 'stamina') * 0.06) * policyMult(s, 'burnout') : 0),
    fire(s) {
      const e = [...engineers(s)].sort((a, b) => (a.trait === 'hustler' ? -1 : 0) - (b.trait === 'hustler' ? -1 : 0) || a.morale - b.morale)[0]
      addMessage(s, {
        from: e.name, role: 'Engineer', tone: 'warning',
        subject: 'I’m running on empty',
        body: `I've been pushing hard for months: shipping, firefighting, on-call. I need a break before I make a serious mistake.`,
        eventId: 'burnout', params: { id: e.id },
        choices: [
          { id: 'rest', label: 'Give them two weeks off', hint: 'Their output drops this month, morale recovers' },
          { id: 'push', label: 'Ask them to push through', hint: 'Their morale drops sharply, the team notices' },
        ],
      })
    },
    resolve(s, c, p) {
      const e = emp(s, p.id)
      if (!e) return 'They had already left.'
      if (c === 'rest') {
        addMod(s, `rest_${e.id}`, `${e.name} on leave`, 1)
        bump(e, 25)
        return `${e.name} is off hiking somewhere without signal.`
      }
      bump(e, -18)
      engineers(s).forEach((x) => bump(x, -5))
      return 'They keep going. The team noticed how you handled it.'
    },
  },
  {
    id: 'angel',
    once: true,
    // Early in the garage: counted from the move out of the bedroom (garageSince), not from month one.
    weight: (s) => (s.stage === 'garage' && s.month - (s.flags.garageSince ?? 0) >= 1 && s.month - (s.flags.garageSince ?? 0) <= 9 ? 1.5 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Orin Bellweather', role: 'Angel investor', tone: 'good',
        subject: 'Want $150k?',
        body: `Loved our chat last week. I can wire $150k today for 10% of the company. No board seat, no fuss.`,
        eventId: 'angel',
        choices: [
          { id: 'accept', label: 'Take the money', hint: '+$150k cash, you give up 10%' },
          { id: 'decline', label: 'Decline', hint: 'Keep your equity' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'accept') {
        s.flags.angelRaised = 1
        s.cash += 150_000
        s.founderEquity *= 0.9
        s.interest = clamp(s.interest + 5, 0, 100)
        return 'Wire received. Orin already wants weekly updates.'
      }
      return 'Orin says the door stays open. It probably doesn’t.'
    },
  },
  {
    id: 'ai_hype',
    once: true,
    weight: (s) => (s.month >= 5 ? 0.8 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Your advisor', role: 'Board observer (self-appointed)', tone: 'info',
        subject: 'Every deck says "AI-native" now',
        body: 'Investors only want AI companies this year. Rename the product, put "agentic" on the homepage, done. Your engineers will hate it.',
        eventId: 'ai_hype',
        choices: [
          { id: 'rebrand', label: 'Rebrand as AI-native', hint: 'Investor interest up for 8 months, engineer morale down' },
          { id: 'ignore', label: 'Stay honest', hint: 'Engineers appreciate it' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'rebrand') {
        addMod(s, 'ai_hype', 'AI-native rebrand (investor interest)', 8)
        engineers(s).forEach((e) => bump(e, -6))
        s.reputation = clamp(s.reputation - 2, 0, 100)
        return 'The new homepage says "agentic" four times. Investors are suddenly returning your emails.'
      }
      engineers(s).forEach((e) => bump(e, 3))
      return 'You keep the homepage boring and accurate.'
    },
  },
  {
    id: 'rewrite',
    once: true,
    weight: (s) => (s.debt >= 50 && engineers(s).some((e) => e.seniority === 'senior') ? 1.5 : 0),
    fire(s) {
      const e = engineers(s).find((x) => x.seniority === 'senior')!
      addMessage(s, {
        from: e.name, role: 'Senior engineer', tone: 'info',
        subject: 'Proposal: rewrite the backend in Rust',
        body: 'The codebase is held together with tape. Give me three months to rewrite the core and we will never have these problems again. Probably.',
        eventId: 'rewrite', params: { id: e.id },
        choices: [
          { id: 'approve', label: 'Approve the rewrite', hint: 'No new features for 3 months, tech debt falls sharply, engineers love it' },
          { id: 'decline', label: 'Refactor incrementally instead', hint: `${e.name} will be disappointed` },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'approve') {
        addMod(s, 'rewrite', 'Backend rewrite (no new features)', 3)
        engineers(s).forEach((e) => bump(e, 8))
        return 'The rewrite begins. The roadmap is frozen until it is done.'
      }
      bump(emp(s, p.id), -15)
      return 'You chose incremental refactoring. The proposal doc gets archived with a sad emoji.'
    },
  },
  {
    id: 'price_war',
    cooldown: 10,
    weight: (s) => (!s.rivalPlan && s.competitor.funded && s.competitor.focus === s.targetSegment && s.month >= 8 ? 1 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Sales channel', role: 'Market intel', tone: 'warning',
        subject: `${s.competitor.name} cut prices by 40%`,
        body: `${s.competitor.name} just announced a 40% price cut and is emailing your customers directly. They are burning their VC money to take the ${SEGMENTS[s.competitor.focus].name.toLowerCase()} market.`,
        eventId: 'price_war',
        choices: [
          { id: 'match', label: 'Cut your price by 20%', hint: 'Halves their pressure for 6 months, lowers revenue per customer' },
          { id: 'hold', label: 'Hold your price', hint: 'Keeps revenue, more customers tempted to switch for 4 months' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'match') {
        const seg = s.competitor.focus
        s.prices[seg] = Math.round(s.prices[seg] * 0.8)
        addMod(s, 'matched_price', 'Matched rival price cut', 6)
        return `New ${SEGMENTS[seg].short} price: ${money(s.prices[seg])}/mo. Customers stay put.`
      }
      addMod(s, 'price_war', 'Price war (rival pressure up)', 4)
      return 'You hold the line and lean on quality.'
    },
  },
  {
    id: 'churn_threat',
    cooldown: 6,
    weight: (s) => (totalCustomers(s) >= 8 ? 0.9 : 0),
    fire(s) {
      const client = pick(s, CLIENTS)
      addMessage(s, {
        from: client, role: 'Head of IT', tone: 'warning',
        subject: 'We are evaluating alternatives',
        body: 'Three bugs we reported two months ago are still open. Fix them this month or we will start a migration.',
        eventId: 'churn_threat', params: { client },
        choices: [
          { id: 'fix', label: 'Drop everything and fix them', hint: 'Roadmap at half speed this month, -4 tech debt' },
          { id: 'discount', label: `Offer a discount`, hint: `Costs about ${money(s.prices[s.targetSegment] * 3)} cash` },
          { id: 'let_go', label: 'Let them go', hint: 'Lose a customer and some reputation' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'fix') {
        addMod(s, 'diverted', 'Firefighting customer bugs', 1)
        s.debt = clamp(s.debt - 4, 0, 100)
        s.reputation = clamp(s.reputation + 2, 0, 100)
        return `Bugs fixed. ${p.client} is happy, for now.`
      }
      if (c === 'discount') {
        s.cash -= s.prices[s.targetSegment] * 3
        return `${p.client} accepted three free months. The bugs are still there.`
      }
      const seg = s.segments[s.targetSegment].customers > 0 ? s.targetSegment : (['smb', 'mid', 'ent'] as const).find((x) => s.segments[x].customers > 0)!
      s.segments[seg].customers = Math.max(0, s.segments[seg].customers - 1)
      s.reputation = clamp(s.reputation - 2, 0, 100)
      return `${p.client} left, and wrote about it on professional network.`
    },
  },
  {
    id: 'conference',
    cooldown: 8,
    weight: (s) => (s.month >= 4 && s.cash > 90_000 ? 0.7 : 0),
    fire(s) {
      addMessage(s, {
        from: 'ScaleConf', role: 'Event sales', tone: 'info',
        subject: 'Last booth at ScaleConf: $25k',
        body: 'Ten thousand SaaS buyers in one hall. A last-minute booth just opened up. Mid-market and enterprise buyers love an in-person demo.',
        eventId: 'conference',
        choices: [
          { id: 'book', label: 'Book the booth ($25k)', hint: 'A burst of leads next month, larger for mid-market and enterprise' },
          { id: 'skip', label: 'Skip it', hint: 'Save the cash' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'book') {
        s.cash -= 25_000
        addMod(s, 'conference', 'Conference leads', 1)
        return 'Booth booked. Order the branded socks.'
      }
      return 'Skipped. Your professional network feed will be full of booth selfies.'
    },
  },
  {
    id: 'office',
    once: true,
    weight: (s) => (hq(s).garage && s.team.length >= 4 ? 2 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Office manager (you)', role: 'Facilities', tone: 'info',
        subject: 'The garage is full',
        body: 'The garage is packed and someone is working from the lawn chair. There is a proper office downtown with space for several rooms. Moving costs $20k plus rent.',
        eventId: 'office',
        choices: [
          { id: 'move', label: 'Move downtown ($20k + rent)', hint: 'Much more floor space for rooms, morale +12 for everyone, better candidates' },
          { id: 'stay', label: 'Stay in the garage', hint: 'No cost. You can move later from the Offices menu, and you will when you raise a seed round.' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'move') {
        if (!upgradeHq(s)) return 'Not enough cash for the move right now.'
        s.team.forEach((e) => bump(e, 12))
        return 'New office downtown, exposed brick, and plenty of empty floor to build on.'
      }
      return 'You bought noise-cancelling headphones for everyone instead.'
    },
  },
  {
    id: 'equity_ask',
    once: true,
    weight: (s) => (s.month >= 8 && s.flags.firstHire !== undefined && emp(s, `e${s.flags.firstHire}`) ? 1 : 0),
    fire(s) {
      const e = emp(s, `e${s.flags.firstHire}`)!
      addMessage(s, {
        from: e.name, role: 'Your first employee', tone: 'info',
        subject: 'Can we talk about equity?',
        body: 'I joined when it was just you and a laptop. I see new hires with similar grants, and it doesn’t feel right.',
        eventId: 'equity_ask', params: { id: e.id },
        choices: [
          { id: 'grant', label: 'Grant 2% more', hint: 'You give up 2% equity, big morale boost' },
          { id: 'bonus', label: 'Pay a $15k bonus', hint: 'Some goodwill, costs cash' },
          { id: 'refuse', label: 'Say no', hint: 'Morale hit for your most loyal person' },
        ],
      })
    },
    resolve(s, c, p) {
      const e = emp(s, p.id)
      if (!e) return 'They had already left.'
      if (c === 'grant') {
        s.founderEquity -= 2
        bump(e, 22)
        return `${e.name} is all in.`
      }
      if (c === 'bonus') {
        s.cash -= 15_000
        bump(e, 8)
        return `${e.name} appreciates it, mostly.`
      }
      bump(e, -25)
      return `${e.name} went quiet in standups.`
    },
  },
  {
    id: 'recession',
    once: true,
    weight: (s) => (s.month >= 12 && s.economy !== 'downturn' ? 0.35 : 0),
    fire(s) {
      s.economy = 'downturn'
      logDecision(s, 'The market turned: funding downturn')
      addMessage(s, {
        from: 'Venture Ledger', role: 'News', tone: 'bad',
        subject: 'Funding winter: VCs pull back',
        body: 'Rates are up and investors want efficiency, not growth at all costs. Expect fundraising to be harder and slower from now on. Runway matters more than ever.',
      })
    },
  },
  {
    id: 'acquisition',
    cooldown: 8,
    weight: (s) => (s.month >= 14 && mrr(s) >= 12_000 ? 0.6 : 0),
    fire(s) {
      ensureEcosystem(s)
      const buyer = pick(s, s.ecosystem!.companies.filter(c => c.tier === 'giant' && c.status === 'active')).name
      const offer = Math.round(Math.max(valuation(s) * between(s, 0.8, 1.3), mrr(s) * 12 * 3) / 10_000) * 10_000
      addMessage(s, {
        from: buyer, role: 'Corporate development', tone: 'good',
        subject: `Offer to acquire ${s.companyName}`,
        body: `${buyer} would like to acquire ${s.companyName} for ${money(offer)}. Your stake would be worth ${money(offer * s.founderEquity / 100)}. This ends your run.`,
        eventId: 'acquisition', params: { buyer, offer },
        choices: [
          { id: 'accept', label: `Sell for ${money(offer)}`, hint: 'Ends the run now' },
          { id: 'decline', label: 'Not for sale', hint: 'Keep building' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'accept') {
        endGame(s, 'acquired', Number(p.offer))
        s.ending!.buyer = String(p.buyer)
        s.ending!.summary = `${s.companyName} was acquired by ${p.buyer} for ${money(Number(p.offer))}.`
        return `Sold to ${p.buyer}.`
      }
      s.interest = clamp(s.interest + 3, 0, 100)
      return 'You said no. Investors hear about it and like the confidence.'
    },
  },
  {
    id: 'acquihire',
    cooldown: 8,
    weight: (s) => (s.month >= 10 && mrr(s) < 6_000 && runwayMonths(s) < 6 && engineers(s).length >= 2 ? 1 : 0),
    fire(s) {
      ensureEcosystem(s)
      const buyer = pick(s, s.ecosystem!.companies.filter(c => c.tier === 'giant' && c.status === 'active')).name
      const offer = engineers(s).length * 300_000
      addMessage(s, {
        from: buyer, role: 'Talent acquisition', tone: 'info',
        subject: 'We’d love to bring your team on board',
        body: `${buyer} will pay ${money(offer)} to hire your team. The product would be shut down. This ends your run.`,
        eventId: 'acquihire', params: { buyer, offer },
        choices: [
          { id: 'accept', label: 'Accept the acqui-hire', hint: 'Ends the run now' },
          { id: 'decline', label: 'Keep fighting', hint: 'Back to work' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'accept') {
        endGame(s, 'acquihire', Number(p.offer))
        return `The team joins ${p.buyer}.`
      }
      return 'You keep fighting.'
    },
  },
  {
    id: 'soc2',
    cooldown: 6,
    // Security and compliance companies are asked early, whoever they sell to.
    weight: (s) => (s.flags.soc2 ? 0 : s.scenarioApplied && scenarioOf(s)?.needsSoc2 !== undefined && s.month >= 3 ? 2 : s.month >= 6 && (s.targetSegment === 'ent' || s.targetSegment === 'mid') ? 1.2 : 0),
    fire(s) {
      addMessage(s, {
        from: 'A large prospect', role: 'Procurement', tone: 'info',
        subject: 'Security questionnaire (312 questions) and SOC 2?',
        body: 'Before we can proceed, please complete the attached questionnaire and share your SOC 2 report. Enterprise deals stall without one.',
        eventId: 'soc2',
        choices: [
          { id: 'do', label: 'Get SOC 2 ($35k)', hint: 'Enterprise deals become much easier, permanently; you are distracted this month' },
          { id: 'skip', label: 'Not yet', hint: 'Enterprise conversion stays lower' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'do') {
        s.cash -= 35_000
        s.flags.soc2 = 1
        addMod(s, 'founder_distracted', 'Audit prep (founder distracted)', 1)
        return 'Auditors booked. You now know more about password rotation policies than you wanted to.'
      }
      return 'The questionnaire sits in your downloads folder.'
    },
  },
  {
    id: 'support_flood',
    cooldown: 3,
    weight: (s) => (supportLoad(s) > supportCapacity(s) * 1.1 ? 1.5 : 0),
    fire(s) {
      addMessage(s, {
        from: 'Support inbox', role: 'Helpdesk', tone: 'warning',
        subject: '140 open tickets and climbing',
        body: 'Customers are waiting days for replies. Slow support makes customers leave.',
        eventId: 'support_flood',
        choices: [
          { id: 'contractor', label: 'Hire a contractor ($12k for 3 months)', hint: 'More support capacity for 3 months' },
          { id: 'founder', label: 'Answer tickets yourself', hint: 'Your output halves this month' },
          { id: 'ignore', label: 'Ignore it', hint: 'Reputation falls' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'contractor') {
        s.cash -= 12_000
        addMod(s, 'support_contractor', 'Support contractor', 3)
        return 'Contractor onboarded. Response times recover.'
      }
      if (c === 'founder') {
        addMod(s, 'founder_distracted', 'Answering tickets', 1)
        addMod(s, 'founder_support', 'Founder doing support', 1)
        return 'You spend the month in the helpdesk. You learn a lot about your product.'
      }
      s.reputation = clamp(s.reputation - 4, 0, 100)
      return 'The queue keeps growing.'
    },
  },
  {
    id: 'happy_tweet',
    cooldown: 5,
    weight: (s) => (s.reputation >= 55 && totalCustomers(s) >= 5 ? 0.6 : 0),
    fire(s) {
      addMod(s, 'viral', 'Viral post (more leads)', 1)
      addMessage(s, {
        from: 'Social', role: 'Mentions', tone: 'good',
        subject: 'A customer’s post about you went viral',
        body: `"${s.companyName} saved our team 10 hours a week." 2,000 reposts and counting. Expect extra leads next month.`,
      })
    },
  },
  {
    id: 'investor_coffee',
    cooldown: 6,
    weight: (s) => (s.interest >= 30 && s.month >= 4 && mrr(s) >= STAGES[s.stage].gateMrr ? 0.8 : 0),
    fire(s) {
      addMessage(s, {
        from: TOP_VC, role: 'Partner', tone: 'good',
        subject: 'Coffee next week?',
        body: 'We have been hearing good things. Would love to learn more, no pitch deck needed.',
        eventId: 'investor_coffee',
        choices: [
          { id: 'go', label: 'Go for coffee', hint: 'Big jump in fundraising progress' },
          { id: 'later', label: 'Not now', hint: 'Stay heads-down' },
        ],
      })
    },
    resolve(s, c) {
      if (c === 'go') {
        s.raiseProgress = clamp(s.raiseProgress + 30, 0, 100)
        s.interest = clamp(s.interest + 3, 0, 100)
        return 'Two hours and three oat lattes later, they want to see a deck.'
      }
      return 'You stay heads-down.'
    },
  },
  {
    id: 'oversold',
    cooldown: 9,
    weight: (s) => (s.team.some((e) => e.role === 'sales') ? 0.8 : 0),
    fire(s) {
      const e = s.team.find((x) => x.role === 'sales')!
      const amount = Math.round(between(s, 800, 1_800) / 100) * 100
      addMessage(s, {
        from: e.name, role: 'Account exec', tone: 'warning',
        subject: 'So… I may have promised a feature',
        body: `I closed a ${money(amount)}/mo deal, but I told them we have SSO with custom roles. We don't. They start next month.`,
        eventId: 'oversold', params: { id: e.id, amount },
        choices: [
          { id: 'build', label: 'Rush it out', hint: `+${money(amount)} MRR, +8 tech debt` },
          { id: 'walk_back', label: 'Walk it back with the customer', hint: 'Lose the deal, sales morale drops' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'build') {
        recordCustomerWin(s, s.targetSegment, String(p.client))
        s.contractMrr += Number(p.amount)
        s.debt = clamp(s.debt + 8, 0, 100)
        return 'Shipped in nine days. Don’t look at the code.'
      }
      bump(emp(s, p.id), -10)
      s.reputation = clamp(s.reputation + 1, 0, 100)
      return 'Awkward call, honest company.'
    },
  },
]

/** Events triggered by the simulation rather than drawn at random. */
const SYSTEM: EventDef[] = [
  rivalEvent,
  {
    id: 'term_sheet',
    weight: () => 0,
    fire(s) {
      const st = STAGES[s.stage]
      const g = growthRate(s, 3)
      const econ = s.economy === 'boom' ? 1.2 : s.economy === 'downturn' ? 0.75 : 1
      const arr = mrr(s) * 12
      if (!st.next) {
        // Growth stage: the next step is going public.
        const value = Math.round((valuation(s) * 1.3 * econ) / 1_000_000) * 1_000_000
        addMessage(s, {
          from: INVESTORS.growth[0], role: 'Investment bank', tone: 'good',
          subject: 'Ready to take you public',
          body: `The bankers think ${s.companyName} can list at about ${money(value)}. Your stake would be worth ${money(value * s.founderEquity / 100)}. Going public ends this chapter of your career on a high.`,
          eventId: 'term_sheet', params: { ipo: value },
          choices: [
            { id: 'ipo', label: `Go public at ${money(value)}`, hint: 'Ring the bell. This company is done; your career goes on.' },
            { id: 'decline', label: 'Not yet', hint: 'Keep growing privately' },
          ],
        })
        return
      }
      if (!vcAllowed(s)) return
      const minPre = s.stage === 'garage' ? 2_500_000 : arr * 8
      const pre = Math.round(Math.max(minPre, arr * clamp(8 + g * 100, 6, 30)) * (0.7 + s.interest / 150) * econ * CITIES[s.homeCity].valuation * (0.85 + skillMultiplier(s, 'fundraising') * 0.15) / 50_000) * 50_000
      // Smaller cheques make hiring compete with runway; board plans reward timely revenue growth.
      const aRaise = Math.round((s.stage === 'garage' ? clamp(pre * 0.16, 475_000, 4_000_000) : pre * 0.18) * CITIES[s.homeCity].roundSize * (0.8 + skillMultiplier(s, 'fundraising') * 0.2) / 50_000) * 50_000
      const bPre = Math.round(pre * 0.8 / 50_000) * 50_000
      const bRaise = Math.round(Math.max(300_000 * CITIES[s.homeCity].roundSize, aRaise * 0.55) / 50_000) * 50_000
      const target = STAGES[st.next].gateMrr
      const [topName, friendlyName] = INVESTORS[s.stage]
      const dil = (raise: number, p: number) => `${Math.round((raise / (p + raise)) * 100)}%`
      addMessage(s, {
        from: 'Term sheets', role: st.nextRaise, tone: 'good',
        subject: `You have two ${st.nextRaise} term sheets`,
        body: `${topName} offers ${money(aRaise)} at a ${money(pre)} pre-money valuation (you give up ${dil(aRaise, pre)}). They take a board seat and expect ${money(target)} MRR within 16 months.\n\n${friendlyName} offers ${money(bRaise)} at ${money(bPre)} pre-money (${dil(bRaise, bPre)}). They are patient: ${money(target)} MRR within 22 months.`,
        eventId: 'term_sheet', params: { aRaise, aPre: pre, bRaise, bPre, target, top: topName, friendly: friendlyName },
        choices: [
          { id: 'a', label: `${topName}: ${money(aRaise)}`, hint: 'More money, an aggressive board' },
          { id: 'b', label: `${friendlyName}: ${money(bRaise)}`, hint: 'Less money, a patient board' },
          { id: 'decline', label: 'Decline both', hint: 'Stay as you are. Investors cool off.' },
        ],
      })
    },
    resolve(s, c, p) {
      s.raiseProgress = 0
      if (c === 'decline') {
        s.interest = clamp(s.interest - 10, 0, 100)
        return 'You walked away. Bold.'
      }
      if (c === 'ipo') {
        logDecision(s, 'Took the company public')
        endGame(s, 'ipo', Number(p.ipo))
        return 'You rang the bell.'
      }
      const next = STAGES[s.stage].next!
      const top = c === 'a'
      const raise = Number(top ? p.aRaise : p.bRaise)
      const pre = Number(top ? p.aPre : p.bPre)
      const investor = String(top ? p.top : p.friendly)
      s.raised ??= s.seedRound ? [{ stage: s.seedRound.stage ?? s.stage, investor: s.seedRound.investor, amount: s.seedRound.raised }] : []
      s.raised.push({ stage: next, investor, amount: raise })
      s.cash += raise
      s.founderEquity *= pre / (pre + raise)
      s.stage = next
      s.boardConfidence = Math.max(65, s.boardConfidence)
      if (hq(s).garage) upgradeHq(s, true)
      s.seedRound = {
        stage: next,
        investor,
        raised: raise,
        postMoney: pre + raise,
        targetMrr: Number(p.target),
        deadline: s.month + (top ? 16 : 22),
        pressure: top ? 1.2 : 0.65,
        startMonth: s.month,
        startMrr: mrr(s),
      }
      return `Closed ${money(raise)} from ${investor}. Chapter ${STAGES[next].chapter} begins: ${STAGES[next].goal}`
    },
  },
  {
    id: 'bridge',
    weight: () => 0,
    fire(s) {
      const amount = Math.round(Math.max(100_000, burn(s) * 4) / 10_000) * 10_000
      addMessage(s, {
        from: 'Your angels', role: 'Emergency', tone: 'bad',
        subject: 'You can’t make payroll',
        body: `The bank account is negative. Your existing investors will offer a bridge of ${money(amount)}, on tough terms: 15% of the company. Otherwise, it's over.`,
        eventId: 'bridge', params: { amount },
        choices: [
          { id: 'take', label: `Take the bridge (${money(amount)})`, hint: 'You give up 15%. This only works once.' },
          { id: 'shutdown', label: 'Shut down', hint: 'Ends the run' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'take') {
        s.flags.bridge = 1
        s.cash += Number(p.amount)
        s.founderEquity *= 0.85
        s.team.forEach((e) => bump(e, -10))
        return 'Payroll made, barely. Everyone knows how close it was.'
      }
      endGame(s, 'bankrupt')
      return 'You turned off the lights.'
    },
  },
  // Company policy offers at headcount milestones (fired by policyTick).
  POLICY_EVENT,
  // Decision steps of the storyline arcs; storylineTick sends them.
  ...STORYLINE_EVENTS,
  ...PEOPLE_EVENTS,
]

// ----- events for designed startups (startupDesign.ts): one per category that needs it -----
const category = (s: GameState) => (s.scenarioApplied ? s.design?.category : undefined)

const DESIGN_EVENTS: EventDef[] = [
  {
    id: 'gpu_bill',
    cooldown: 12,
    weight: (s) => (category(s) === 'ai' && totalCustomers(s) >= 15 ? 1 : 0),
    fire(s) {
      const bill = Math.max(3_000, Math.round((scenarioEffects(s).costs * 3) / 500) * 500)
      addMessage(s, {
        from: 'Cloud provider', role: 'Billing', tone: 'warning',
        subject: `Your compute bill: ${money(bill)} more than expected`,
        body: `A handful of customers found a way to run your most expensive model all day, and nobody was watching the meter. This month's GPU bill is ${money(bill)} over plan.\n\nYou can pay it, put your engineers on making every request cheaper, or cap how much each customer can use.`,
        eventId: 'gpu_bill', params: { bill },
        choices: [
          { id: 'pay', label: `Pay the bill (${money(bill)})`, hint: 'Costs cash now. Nothing else changes.' },
          ...(s.flags.computeTuned ? [] : [{ id: 'optimize', label: 'Pay half and cut compute use', hint: `${money(bill / 2)} now, roadmap at half speed for 2 months, compute costs 30% lower for good` }]),
          { id: 'cap', label: 'Cap heavy users', hint: 'Free, but extra churn for 2 months and a reputation hit' },
        ],
      })
    },
    resolve(s, c, p) {
      const bill = Number(p.bill)
      if (c === 'optimize') {
        s.cash -= bill / 2
        s.flags.computeTuned = 1
        addMod(s, 'diverted', 'Cutting compute costs', 2)
        return 'Your engineers add caching, smaller models and a usage dashboard. The provider waives half the bill as a one-off. Every customer now costs 30% less to serve.'
      }
      if (c === 'cap') {
        s.reputation = clamp(s.reputation - 3, 0, 100)
        addMod(s, 'outage_fallout', 'Usage caps (extra churn)', 2)
        return 'Usage limits go live overnight. The bill is fine. Your heaviest users are writing angry posts about "bait and switch".'
      }
      s.cash -= bill
      return 'You pay it and promise yourself you will set up billing alerts.'
    },
  },
  {
    id: 'security_audit',
    cooldown: 10,
    weight: (s) => (category(s) === 'security' && s.month >= 5 && totalCustomers(s) >= 5 ? 1 : 0),
    fire(s) {
      const client = pick(s, CLIENTS)
      const odds = s.flags.soc2 ? 80 : 45
      addMessage(s, {
        from: client, role: 'Chief Security Officer', tone: 'warning',
        subject: 'We are auditing our security vendors, starting with you',
        body: `${client} sells trust, and so do you. Their security team wants two weeks with your systems: penetration test, access review, the lot. Other customers are waiting to hear how it goes.`,
        eventId: 'security_audit', params: { client, odds },
        choices: [
          { id: 'prepare', label: 'Prepare properly ($15k)', hint: 'Outside testers first, then the audit. Reputation rises; you are distracted this month' },
          { id: 'wing', label: 'Let them in as you are', hint: `Free. About ${odds}% chance of passing${s.flags.soc2 ? ' (you have SOC 2)' : ' (better with SOC 2)'}; failing costs customers and reputation` },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'prepare') {
        s.cash -= 15_000
        s.reputation = clamp(s.reputation + 5, 0, 100)
        s.debt = clamp(s.debt - 3, 0, 100)
        addMod(s, 'founder_distracted', 'Audit prep (founder distracted)', 1)
        return `Clean report. ${p.client} forwards it to two other security teams with the note "this is what good looks like".`
      }
      if (chance(s, Number(p.odds) / 100)) {
        s.reputation = clamp(s.reputation + 2, 0, 100)
        return 'They found three minor issues and one embarrassing default password. You passed. Just.'
      }
      const seg = s.segments[s.targetSegment]
      const lost = Math.min(seg.customers, 1 + Math.floor(seg.customers * 0.05))
      seg.customers -= lost
      s.reputation = clamp(s.reputation - 6, 0, 100)
      return `They got into a staging database in an afternoon. ${p.client} put you on a remediation plan${lost > 0 ? ` and ${lost} customer${lost > 1 ? 's' : ''} left when word got around` : ''}.`
    },
  },
  {
    id: 'regulation',
    cooldown: 12,
    weight: (s) => (category(s) === 'hrfin' && s.month >= 6 && totalCustomers(s) >= 5 ? 1 : 0),
    fire(s) {
      const law = pick(s, ['a pay transparency law', 'new e-invoicing rules', 'a change to overtime reporting', 'stricter payroll data rules'])
      const cost = clamp(Math.round((10_000 + mrr(s) * 0.4) / 1_000) * 1_000, 10_000, 150_000)
      addMessage(s, {
        from: 'Your accountant', role: 'Compliance', tone: 'warning',
        subject: `New regulation: ${law}, in force next quarter`,
        body: `Regulators have announced ${law}. Every customer will need your product to handle it by the deadline, and they will all ask at once.\n\nYour engineers can build it, a specialist firm can build it for you, or you can wait and see who complains.`,
        eventId: 'regulation', params: { law, cost },
        choices: [
          { id: 'build', label: 'Build it in-house', hint: 'Roadmap at half speed for 2 months. Being ready early wins you reputation and 5% more demand' },
          { id: 'outsource', label: `Pay specialists (${money(cost)})`, hint: 'Costs cash, keeps your roadmap moving' },
          { id: 'ignore', label: 'Wait and see', hint: 'Free. Extra churn for 3 months and a reputation hit' },
        ],
      })
    },
    resolve(s, c, p) {
      if (c === 'build') {
        addMod(s, 'diverted', 'Regulation work', 2)
        s.reputation = clamp(s.reputation + 4, 0, 100)
        for (const id of ['smb', 'mid', 'ent'] as const) s.segments[id].demand *= 1.05
        return 'You ship support for the new rules three weeks before the deadline. Two competitors do not. Buyers notice.'
      }
      if (c === 'outsource') {
        s.cash -= Number(p.cost)
        return 'The specialists deliver a correct, joyless module on time. Customers never know there was a problem.'
      }
      s.reputation = clamp(s.reputation - 6, 0, 100)
      addMod(s, 'outage_fallout', 'Not ready for new rules (extra churn)', 3)
      return 'The deadline passes. Customers start exporting their data into spreadsheets, and some of them do not come back.'
    },
  },
]
DECK.push(...DESIGN_EVENTS)

const ALL = [...DECK, ...SYSTEM]

export function fireSystemEvent(s: GameState, id: 'term_sheet' | 'bridge' | 'acquisition' | 'acquihire') {
  ALL.find((e) => e.id === id)!.fire(s)
}

export function drawEvents(s: GameState) {
  const count = rand(s) < 0.75 ? 1 : 0
  const extra = rand(s) < 0.25 ? 1 : 0
  for (let i = 0; i < count + extra; i++) {
    const pool = DECK.map((e) => {
      const last = s.flags[`ev_${e.id}`]
      if (last !== undefined && (e.once || s.month - last < (e.cooldown ?? 6))) return { e, w: 0 }
      return { e, w: e.weight(s) }
    }).filter((x) => x.w > 0)
    const total = pool.reduce((n, x) => n + x.w, 0)
    if (total <= 0) return
    let r = rand(s) * total
    const chosen = pool.find((x) => (r -= x.w) <= 0) ?? pool[pool.length - 1]
    s.flags[`ev_${chosen.e.id}`] = s.month
    chosen.e.fire(s)
  }
}

export function resolveChoice(s: GameState, messageId: string, choiceId: string) {
  const msg = s.inbox.find((m) => m.id === messageId)
  if (!msg || !msg.eventId || msg.resolved) return
  const def = ALL.find((e) => e.id === msg.eventId)
  if (!def?.resolve) return
  const result = def.resolve(s, choiceId, msg.params ?? {})
  msg.resolved = choiceId
  msg.result = result
  msg.read = true
  const label = msg.choices?.find((c) => c.id === choiceId)?.label ?? choiceId
  logDecision(s, `${msg.subject} → ${label}`)
}

export function pendingDecisions(s: GameState) {
  return s.inbox.filter((m) => m.choices && !m.resolved)
}

