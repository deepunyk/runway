import { Info, Tabbed, Paged } from './bits.tsx'
import { FEATURES, ownedFeatures, pickFeature, skipRoadmap } from '../game/roadmap.ts'
import type { GameState } from '../game/types.ts'
import './RoadmapDraft.css'

export interface RoadmapProps {
  s: GameState
  update: (fn: (s: GameState) => void) => void
}

export function RoadmapBadge({ s }: RoadmapProps) {
  const building = FEATURES.find((f) => f.id === s.roadmap?.building?.id)
  return <button className="roadmap-badge" type="button" onClick={() => {
    document.getElementById('roadmap-draft')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' })
  }} disabled={!!s.ending} title="View the roadmap">
    {s.roadmap?.offer?.length ? 'Roadmap: pick a feature' : building ? `Building: ${building.name}` : 'Roadmap: next draft each quarter'}
  </button>
}

export function RoadmapDraft({ s, update }: RoadmapProps) {
  const cards = (s.roadmap?.offer ?? []).flatMap((id) => FEATURES.filter((f) => f.id === id))
  const building = FEATURES.find((f) => f.id === s.roadmap?.building?.id)
  const owned = ownedFeatures(s)
  return <section className="roadmap-draft" id="roadmap-draft" aria-label="Product roadmap">
    <h2>Product roadmap</h2>
    <Tabbed sections={[{ label: 'Draft', content: <>
    {building && <p role="status">Building {building.name}: {Math.max(0, (s.roadmap?.building?.until ?? s.month) - s.month)} month(s) left. Product progress is halved until it is ready.</p>}
    {cards.length > 0 ? <>
      <Info>Pick one feature per quarter. Building halves product progress. Offers expire next quarter.</Info>
      <Tabbed sections={cards.map(f => ({ label: f.name, content: <article className="roadmap-choice" key={f.id}>
        <h3>◇ {f.name}</h3><Info>{f.description}</Info><p>{f.effect}</p>
        <p>Build time: {f.months} {f.months === 1 ? 'month' : 'months'}</p>
        <button type="button" disabled={!!building || !!s.ending} onClick={() => update((state) => { pickFeature(state, f.id) })}>Build this</button>
      </article> }))} />
      <button type="button" className="roadmap-skip" disabled={!!s.ending} onClick={() => update(skipRoadmap)}>Skip this quarter</button>
    </> : <p>{s.ending ? 'This company’s roadmap is complete.' : 'New choices arrive every three months, starting in month 3.'}</p>}
    </> }, { label: 'Owned', content: <>
      <h3>Owned features</h3>
      {owned.length ? <ul><Paged>{owned.map(f => <li key={f.id}><strong>{f.name}</strong> <Info>{f.effect}</Info></li>)}</Paged></ul> : <p>No features built yet.</p>}
    </> }]} />
  </section>
}
