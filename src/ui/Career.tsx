import { creationCash, pointsSpent, SKILLS, skillName, skillEffect, type Skill, type Skills } from '../game/skills.ts'
import { DEFAULT_FOUNDER_PRESET, FOUNDER_PRESETS } from '../game/founderPresets.ts'
import { SkillPips } from './SkillLevel.tsx'
import { Avatar } from './FounderSkills.tsx'
import { useRef, useState } from 'react'
import { careerTitle, legacyScore, startingTerms } from '../game/career.ts'
import { AUDIENCES, AUDIENCE_IDS, CATEGORIES, CATEGORY_IDS, MOTIONS, MOTION_IDS, designPitch, randomDesign } from '../game/startupDesign.ts'
import { NAME_PARTS, ROLE_LABEL, STAGES } from '../game/data.ts'
import { CITIES } from '../game/offices.ts'
import { ScenarioBlurb } from './ScenarioBlurb.tsx'
import { mrr } from '../game/core.ts'
import { money, monthLabel } from '../game/format.ts'
import type { CityId, Career, GameState, StartupDesign } from '../game/types.ts'
import { Bar, Fold, KV, Modal, Info } from './bits.tsx'
import { skillLabel } from './Team.tsx'
import { useIsPhone } from './useIsPhone.ts'
import { SaveStatus } from './SaveStatus.tsx'

const randomSeed = () => Math.floor(Math.random() * 2 ** 31)
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const GOOD_OUTCOMES = ['ipo', 'acquired', 'hotSeriesA', 'seriesA']
const BAD_OUTCOMES = ['bankrupt', 'fired']

