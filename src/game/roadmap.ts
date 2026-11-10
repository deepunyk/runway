import { effectiveSkill } from './skills.ts'
import { STAGE_ORDER } from './data.ts'
import { pick } from './rng.ts'
import type { GameState, Segment, Stage, StartupCategory } from './types.ts'

export interface FeatureCard {
  id: string
  name: string
  description: string
  effect: string
  months: number
  stage: Stage
  requires?: string
}

export const FEATURES: FeatureCard[] = [
  { id: 'selfServe', name: 'Self-serve onboarding', description: 'Let customers set up without a call.', effect: 'Small-business leads cost 25% less; their support work falls 25%.', months: 1, stage: 'garage' },
  { id: 'sso', name: 'SSO & audit logs', description: 'Give IT teams secure sign-in and an activity record.', effect: 'Enterprise conversion rises 60%. Without this, conversion falls 75% from Series B.', months: 2, stage: 'seed' },
  { id: 'api', name: 'Public API', description: 'Let customers connect their own tools.', effect: 'Mid-market base churn falls 30%.', months: 2, stage: 'garage' },
  { id: 'marketplace', name: 'Integrations marketplace', description: 'Let partners publish ready-made connections.', effect: 'Mid-market leads rise 25%; support work rises 10%. Requires Public API.', months: 3, stage: 'seriesA', requires: 'api' },
  { id: 'ai', name: 'AI assistant', description: 'Help customers finish common tasks automatically.', effect: 'Investor interest target rises 10 points; support capacity rises 15%.', months: 3, stage: 'seed' },
  { id: 'usage', name: 'Usage-based pricing', description: 'Charge more as customers use more.', effect: 'Subscription revenue rises 15%; monthly churn varies by up to 1.5 percentage points.', months: 2, stage: 'seed' },
  { id: 'mobile', name: 'Mobile app', description: 'Let small teams work from their phones.', effect: 'Small-business product fit rises 20%; support work rises 10%.', months: 3, stage: 'seed' },
  { id: 'analytics', name: 'Admin analytics', description: 'Show managers where their teams get value.', effect: 'Mid-market product fit rises 15%; enterprise base churn falls 15%.', months: 2, stage: 'seed' },
  { id: 'residency', name: 'Data residency (EU)', description: 'Keep European customer data in Europe.', effect: 'With a London sales rep, demand rises another 35%.', months: 3, stage: 'seriesA' },
  { id: 'free', name: 'Free tier', description: 'Let small teams try the product for free.', effect: 'Small-business word of mouth doubles; their support work rises 40%.', months: 1, stage: 'garage' },
  { id: 'templates', name: 'Templates gallery', description: 'Offer useful starting points for new customers.', effect: 'Small-business conversion rises 20%; their support work falls 10%.', months: 1, stage: 'garage' },
  { id: 'slas', name: 'Enterprise SLAs', description: 'Promise reliable service and fast replies.', effect: 'Enterprise base churn falls 35%; their support work rises 25%. Requires SSO & audit logs.', months: 2, stage: 'seriesA', requires: 'sso' },
  { id: 'automation', name: 'Workflow automation', description: 'Run repeated customer tasks on a schedule.', effect: 'Mid-market product fit rises 20%; support capacity rises 10%. Requires Public API.', months: 3, stage: 'seed', requires: 'api' },
  { id: 'chat', name: 'Team chat app', description: 'Bring customer updates into team chat.', effect: 'Mid-market word of mouth rises 60%; support work rises 10%.', months: 1, stage: 'garage' },
]

export const hasFeature = (s: GameState, id: string): boolean => s.roadmap?.owned.includes(id) ?? false
export const ownedFeatures = (s: GameState): FeatureCard[] => FEATURES.filter((f) => hasFeature(s, f.id))
const allowed = (s: GameState, f: FeatureCard) => STAGE_ORDER.indexOf(s.stage) >= STAGE_ORDER.indexOf(f.stage) && (!f.requires || hasFeature(s, f.requires))

/** Called at month close. Repeated calls never redraw a quarter or consume more RNG. */
export function roadmapOffer(s: GameState): FeatureCard[] {
  const r = s.roadmap ??= { owned: [], offer: null, building: null }
  if (s.month > 0 && s.month % 3 === 0 && r.offeredAt !== s.month && !s.ending) {
    r.offeredAt = s.month
    const pool = FEATURES.filter((f) => !hasFeature(s, f.id) && f.id !== r.building?.id && allowed(s, f))
    r.offer = []
    while (pool.length && r.offer.length < (effectiveSkill(s, 'product') >= 4 ? 4 : 3)) {
      const card = pick(s, pool)
      r.offer.push(card.id)
      pool.splice(pool.indexOf(card), 1)
    }
    if (!r.offer.length) r.offer = null
  }
  return FEATURES.filter((f) => r.offer?.includes(f.id))
}

