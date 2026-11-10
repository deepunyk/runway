import { baseSkills, creationCash, SKILLS, type Skills } from './skills.ts'
import { STAGES, STAGE_ORDER } from './data.ts'
import { mrr } from './core.ts'
import { newGame } from './sim.ts'
import type { CityId, Career, CompanyRecord, EndingId, GameState, StartupDesign } from './types.ts'

export const CAREER_VERSION = 2

export function newCareer(founderName: string, build: Skills = baseSkills(), avatar = 0): Career {
  const skills = { ...build }
  const cash = creationCash(skills)
  return {
    avatar: Math.max(0, Math.min(17, Math.floor(avatar))), skills, skillXP: Object.fromEntries(SKILLS.map(k => [k, 0])) as Skills, startingCash: cash,
    version: CAREER_VERSION,
    founderName: founderName.trim() || 'You',

    experience: 0,
    reputation: 10,
    wealth: cash,
    careerMonths: 0,
    companies: [],
    alumni: [],
    active: false,
    retired: false,
    startedAt: Date.now(),
  }
}

/** What you can put into your next company: savings plus angels who back you on reputation. */
export function startingTerms(c: Career): { personal: number; angels: number; equity: number } {
  const first = c.companies.length === 0
  const personal = first ? c.startingCash : Math.round(Math.max(60_000, Math.min(1_000_000, c.wealth * 0.25)) / 10_000) * 10_000
  const angels = first ? 0 : c.reputation >= 60 ? 750_000 : c.reputation >= 35 ? 250_000 : 0
  const equity = first ? 100 : angels >= 750_000 ? 85 : angels > 0 ? 92 : 100
  // Even broke, you scrape together a couple of thousand and start again from your bedroom.
  return { personal: Math.max(2_000, Math.min(personal, Math.max(0, c.wealth))), angels, equity }
}

export function startCompany(c: Career, seed: number, companyName: string, design: StartupDesign, homeCity: CityId = 'sf'): { career: Career; company: GameState } {
  const terms = startingTerms(c)
  const followers = c.alumni.slice(0, 2)
  const company = newGame(c.skills, seed, {
    companyName,
    homeCity,
    design,
    skillXP: c.skillXP,
    avatar: c.avatar,
    founderName: c.founderName,
    cash: terms.personal + terms.angels,
    equity: terms.equity,
    reputation: c.reputation,
    alumni: followers,
    firstCompany: c.companies.length === 0,
    // A few months between companies.
    calendarOffset: c.careerMonths + c.companies.length * 3,
  })
  if (terms.angels > 0) company.flags.startingAngels = terms.angels
  return {
    career: { ...c, wealth: Math.max(0, c.wealth - terms.personal), alumni: c.alumni.slice(followers.length), active: true },
    company,
  }
}

const REP_CHANGE: Record<EndingId, number> = {
  ipo: 40, acquired: 15, acquihire: 3, woundDown: 2, bankrupt: -5, fired: -10,
  seriesA: 10, hotSeriesA: 15, lifestyle: 5, zombie: 0,
}

/** Closes a finished company into the career: record, experience, reputation, money and people who'd follow you. */
export function closeCompany(c: Career, s: GameState): Career {
  if (!s.ending) return c
  const peak = Math.max(...s.history.map((h) => h.mrr), mrr(s))
  const record: CompanyRecord = {
    name: s.companyName,
    productIdea: s.productIdea,
    months: s.month,
    stageReached: s.stage,
    outcome: s.ending.id,
    outcomeTitle: s.ending.title,
    valuation: s.ending.valuation,
    founderValue: s.ending.founderValue,
    peakMrr: peak,
    teamSize: s.team.length + 1,
  }
  const stageIdx = STAGE_ORDER.indexOf(s.stage)
  const longFailure = s.ending.id === 'bankrupt' && s.month >= 24
  const repDelta = (longFailure ? 0 : REP_CHANGE[s.ending.id]) + stageIdx * 3 + (s.ending.founderValue >= 10_000_000 ? 10 : 0)
  // You save a bit of your salary along the way.
  const salarySaved = s.month * STAGES[s.stage].founderSalary * 0.3
  const followers = s.team
    .filter((e) => e.morale >= 60 && e.skill >= 1)
    .sort((a, b) => b.skill - a.skill)
    .slice(0, 3)
    .map((e) => ({ ...e, alumniOf: s.companyName, roomId: null, monthsIn: 0 }))
  return {
    ...c,
    skills: { ...s.skills }, skillXP: { ...s.skillXP },
    experience: Math.min(100, c.experience + (Math.min(30, s.month * 0.6) + stageIdx * 6)),
    reputation: Math.max(0, Math.min(100, c.reputation + repDelta)),
    wealth: Math.round(c.wealth + s.ending.founderValue + salarySaved),
    careerMonths: c.careerMonths + s.month,
    companies: [...c.companies, record],
    alumni: [...followers, ...c.alumni].slice(0, 6),
    active: false,
  }
}

export function legacyScore(c: Career): number {
  const ipos = c.companies.filter((x) => x.outcome === 'ipo').length
  const earned = c.companies.reduce((n, x) => n + x.founderValue, 0)
  return Math.round(earned / 10_000 + c.reputation * 5 + ipos * 500 + c.companies.length * 25)
}

export function careerTitle(c: Career): string {
  if (c.companies.some((x) => x.outcome === 'ipo')) return 'Public company founder'
  if (c.wealth >= 50_000_000) return 'Tech mogul'
  if (c.companies.some((x) => x.outcome === 'acquired')) return 'Successful founder'
  if (c.companies.length >= 2) return 'Serial founder'
  if (c.companies.length === 1) return 'Founder with scars'
  return 'First-time founder'
}
