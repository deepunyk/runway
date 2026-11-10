export type Segment = 'smb' | 'mid' | 'ent'
export type Role = 'eng' | 'sales' | 'support'
export type Seniority = 'junior' | 'senior'
export type FounderId = 'engineer' | 'seller' | 'dropout' | 'serial'
export type FounderFocus = 'build' | 'sell' | 'customers' | 'fundraise' | 'recruit' | 'freelance'
export type EngFocus = 'ship' | 'balanced' | 'refactor'
export type Stage = 'bedroom' | 'garage' | 'seed' | 'seriesA' | 'seriesB' | 'growth'
export type Economy = 'boom' | 'normal' | 'downturn'
export type CityId = 'sf' | 'nyc' | 'austin' | 'london' | 'bangalore'
export type RoomType = 'ceo' | 'eng' | 'sales' | 'support' | 'meeting' | 'server' | 'kitchen'
export type HeadRole = 'eng' | 'sales' | 'support' | 'people'
export type StartupCategory = 'devtool' | 'ai' | 'security' | 'salesmkt' | 'hrfin' | 'collab'
export type StartupAudience = Segment
export type StartupMotion = 'selfserve' | 'sales'

/** The three choices made when founding a company (see startupDesign.ts). */
export interface StartupDesign {
  category: StartupCategory
  audience: StartupAudience
  motion: StartupMotion
}

export interface Room {
  /** Missing in older saves: level 1. */
  level?: 1 | 2 | 3
  id: string
  type: RoomType
  /** Top-left corner on the office floor, in tiles. */
  x: number
  y: number
  /** Sales floors only: which market this room's reps sell to (defaults to the company's target). */
  segment?: Segment
}

export interface Office {
  id: string
  city: CityId
  garage: boolean
  /** Floor size in tiles (inside the walls). */
  w: number
  h: number
  rooms: Room[]
  rent: number
  siteLead: string | null
}

export type TraitId = 'tenx' | 'mentor' | 'flaky' | 'loyal' | 'ambitious' | 'perfectionist' | 'hustler'

export interface Employee {
  id: string
  name: string
  role: Role
  seniority: Seniority
  skill: number
  salary: number
  morale: number
  trait: TraitId | null
  monthsIn: number
  officeId: string
  roomId: string | null
  /** Set when this person followed the founder from an earlier company. */
  alumniOf?: string
  // ----- story fields (see people.ts); all optional so older saves load -----
  /** Experience toward the next level. */
  xp?: number
  /** 1 junior, 2 senior, 3 staff, 4 principal. Defaults from seniority. */
  level?: number
  /** Month of the last level-up. */
  promotedAt?: number
  /** Month they started wanting a raise; cleared when they get one. */
  wantsRaiseSince?: number
  /** Month by which you promised a raise. */
  raisePromisedBy?: number
  /** Month of the last refused raise. */
  refusedAt?: number
  brokenPromises?: number
  /** Looking for another job after a refusal or broken promise. */
  interviewing?: boolean
  /** Id of the roommate they are feuding with. */
  rival?: string
  rivalSince?: number
  /** Id of a close friend at work. */
  friend?: string
  /** The head role already recorded in their story. */
  lastHead?: HeadRole
  /** Notable moments, oldest first, each prefixed with the month. */
  story?: string[]
}

export interface SegmentState {
  /** Hidden demand multiplier for this run. */
  demand: number
  /** Hidden monthly price this segment is happy to pay. */
  wtp: number
  /** How much the player has learned about this segment, 0-100. */
  known: number
  customers: number
}

export interface Competitor {
  name: string
  strength: number
  funded: boolean
  focus: Segment
}

export interface Choice {
  id: string
  label: string
  hint?: string
}

export interface Message {
  id: string
  month: number
  from: string
  role: string
  subject: string
  body: string
  tone: 'info' | 'good' | 'warning' | 'bad'
  eventId?: string
  params?: Record<string, string | number>
  choices?: Choice[]
  resolved?: string
  result?: string
  read: boolean
}

export type MetricKey = 'cash' | 'mrr' | 'customers' | 'product' | 'debt' | 'morale' | 'interest'

export interface Reason {
  label: string
  value: number
}

export interface QuarterReview {
  title: string
  lines: string[]
  verdict: string
  tone: 'good' | 'info' | 'warning' | 'bad'
}

export interface MonthReport {
  month: number
  reasons: Record<MetricKey, Reason[]>
  highlights: string[]
  quarter?: QuarterReview
}

export interface Snapshot {
  month: number
  cash: number
  mrr: number
  customers: number
  product: number
  debt: number
  morale: number
  interest: number
}

export interface Modifier {
  id: string
  label: string
  until: number
}

