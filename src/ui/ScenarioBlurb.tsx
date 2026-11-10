import { designScenario } from '../game/startupDesign.ts'
import type { StartupDesign } from '../game/types.ts'
import './ScenarioBlurb.css'

/** Preview of how this combination changes the rules; no game state is needed yet. */
export function ScenarioBlurb({ design }: { design: StartupDesign }) {
  const scenario = designScenario(design)
  if (!scenario) return null
  return <aside className="scenario-blurb" aria-label="What is different about this startup">
    <h4>What’s different</h4>
    <ul>{scenario.differences.map((line) => <li key={line}>{line}</li>)}</ul>
  </aside>
}