function yearsLabel(months: number) {
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`
  const y = months / 12
  return `${Number.isInteger(y) ? y : y.toFixed(1)} years`
}

export function CareerScreen({ career, saved, error, onCreate, onContinue, onStart, onRetire, onReset, onImport }: {
  career: Career | null
  saved: GameState | null
  error: string | null
  onCreate: (name: string, skills: Skills, avatar: number) => void
  onContinue: () => void
  onStart: (seed: number, name: string, design: StartupDesign, homeCity: CityId) => void
  onRetire: () => void
  onReset: () => void
  onImport: (f: File) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [confirm, setConfirm] = useState<'retire' | 'reset' | null>(null)
  const current = career?.active && saved ? saved : null
  const phone = useIsPhone()

  return (
    <div className={`title-wrap stack ${!career || (!career.active && !career.retired) ? 'setting-up' : ''}`} style={{ gap: 24 }}>
      <div className="hero">
        <div className="hero-skyline" aria-hidden="true" />
        <div className="hero-eyebrow">A SMALL START. A BIG IDEA.</div>
        <h1>Run<span>way</span><span className="logo-dot">.</span></h1>
        <p>One founder. Your next big idea.</p>
        <SaveStatus />
      </div>

      {error && <div className="tip bad">{error}</div>}

      {!career && <NewCareer onCreate={onCreate} />}

      {career && (
        <>
          {(current || career.retired) && <FounderCard career={career} />}

          {career.retired ? (
            <Legacy career={career} onReset={() => setConfirm('reset')} />
          ) : current ? (
            <ContinueCard s={current} onContinue={onContinue} />
          ) : (
            <NewCompany career={career} onStart={onStart} />
          )}

          {(current || career.retired) && <CompanyList career={career} />}
          {current && !career.retired && <Alumni career={career} />}
        </>
      )}

      <div className="row career-utilities">
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Import save file</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImport(f)
          e.target.value = ''
        }} />
        {career && !career.retired && !career.active && career.companies.length > 0 && (
          <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={() => setConfirm('retire')}>Retire</button>
        )}
      </div>
      <div className="muted tiny career-utilities">Autosaves each month. Back up via {phone ? 'More' : 'Menu'} → Export.</div>

      {confirm === 'retire' && career && (
        <Modal blocking onClose={() => setConfirm(null)}>
          <h2>Retire?</h2>
          <p className="muted">Your career ends here with {career.companies.length} compan{career.companies.length === 1 ? 'y' : 'ies'} and {money(career.wealth)} to your name. You won’t be able to start another company with {career.founderName}.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirm(null)}>Not yet</button>
            <button className="btn primary" onClick={() => { setConfirm(null); onRetire() }}>Retire</button>
          </div>
        </Modal>
      )}
      {confirm === 'reset' && career && (
        <Modal blocking onClose={() => setConfirm(null)}>
          <h2>Start a new career?</h2>
          <p className="muted">{career.founderName}’s career and company history are deleted from this browser. This can’t be undone.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn danger" onClick={() => { setConfirm(null); onReset() }}>Start a new career</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function SetupSteps({ step }: { step: number }) {
  return <ol className="setup-steps" aria-label="Setup progress">{['Founder', 'Startup', 'City'].map((label, i) =>
    <li key={label} className={i < step ? 'complete' : i === step ? 'current' : ''} aria-current={i === step ? 'step' : undefined}>
      <span aria-hidden="true">{i < step ? '✓' : `0${i + 1}`}</span>{label}
    </li>)}<li className="sr-only">Step {step + 1} of 3</li></ol>
}

const SKILL_ICON: Record<Skill, string> = { engineering: '⌘', product: '◇', sales: '↗', fundraising: '＄', leadership: '⚑', stamina: 'ϟ' }
const SHORT_SKILL: Record<Skill, string> = { engineering: 'Eng', product: 'Product', sales: 'Sales', fundraising: 'Funding', leadership: 'Lead', stamina: 'Stamina' }

function NewCareer({ onCreate }: { onCreate: (name: string, skills: Skills, avatar: number) => void }) {
  const [skills, setSkills] = useState(() => ({ ...DEFAULT_FOUNDER_PRESET.skills }))
  const [preset, setPreset] = useState(DEFAULT_FOUNDER_PRESET.name)
  const [custom, setCustom] = useState(false)
  const [selected, setSelected] = useState<Skill>('engineering')
  const [avatar, setAvatar] = useState(0)
  const [name, setName] = useState('')
  const remaining = 12 - pointsSpent(skills)
  return <div className="hud-box stack creator setup-card">
    <SetupSteps step={0} />
    <h3>Create your founder</h3>
    <label className="creator-name">Name<input className="input" placeholder="Founder name" value={name} maxLength={24} onChange={e => setName(e.target.value)} /></label>
    <div className="avatar-carousel">
      <button className="btn" aria-label="Previous avatar" onClick={() => setAvatar((avatar + 17) % 18)}>‹</button>
      <div className="avatar-picker" role="group" aria-label="Choose avatar">{Array.from({ length: 18 }, (_, i) => <button className={`btn ${avatar === i ? 'primary' : ''}`} key={i} aria-label={`Avatar ${i + 1}`} aria-pressed={avatar === i} ref={el => { if (el && avatar === i) el.scrollIntoView({ block: 'nearest', inline: 'center' }) }} onClick={() => setAvatar(i)}><Avatar index={i} /></button>)}</div>
      <button className="btn" aria-label="Next avatar" onClick={() => setAvatar((avatar + 1) % 18)}>›</button>
    </div>
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <button className="btn ghost sm" aria-expanded={custom} onClick={() => setCustom(!custom)}>{custom ? 'Presets' : 'Customize'}</button>
      <Info>Allocate up to 12 points. Unspent points add $3,000 each to your $3,000 savings. Skills grow through practice.</Info>
    </div>
    {custom ? <div className="custom-skills">
      {SKILLS.map(k => <div key={k} className="compact-skill">
        <button className="skill-select" aria-pressed={selected === k} onClick={() => setSelected(k)}>{SKILL_ICON[k]} {skillName(k)}</button>
        <SkillPips skill={k} level={skills[k]} />
        <button className="btn sm" aria-label={`Decrease ${k}`} disabled={skills[k] <= 1} onClick={() => { setSelected(k); setPreset('Custom'); setSkills({ ...skills, [k]: skills[k] - 1 }) }}>−</button>
        <button className="btn sm" aria-label={`Increase ${k}`} disabled={!remaining || skills[k] >= 5} onClick={() => { setSelected(k); setPreset('Custom'); setSkills({ ...skills, [k]: skills[k] + 1 }) }}>+</button>
      </div>)}
      <div className="tiny selected-effect" role="status">{skillEffect(selected, skills[selected])}</div>
    </div> : <div className="preset-grid" role="group" aria-label="Founder preset">
      {FOUNDER_PRESETS.map(p => <button key={p.name} className={`preset-card ${preset === p.name ? 'active' : ''}`} aria-pressed={preset === p.name} onClick={() => { setPreset(p.name); setSkills({ ...p.skills }) }}>
        <span aria-hidden="true">{p.icon}</span><b>{p.name}</b>
        <small className="preset-skills">{[...SKILLS].sort((a, b) => p.skills[b] - p.skills[a]).slice(0, 2).map(k => `${SHORT_SKILL[k]} ${p.skills[k]}`).join(' · ')}</small>
        <small>{money(creationCash(p.skills))} savings</small>
      </button>)}
    </div>}
    <div className="creator-footer">
      <div className="creator-summary" role="status">◈ {remaining} left · {money(creationCash(skills))} savings</div>
      <button className="btn primary big" onClick={() => onCreate(name, skills, avatar)}>Start career →</button>
    </div>
  </div>
}

function FounderCard({ career }: { career: Career }) {
  const skills = SKILLS.map(k => [skillName(k), career.skills[k]] as const)
  return (
    <div className="card founder-card">
      <div className="founder-card-head">
        <div>
          <div className="pixel founder-name">{career.founderName}</div>
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            <span className="chip accent">{careerTitle(career)}</span>
            <Avatar index={career.avatar} />
            {career.retired && <span className="chip warn">Retired</span>}
          </div>
        </div>
        <div className="founder-legacy">
          <div className="muted tiny">Legacy score</div>
          <div className="big-number">{legacyScore(career).toLocaleString()}</div>
        </div>
      </div>
      <Fold title="Experience and skills" meta={`Rep ${Math.round(career.reputation)} · ${money(career.wealth)}`}>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="stack" style={{ gap: 8 }}>
            <div>
              <KV k="Experience" v={Math.round(career.experience)} />
              <Bar value={career.experience} />
            </div>
            <div>
              <KV k="Reputation" v={Math.round(career.reputation)} />
              <Bar value={career.reputation} tone={career.reputation >= 60 ? 'good' : career.reputation < 20 ? 'warn' : undefined} />
            </div>
            <KV k="Wealth" v={money(career.wealth)} />
            <KV k="Time as a founder" v={yearsLabel(career.careerMonths)} />
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {skills.map(([k, v]) => (
              <div key={k}>
                <KV k={k} v={`Level ${v}`} />
                <Bar value={v} max={10} />
              </div>
            ))}
            <div className="muted tiny">Skills grow by practicing your focus. Reputation brings angel money, better candidates and easier fundraising.</div>
          </div>
        </div>
      </Fold>
    </div>
  )
}

function ContinueCard({ s, onContinue }: { s: GameState; onContinue: () => void }) {
  const st = STAGES[s.stage]
  return (
    <div className="card">
      <h3>{s.ending ? 'Your last company ended' : 'Your company'}</h3>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{s.companyName}</div>
          <div className="muted small num">
            {s.ending
              ? `${s.ending.title} · ${s.month} months`
              : `Chapter ${st.chapter} · ${st.name} · ${monthLabel(s.month)} · ${money(mrr(s))} MRR · ${money(s.cash)} cash`}
          </div>
        </div>
        <button className="btn primary big" onClick={onContinue}>{s.ending ? `See how ${s.companyName} ended` : `Continue ${s.companyName}`}</button>
      </div>
    </div>
  )
}

function suggestName() {
  const a = NAME_PARTS.a[Math.floor(Math.random() * NAME_PARTS.a.length)]
  const b = NAME_PARTS.b[Math.floor(Math.random() * NAME_PARTS.b.length)]
  return `${a}${b}`
}

function ChoiceRow<T extends string>({ label, ids, names, hint, value, onPick }: {
  label: string
  ids: T[]
  names: Record<T, { name: string }>
  hint: string
  value: T
  onPick: (id: T) => void
}) {
  return (
    <fieldset className="design-row">
      <legend>{label} <Info label={`${label} details`}>{hint}</Info></legend>
      <div className="design-options">
        {ids.map((id) => (
          <button key={id} type="button" className={`design-option ${value === id ? 'active' : ''}`} aria-pressed={value === id} onClick={() => onPick(id)}>
            <span aria-hidden="true">{label === 'Category' ? '◇' : label === 'Audience' ? '♙' : '↗'} </span>{({ devtool: 'Dev tools', ai: 'AI', security: 'Security', salesmkt: 'Sales tools', hrfin: 'HR & finance', collab: 'Collaboration' } as Record<string, string>)[id] ?? names[id].name}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function NewCompany({ career, onStart }: { career: Career; onStart: (seed: number, name: string, design: StartupDesign, homeCity: CityId) => void }) {
  const [homeCity, setHomeCity] = useState<CityId>('sf')
  const [choosingCity, setChoosingCity] = useState(false)
  const [seed] = useState(randomSeed)
  const [design, setDesign] = useState<StartupDesign>(() => career.companies.length === 0
    ? { category: 'devtool', audience: 'smb', motion: 'selfserve' }
    : randomDesign({ rng: randomSeed() }))
  const [name, setName] = useState(suggestName)
  const terms = startingTerms(career)
  const trimmed = name.trim()
  const first = career.companies.length === 0
  const surprise = () => {
    // Always land on a different combination.
    let next = randomDesign({ rng: randomSeed() })
    while (next.category === design.category && next.audience === design.audience && next.motion === design.motion) next = randomDesign({ rng: randomSeed() })
    setDesign(next)
  }
  if (choosingCity) return (
    <div className="card setup-card">
      <SetupSteps step={2} />
      <h3>Choose your home city</h3>
      <div className="row city-navigation">
        <button className="btn" aria-label="Previous city" onClick={() => { const ids = Object.keys(CITIES) as CityId[]; setHomeCity(ids[(ids.indexOf(homeCity) + ids.length - 1) % ids.length]) }}>‹</button>
        <span className="tiny">{Object.keys(CITIES).indexOf(homeCity) + 1} / {Object.keys(CITIES).length}</span>
        <button className="btn" aria-label="Next city" onClick={() => { const ids = Object.keys(CITIES) as CityId[]; setHomeCity(ids[(ids.indexOf(homeCity) + 1) % ids.length]) }}>›</button>
      </div>
      <div className="home-cities" role="group" aria-label="Home city" onScroll={e => {
        const el = e.currentTarget
        const cards = Array.from(el.children) as HTMLElement[]
        const nearest = cards.reduce((a, b) => Math.abs(b.offsetLeft - el.offsetLeft - el.scrollLeft) < Math.abs(a.offsetLeft - el.offsetLeft - el.scrollLeft) ? b : a)
        if (nearest?.dataset.city) setHomeCity(nearest.dataset.city as CityId)
      }}>
        {Object.values(CITIES).map(city => <article key={city.id} data-city={city.id} className={`hud-box home-city city-${city.id} ${homeCity === city.id ? 'active' : ''}`} ref={el => { if (el && homeCity === city.id && el.parentElement && Math.abs(el.offsetLeft - el.parentElement.offsetLeft - el.parentElement.scrollLeft) > el.clientWidth / 2) el.scrollIntoView({ block: 'nearest', inline: 'center' }) }}>
          <span className="city-skyline" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
          <h4 className="home-city-name">{city.name}</h4>
          <div className="small city-identity">{city.identity}</div>
          <div className="city-meters">{[
            ['＄', 'Affordability', 1 - city.living / 2], ['♙', 'Talent', (city.quality + .05) / .12],
            ['◇', 'Investors', city.roundSize / 1.4], ['↗', 'Market', Math.max(city.eng, city.sales, city.support) / 1.3],
          ].map(([icon, label, value]) => {
            const score = Math.max(0, Math.min(1, Number(value)))
            return <label key={String(label)}><span>{icon} {label}</span><meter min={0} max={1} low={.4} high={.7} optimum={1} data-tone={score >= .7 ? 'good' : score >= .4 ? 'warn' : 'bad'} value={score} aria-label={`${label}: ${Math.round(score * 100)}% relative index`} /></label>
          })}</div>
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="chip">{money(Math.round(800 * city.living))}/mo</span><Info label={`${city.name} details`}><p>{city.homeTradeoffs.join('. ')}</p><p>Affordability: lower living costs score higher. Talent: hiring quality. Investors: round size. Market: best local role productivity. All meters: fuller is better; green is good, amber is moderate, red is low.</p><p>Garage {city.garageFloor.join('×')} · office {city.floor.join('×')}</p></Info></div>
          <button className="btn" aria-pressed={homeCity === city.id} onClick={() => setHomeCity(city.id)}>{homeCity === city.id ? '✓ Selected' : 'Select city'}</button>
        </article>)}
      </div>
      <div className="row start-bar" style={{ marginTop: 14, justifyContent: 'space-between' }}>
        <button className="btn" onClick={() => setChoosingCity(false)}>← Back</button>
        <button className="btn primary big" onClick={() => onStart(seed, trimmed, design, homeCity)}>Launch →</button>
      </div>
    </div>
  )
  return (
    <div className="card setup-card">
      <SetupSteps step={1} />
      <h3>{first ? 'Start your first company' : 'Start a new company'}</h3>
      {first && <p className="small muted">Recommended first company: a self-serve developer tool for small businesses. Customize below, or start in Austin for lower living costs.</p>}
      <label className="stack name-step" style={{ gap: 6, marginBottom: 14 }}>
        <span className="setup-label" style={{ fontSize: 18 }}>Company name</span>
        <span className="row" style={{ gap: 8 }}>
          <input
            className="input name-input" autoFocus value={name} maxLength={24} placeholder="e.g. Pingwise"
            onChange={(e) => setName(e.target.value)} aria-label="Company name"
          />
          <button type="button" className="btn" onClick={() => setName(suggestName())} title="Suggest another name">🎲</button>
        </span>
      </label>
      <div className="row design-head" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="setup-label" style={{ fontSize: 18 }}>Your idea</span>
        <button type="button" className="btn ghost sm" onClick={surprise} title="Pick a random combination">Shuffle</button>
      </div>
      <div className="design-step">
        <ChoiceRow
          label="Category" ids={CATEGORY_IDS} names={CATEGORIES} value={design.category}
          hint={CATEGORIES[design.category].tagline} onPick={(category) => setDesign({ ...design, category })}
        />
        <ChoiceRow
          label="Audience" ids={AUDIENCE_IDS} names={AUDIENCES} value={design.audience}
          hint={AUDIENCES[design.audience].tagline} onPick={(audience) => setDesign({ ...design, audience })}
        />
        <ChoiceRow
          label="Sales" ids={MOTION_IDS} names={MOTIONS} value={design.motion}
          hint={MOTIONS[design.motion].tagline} onPick={(motion) => setDesign({ ...design, motion })}
        />
      </div>
      <p className="design-pitch" aria-live="polite"><b>{designPitch(design)}</b>.</p>
      {design.audience === 'ent' && career.skills.sales < 4 && <p className="tip warning" role="status">Enterprise sales need Sales 4 or a Head of Sales. You start at Sales {career.skills.sales}; sell to smaller companies first or train your sales skills.</p>}
      <div className="row setup-capital"><span className="chip">＄ {money(terms.personal + terms.angels)}</span><Info label="Starting terms"><ScenarioBlurb design={design} /><p>Your money: {money(terms.personal)}. Angels: {money(terms.angels)}. Your stake: {terms.equity}%.</p></Info></div>
      <div className="row start-bar" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
        {first && <button className="btn" disabled={!trimmed} onClick={() => onStart(seed, trimmed, { category: 'devtool', audience: 'smb', motion: 'selfserve' }, 'austin')}>Start recommended game</button>}
        <button className="btn primary big" disabled={!trimmed} onClick={() => setChoosingCity(true)}>
          {trimmed ? `Choose city →` : 'Name your company first'}
        </button>
      </div>
    </div>
  )
}

function CompanyList({ career }: { career: Career }) {
  if (career.companies.length === 0) return null
  return (
    <div className="card">
      <h3>Your companies</h3>
      <ol className="career-list">
        {career.companies.map((c, i) => {
          const tone = GOOD_OUTCOMES.includes(c.outcome) ? 'good' : BAD_OUTCOMES.includes(c.outcome) ? 'bad' : ''
          return (
            <li key={i}>
              <div className="career-co">
                <div style={{ fontWeight: 700 }}>{c.name}</div>
                <div className="muted small">{capitalize(c.productIdea)}</div>
              </div>
              <div className="career-facts small">
                <span className={`chip ${tone}`}>{c.outcomeTitle}</span>
                <span className="muted">Reached {STAGES[c.stageReached]?.name ?? c.stageReached} · {yearsLabel(c.months)}</span>
                <span className="num">You made <b>{money(c.founderValue)}</b></span>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Alumni({ career }: { career: Career }) {
  if (career.alumni.length === 0) return null
  return (
    <div className="card">
      <h3>People who’d follow you</h3>
      <div className="row" style={{ gap: 6 }}>
        {career.alumni.map((e, i) => (
          <span key={e.id} className={`chip ${i < 2 ? 'good' : ''}`} title={e.alumniOf ? `Worked with you at ${e.alumniOf}` : undefined}>
            {e.name} · {skillLabel(e.skill)} {e.seniority} {ROLE_LABEL[e.role].toLowerCase()}{e.alumniOf ? ` · ${e.alumniOf}` : ''}
          </span>
        ))}
      </div>
      <div className="muted small" style={{ marginTop: 8 }}>The first two will be waiting at reception when you start your next company.</div>
    </div>
  )
}

function Legacy({ career, onReset }: { career: Career; onReset: () => void }) {
  const best = career.companies.reduce((m, c) => (c.founderValue > m.founderValue ? c : m), career.companies[0])
  return (
    <div className="card">
      <h3>Your legacy</h3>
      <div className="grid-3">
        <div><div className="muted small">Legacy score</div><div className="big-number">{legacyScore(career).toLocaleString()}</div></div>
        <div><div className="muted small">Wealth</div><div className="big-number">{money(career.wealth)}</div></div>
        <div><div className="muted small">Companies</div><div className="big-number">{career.companies.length}</div></div>
      </div>
      <p className="muted small">
        {career.founderName} retired as a {careerTitle(career).toLowerCase()} after {yearsLabel(career.careerMonths)} of building companies.
        {best && best.founderValue > 0 ? ` ${career.companies.length > 1 ? 'The best of them was' : 'The company was'} ${best.name}: ${best.outcomeTitle.toLowerCase()}, worth ${money(best.founderValue)} to you.` : ''}
      </p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primary big" onClick={onReset}>Start a new career</button>
      </div>
    </div>
  )
}