export interface SeedRound {
  /** The round this money came from. */
  stage?: Stage
  investor: string
  raised: number
  postMoney: number
  targetMrr: number
  deadline: number
  pressure: number
  startMonth: number
  startMrr: number
}

/** Progress through one storyline arc (see storylines.ts). step -1 means the arc is over. */
export interface StorylineState {
  id: string
  step: number
  /** The month the next step is due. */
  nextMonth: number
  /** What the arc remembers about earlier choices. */
  memory: Record<string, string | number>
}

export type EndingId = 'bankrupt' | 'acquired' | 'acquihire' | 'fired' | 'ipo' | 'woundDown' | 'seriesA' | 'hotSeriesA' | 'lifestyle' | 'zombie'

export interface Ending {
  buyer?: string
  id: EndingId
  title: string
  summary: string
  valuation: number
  founderValue: number
  score: number
  month: number
}

export interface GameState {
  version: number
  rng: number
  companyName: string
  companyDomain?: string
  companyDescription?: string
  ecosystem?: import('./ecosystem.ts').Ecosystem
  acquisitions?: import('./acquisitions.ts').AcquisitionRecord[]
  acquisitionNegotiations?: import('./acquisitions.ts').AcquisitionNegotiation[]
  notableCustomers?: import('./ecosystem.ts').NotableCustomer[]
  homeCity: CityId
  productIdea: string
  /** Optional for saves created before roadmap drafts and scenarios. */
  roadmap?: { owned: string[]; offer: string[] | null; building: { id: string; until: number } | null; offeredAt?: number }
  scenarioApplied?: boolean
  /** What the company builds, for whom, and how it sells. Missing or null in companies founded from a product-idea sentence. */
  design?: StartupDesign | null
  /** Legacy save tag, used only by pre-v6 migration. */
  founder?: FounderId
  economy: Economy
  month: number
  stage: Stage
  cash: number
  founderEquity: number
  /** Monthly price per customer, per market. */
  prices: Record<Segment, number>
  targetSegment: Segment
  founderFocus: FounderFocus
  engFocus: EngFocus
  marketing: number
  product: number
  debt: number
  insight: number
  reputation: number
  contractMrr: number
  extraOverhead: number
  segments: Record<Segment, SegmentState>
  offices: Office[]
  heads: Record<HeadRole, string | null>
  team: Employee[]
  candidates: Employee[]
  rivalPlan?: import('./rival.ts').RivalPlan
  rivalEffects?: import('./rival.ts').RivalEffect[]
  competitor: Competitor
  interest: number
  raiseProgress: number
  boardConfidence: number
  /** The latest round raised; sets the board's plan. */
  seedRound: SeedRound | null
  /** All closed funding rounds; absent in older saves. */
  raised?: { stage: string; investor: string; amount: number }[]
  /** Permanent founder levels, XP, company equipment and recent level-up moments. */
  skills: import('./skills.ts').Skills
  skillXP: import('./skills.ts').Skills
  avatar: number
  founderName: string
  items: string[]
  skillUps: { id: number; month: number; text: string }[]
  /** The founder's career reputation when this company started (0-100). */
  founderRep: number
  /** Career months before this company started, so its calendar continues the career's. */
  calendarOffset?: number
  inbox: Message[]
  history: Snapshot[]
  report: MonthReport | null
  flags: Record<string, number>
  modifiers: Modifier[]
  /** Company policies adopted at headcount milestones (ids from policies.ts); missing in older saves. */
  policies?: string[]
  /** The storyline arcs drawn for this company. Missing on older saves: drawn on the next month end. */
  storylines?: StorylineState[]
  log: { month: number; text: string }[]
  ending: Ending | null
  nextId: number
  lastPlayed: number
  startedAt: number
}

export interface CompanyRecord {
  name: string
  productIdea: string
  months: number
  stageReached: Stage
  outcome: EndingId
  outcomeTitle: string
  valuation: number
  founderValue: number
  peakMrr: number
  teamSize: number
}

/** One save = one founder's career; each company is a chapter of it. */
export interface Career {
  version: number
  founderName: string
  archetype?: FounderId
  avatar: number
  skills: import('./skills.ts').Skills
  skillXP: import('./skills.ts').Skills
  startingCash: number
  /** 0-100: grows with every company, successful or not. */
  experience: number
  /** 0-100: how investors and candidates see you. */
  reputation: number
  /** Personal money from exits and salary. */
  wealth: number
  careerMonths: number
  companies: CompanyRecord[]
  /** Good people who would follow you to your next company. */
  alumni: Employee[]
  /** True while a company is in progress. */
  active: boolean
  retired: boolean
  startedAt: number
}