export function pickFeature(s: GameState, id: string): boolean {
  const r = s.roadmap
  const card = FEATURES.find((f) => f.id === id)
  if (s.ending || !r || r.building || !r.offer?.includes(id) || !card || hasFeature(s, id) || !allowed(s, card)) return false
  r.building = { id, until: s.month + card.months }
  r.offer = null
  s.log.push({ month: s.month, text: `Started building ${card.name} (${card.months} months).` })
  return true
}

export function skipRoadmap(s: GameState) {
  if (!s.ending && s.roadmap?.offer) {
    s.roadmap.offer = null
    s.log.push({ month: s.month, text: 'Skipped this quarter’s roadmap draft.' })
  }
}

/** Completion happens after the last slowed turn, before the next draft. */
export function finishRoadmap(s: GameState): string | null {
  const r = s.roadmap
  if (!r?.building || s.month < r.building.until) return null
  const card = FEATURES.find((f) => f.id === r.building!.id)
  if (card && !hasFeature(s, card.id)) r.owned.push(card.id)
  r.building = null
  const text = card ? `${card.name} is ready. ${card.effect}` : null
  if (text) s.log.push({ month: s.month, text })
  return text
}

/** Formula hooks are read-only: previews never change the seeded RNG. */
export function roadmapEffects(s: GameState, seg: Segment = s.targetSegment) {
  const h = (id: string) => hasFeature(s, id)
  return {
    product: s.roadmap?.building ? 0.5 : 1,
    revenue: h('usage') ? 1.15 : 1,
    fit: (seg === 'smb' && h('mobile') ? 1.2 : 1) * (seg === 'mid' && h('analytics') ? 1.15 : 1) * (seg === 'mid' && h('automation') ? 1.2 : 1),
    conversion: (seg === 'ent' ? h('sso') ? 1.6 : STAGE_ORDER.indexOf(s.stage) >= 3 ? 0.25 : 1 : 1) * (seg === 'smb' && h('templates') ? 1.2 : 1),
    leadCost: seg === 'smb' && h('selfServe') ? 0.75 : 1,
    leads: seg === 'mid' && h('marketplace') ? 1.25 : 1,
    wom: (seg === 'smb' && h('free') ? 2 : 1) * (seg === 'mid' && h('chat') ? 1.6 : 1),
    support: (seg === 'smb' && h('selfServe') ? 0.75 : 1) * (seg === 'smb' && h('templates') ? 0.9 : 1) * (seg === 'smb' && h('free') ? 1.4 : 1) * (seg === 'ent' && h('slas') ? 1.25 : 1) * (h('mobile') ? 1.1 : 1) * (h('marketplace') ? 1.1 : 1) * (h('chat') ? 1.1 : 1),
    capacity: (h('ai') ? 1.15 : 1) * (h('automation') ? 1.1 : 1),
    churn: (seg === 'mid' && h('api') ? 0.7 : 1) * (seg === 'ent' && h('analytics') ? 0.85 : 1) * (seg === 'ent' && h('slas') ? 0.65 : 1),
    // Predictable three-month usage swings; no random draws in formula previews.
    churnSwing: h('usage') ? [-0.015, 0, 0.015][s.month % 3] : 0,
    interest: h('ai') ? 10 : 0,
    londonDemand: h('residency') && s.team.some((e) => e.role === 'sales' && s.offices.some((o) => o.id === e.officeId && o.city === 'london')) ? 1.35 : 1,
  }
}

const ACQUISITION_FEATURES: Record<StartupCategory, string[]> = {
  devtool: ['api', 'marketplace'], ai: ['ai', 'automation'], security: ['sso', 'residency', 'slas'],
  salesmkt: ['analytics', 'usage'], hrfin: ['automation', 'analytics'], collab: ['chat', 'templates', 'mobile'],
}
export function acquisitionFeature(s: GameState, category: StartupCategory): FeatureCard | undefined {
  return ACQUISITION_FEATURES[category].map(id => FEATURES.find(f => f.id === id)!).find(f => !hasFeature(s, f.id) && allowed(s, f))
}
export function grantAcquisitionFeature(s: GameState, category: StartupCategory): string | null {
  const card = acquisitionFeature(s, category)
  if (!card) return null
  const r = s.roadmap ??= { owned: [], offer: null, building: null }
  r.owned.push(card.id)
  if (r.building?.id === card.id) r.building = null
  if (r.offer) r.offer = r.offer.filter(id => id !== card.id)
  return card.id
}
