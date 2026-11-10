import { HudValue, Moments } from './Juice.tsx'
import { Avatar } from './FounderSkills.tsx'
import { fundingSummary } from '../game/funding.ts'
import Phaser from 'phaser'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { STAGES } from '../game/data.ts'
import { mrr, totalCustomers } from '../game/core.ts'
import { pendingDecisions, resolveChoice } from '../game/events.ts'
import { money, monthLabel } from '../game/format.ts'
import { CITIES, ROOMS, buildRoom, founderTime, moveRoom, officeById } from '../game/offices.ts'
import { exportSave } from '../game/save.ts'
import { FOCUS_OPTIONS, advanceMonth, canEndMonth, chapterInfo, recap, seekBuyer, windDown } from '../game/sim.ts'
import { ackStep, advanceTutorial, currentStep, skipTutorial, startTutorial, stepComplete, stepView, tutorialActive, unlocked, type GuideAction, type HudTarget } from '../game/tutorial.ts'
import type { CityId, GameState, RoomType } from '../game/types.ts'
import { createBridge, notify, type BuildMode, type Interaction } from '../world/bridge.ts'
import { anchors } from '../world/layout.ts'
import { TopDownScene } from '../world/TopDownScene.ts'
import { Fold, Modal, Tabbed, PanelPages, Paged } from './bits.tsx'
import { ChecklistLine, IntroCards, MonthStory, NextStepsCard, ObjectiveCard, ProductBar, ProductPanel } from './Onboarding.tsx'
import { AdvisorCard, LastMonthCard, MarketingControl, MetricsGrid } from './Dashboard.tsx'
import { DialogBox } from './DialogBox.tsx'
import { Inbox } from './Inbox.tsx'
import { Market } from './Market.tsx'
import { RivalCard, RivalTicker } from './RivalCard.tsx'
import { RoadmapBadge } from './RoadmapDraft.tsx'
import { AudioSettings, SoundControls } from './SoundControls.tsx'
import { SaveStatus } from './SaveStatus.tsx'
import { focusPreview } from '../game/planning.ts'
import { Candidates } from './Team.tsx'
import { BuildBar, EmployeePanel, FounderPanel, OfficesPanel, OrgPanel, RoomPanel, hudStats } from './panels.tsx'
import { useIsLandscapePhone, useIsPhone } from './useIsPhone.ts'

type Update = (fn: (s: GameState) => void) => void

type Panel =
  | { kind: 'room'; officeId: string; roomId: string }
  | { kind: 'employee'; id: string }
  | { kind: 'candidate'; id: string }
  | { kind: 'founder' }
  | { kind: 'hire' }
  | { kind: 'team' }
  | { kind: 'offices' }
  | { kind: 'market' }
  | { kind: 'stats' }
  | { kind: 'inbox' }
  | { kind: 'more' }
  | { kind: 'officePick' }
  | { kind: 'product' }

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const phone = useIsPhone()
  return (
    <Modal onClose={onClose}>
      <h2 className="pixel">How to play</h2>
      <Tabbed sections={[
        { label: 'Month', content: <p>Pick a focus, then end the month. Build, interview customers, sell or freelance. Watch your cash and runway.</p> },
        { label: 'Office', content: <p>{phone ? 'Tap' : 'Click'} rooms and people for controls. Build seats before hiring. Appoint heads to free your time. Drag to pan; {phone ? 'pinch' : 'scroll'} to zoom.</p> },
        { label: 'Career', content: <p>Reach chapter goals to raise funding. Your share value is your score. Wealth, skills and loyal alumni carry into your next company.</p> },
      ]} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primary" onClick={onClose}>Let’s go</button>
      </div>
    </Modal>
  )
}

function PanelShell({ title, kind, onClose, children }: { title: string; kind: string; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    return () => previous?.focus()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay panel-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} tabIndex={-1} className={`gba-panel sheet-${kind}`} role="dialog" aria-label={title}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="gba-title">
          <span>{title}</span>
          <button className="btn ghost sm sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="gba-body">{children}</div>
        <div className="panel-action"><button className={`btn ${['hire', 'candidate', 'room', 'employee', 'offices'].includes(kind) ? '' : 'primary'}`} onClick={onClose}>Done</button></div>
      </div>
    </div>
  )
}

export function World({ s, update, onExit, onFinish, onAbandon, onImport, showRecap, closeRecap }: {
  s: GameState
  update: Update
  onExit: () => void
  /** Closes a finished company into the career and returns to the career screen. */
  onFinish: () => void
  onAbandon: () => void
  onImport: (f: File) => void
  showRecap: boolean
  closeRecap: () => void
}) {
  const bridge = useMemo(() => createBridge(), [])
  const hostRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [view, setView] = useState(s.offices[0].id)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [dialogId, setDialogId] = useState<string | null>(null)
  const [build, setBuild] = useState<BuildMode | null>(null)
  const [buildOpen, setBuildOpen] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [help, setHelp] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [confirmAction, setConfirmAction] = useState<'buyer' | 'windDown' | null>(null)
  const [toast, setToast] = useState<{ title: string; lines: string[] } | null>(null)
  const [pendingCity, setPendingCity] = useState<CityId | null>(null)
  const phone = useIsPhone()
  const landscape = useIsLandscapePhone()
  const topRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLElement>(null)
  const [insets, setInsets] = useState({ top: 0, bottom: 0, left: 0 })
  /** Last touch build preview from the scene, tied to the build it was for. */
  const [preview, setPreview] = useState<{ build: BuildMode | null; ok: boolean } | null>(null)

  const office = officeById(s, view) ?? s.offices[0]
  const quarter = s.report?.quarter && s.flags.quarterSeen !== s.report.month ? s.report.quarter : null
  const dialogMsg = dialogId ? s.inbox.find((m) => m.id === dialogId) ?? null : null
  // Onboarding: story cards at the start, then (first company only) the tutorial and plain-words month stories.
  const intro = s.month === 0 && !s.flags.introSeen && !s.ending && !showRecap
  const story = !!s.flags.tutorial && s.month >= 1 && s.month <= 3 && s.report?.month === s.month && s.flags.explainSeen !== s.month && !quarter && !s.ending && !showRecap
  const blocked = !!dialogMsg || help || showRecap || !!quarter || !!s.ending || confirmAbandon || !!confirmAction || menu || intro || story
  const tutorial = tutorialActive(s)
  const step = stepView(s)

  // Keep the world in step with React.
  bridge.state = s
  bridge.view = office.id
  bridge.build = build
  bridge.blocked = blocked
  const highlight = !blocked && step?.world ? step.world : null
  bridge.highlight = highlight
  const highlightKey = highlight ? JSON.stringify(highlight) : ''
  useEffect(() => notify(bridge), [bridge, s, office.id, build, highlightKey])

  // Tutorial: move past steps whose goal the player has already met.
  const stepId = currentStep(s)
  useEffect(() => {
    if (panel?.kind === 'founder' && stepId === 'skills') update(x => ackStep(x, 'skills'))
  }, [panel?.kind, stepId, update])
  const stepDoneNow = stepComplete(s)
  useEffect(() => {
    if (!stepDoneNow) return
    update(advanceTutorial)
  }, [stepDoneNow, stepId, update])
  // Picking the focus the tutorial asked for closes the founder panel, so the next instruction shows.
  const wantFocus = step?.interrupt ? 'freelance' : ({ build: 'build', customers: 'customers', sell: 'sell', raise: 'fundraise' } as Record<string, string>)[stepId ?? ''] ?? null
  const lastFocus = useRef(s.founderFocus)
  // What the guide wanted before this render: picking it can itself change what the guide wants next.
  const lastWant = useRef(wantFocus)
  useEffect(() => {
    const before = lastWant.current
    lastWant.current = wantFocus
    if (lastFocus.current === s.founderFocus) return
    lastFocus.current = s.founderFocus
    if (s.founderFocus === before || s.founderFocus === wantFocus) setPanel((p) => (p?.kind === 'founder' ? null : p))
  }, [s.founderFocus, wantFocus])

  useEffect(() => {
    const host = hostRef.current!
    let game: Phaser.Game | null = null
    let cancelled = false
    let frame = 0
    const resize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (game && host.clientWidth && host.clientHeight) game.scale.resize(host.clientWidth, host.clientHeight)
      })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    const start = () => {
      if (cancelled) return
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host,
        pixelArt: false,
        roundPixels: false,
        backgroundColor: '#c9d4c4',
        scale: { mode: Phaser.Scale.RESIZE, width: host.clientWidth, height: host.clientHeight },
      })
      game.scene.add('office', TopDownScene, true, { bridge })
      if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game
    }
    Promise.race([document.fonts.load('8px "Pixelify Sans"'), new Promise((r) => setTimeout(r, 1000))]).finally(start)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('orientationchange', resize)
      game?.destroy(true)
    }
  }, [bridge])

  const lastSkillUp = useRef(s.skillUps[s.skillUps.length - 1]?.id ?? 0)
  useEffect(() => {
    const fresh = s.skillUps.filter(u => u.id > lastSkillUp.current)
    if (fresh.length) {
      setToast({ title: 'Skill level up!', lines: fresh.map(u => u.text) })
      lastSkillUp.current = fresh[fresh.length - 1]!.id
    }
  }, [s.skillUps])

  const flash = useCallback((title: string, lines: string[] = []) => setToast({ title, lines }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.title === 'Skill level up!' ? 1400 : 6000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    bridge.onInteract = (i: Interaction) => {
      if (i.kind === 'decision') setDialogId(i.messageId)
      else setPanel(i)
    }
    bridge.onHover = setHint
  }, [bridge])

  // Fit the office into the space left by the HUD on phones and desktop.
  useLayoutEffect(() => {
    const measure = () => {
      const top = topRef.current?.getBoundingClientRect()
      const bottom = bottomRef.current?.getBoundingClientRect()
      const host = hostRef.current!.getBoundingClientRect()
      const desktopLeft = Array.from(hostRef.current?.parentElement?.querySelectorAll('.hud-left, .hud-founder') ?? []).map(el => el.getBoundingClientRect().right - host.left)
      const next = phone ? {
        top: Math.round(top ? Math.max(0, top.bottom - host.top) : 0),
        left: Math.round(bottom && landscape ? Math.max(0, bottom.right - host.left) : 0),
        // In landscape the tab bar is a left rail and covers nothing at the bottom.
        bottom: Math.round(bottom && !landscape ? host.bottom - bottom.top : 0),
      } : { top: 90, bottom: 70, left: Math.ceil(Math.max(0, ...desktopLeft) + 12) }
      setInsets((p) => (p.top === next.top && p.bottom === next.bottom && p.left === next.left ? p : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (topRef.current) ro.observe(topRef.current)
    if (bottomRef.current) ro.observe(bottomRef.current)
    if (!phone) hostRef.current?.parentElement?.querySelectorAll('.hud-left, .hud-founder').forEach(el => ro.observe(el))
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [phone, landscape])
  useEffect(() => {
    bridge.insets = insets
    notify(bridge)
  }, [bridge, insets])

  useEffect(() => {
    bridge.onPreview = (_x: number, _y: number, ok: boolean) => setPreview({ build: bridge.build, ok })
  }, [bridge])

  useEffect(() => {
    bridge.onPlace = (x: number, y: number) => {
      const b = bridge.build
      const st = bridge.state
      if (!b || !st) return
      const o = officeById(st, bridge.view ?? '')
      if (!o) return
      update((g) => {
        if (b.roomId) moveRoom(g, o.id, b.roomId, x, y)
        else buildRoom(g, o.id, b.type, x, y)
      })
      setBuild(null)
    }
  }, [bridge, update])

  // Jump to a newly opened office.
  useEffect(() => {
    if (!pendingCity) return
    const o = s.offices.find((x) => x.city === pendingCity)
    if (o) {
      setView(o.id)
      setPendingCity(null)
      setPanel(null)
      flash(`${CITIES[o.city].name} office opened`, ['Build rooms, then hire locals from reception.'])
    }
  }, [pendingCity, s.offices, flash])

  // Month summary.
  const lastMonth = useRef(s.month)
  useEffect(() => {
    if (s.month === lastMonth.current || !s.report) return
    lastMonth.current = s.month
    // The first months of a first company get a full "What happened" card instead.
    if (s.flags.tutorial && s.month <= 3) return
    const pend = pendingDecisions(s).length
    const lines = [...s.report.highlights.slice(0, 3)]
    if (pend) lines.push(`${pend} new decision${pend > 1 ? 's' : ''}: look for the “!”`)
    flash(monthLabel(s.month), lines.length ? lines : ['A quiet month.'])
  }, [s, flash])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (build || buildOpen) && !panel) {
        setBuild(null)
        setBuildOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [build, buildOpen, panel])

  const can = canEndMonth(s)
  const endMonth = useCallback(() => {
    setPanel(null)
    setBuild(null)
    update(advanceMonth)
  }, [update])
  const pending = pendingDecisions(s)
  const marks = anchors(s)
  const unread = s.inbox.filter((m) => !m.read).length
  const closePanel = useCallback(() => setPanel(null), [])
  const closeDialog = useCallback(() => setDialogId(null), [])
  const choose = useCallback((choiceId: string) => {
    if (dialogId) update((x) => resolveChoice(x, dialogId, choiceId))
  }, [dialogId, update])
  const startBuild = (type: RoomType) => {
    setPanel(null)
    setBuildOpen(true)
    setBuild({ type })
  }
  const time = founderTime(s)
  const focus = FOCUS_OPTIONS.find((o) => o.id === s.founderFocus)!
  const candidatesHere = s.candidates.filter((c) => c.officeId === office.id).length
  const chapter = chapterInfo(s)
  const progressText = s.stage === 'bedroom'
    ? `Progress toward prototype: ${Math.min(100, Math.round((s.product / 25) * 100))}% · ${s.segments.smb.customers + s.segments.mid.customers + s.segments.ent.customers} customers`
    : s.stage === 'garage'
    ? `${chapter.nextRaise}: ${Math.round(chapter.progress * 100)}% of the way`
    : `${money(mrr(s))} of ${money(chapter.gateMrr)} MRR for ${chapter.nextRaise === 'IPO' ? 'an IPO' : `a ${chapter.nextRaise}`}`

  const previewOk = preview && preview.build === build ? preview.ok : null
  const officeLabel = (o: (typeof s.offices)[number]) => `${CITIES[o.city].name}${o.id === s.offices[0].id ? (s.stage === 'bedroom' ? ' bedroom' : o.garage ? ' garage' : ' HQ') : ''}`
  const inboxBadge = pending.length > 0 ? <span className="badge warn">{pending.length}</span> : unread > 0 ? <span className="badge">{unread}</span> : null
  const open = (p: Panel) => { setBuild(null); setBuildOpen(false); setPanel(p) }
  const openProduct = () => {
    open({ kind: 'product' })
    if (stepId === 'product') update((x) => ackStep(x, 'product'))
  }
  /** Tutorial: the control the current step wants pulses; controls it hasn't introduced yet are dimmed. */
  const pulse = (h: HudTarget) => (step?.hud === h && !blocked ? ' guide-pulse' : h === 'end' && can.ok && !blocked && !buildOpen && !build && (!step || step.hud === 'end') ? ' end-ready' : '')
  const locked = (h: HudTarget) => !unlocked(s, h)
  const lockTitle = 'Unlocks later in the tutorial'
  const onGuide = (a: GuideAction) => {
    if (a === 'end') return can.ok && endMonth()
    if (a === 'build') {
      setPanel(null)
      setBuild(null)
      setBuildOpen(true)
      return
    }
    if (a === 'product') return openProduct()
    open({ kind: a })
  }
  const restartTutorial = () => {
    setPanel(null)
    update(startTutorial)
  }
  const officeTabs = (
    <>
      {s.offices.map((o, i) => {
        const n = marks.filter((x) => x.a.officeId === o.id).length
        return (
          <button key={o.id} className={`office-tab ${o.id === office.id ? 'active' : ''}`} onClick={() => setView(o.id)}>
            {officeLabel(o)}
            <span className="tiny"> · {s.team.filter((e) => e.officeId === o.id).length + (i === 0 ? 1 : 0)}</span>
            {n > 0 && <span className="badge warn">{n}!</span>}
          </button>
        )
      })}
      <button className="office-tab add" onClick={() => setPanel({ kind: 'offices' })}>+ Office</button>
    </>
  )

  const endReasonShown = !can.ok && !s.ending && !blocked && !buildOpen && !build
  const guideHidden = blocked || buildOpen || !!build || !!s.ending
  // Phones start with Next steps collapsed to one line; the choice is remembered in the save.
  const nextCollapsed = s.flags.nextStepsCollapsed === undefined ? phone : !!s.flags.nextStepsCollapsed
  const guideStyle: CSSProperties | undefined = phone ? { bottom: `calc(var(--hud-bottom) + ${endReasonShown ? 52 : 8}px)` } : undefined
  const guideCard = guideHidden ? null : step ? (
    <ObjectiveCard view={step} style={guideStyle} onAction={onGuide} onButton={() => update((x) => { if (step.interrupt) x.flags.cashWarnSeen = x.month; else ackStep(x, step.id) })} onSkip={() => update(skipTutorial)} />
  ) : (
    <NextStepsCard
      s={s} collapsed={nextCollapsed} style={guideStyle} checklist={phone}
      onToggle={() => update((x) => { x.flags.nextStepsCollapsed = nextCollapsed ? 0 : 1 })}
      onPick={(x) => onGuide(x.action)}
    />
  )

  const title = (p: Panel): string => {
    switch (p.kind) {
      case 'room': {
        const r = officeById(s, p.officeId)?.rooms.find((x) => x.id === p.roomId)
        return r ? ROOMS[r.type].name : 'Room'
      }
      case 'employee': return 'Team member'
      case 'candidate': return 'Candidate'
      case 'founder': return 'You, the founder'
      case 'hire': return `Hiring in ${CITIES[office.city].name}`
      case 'team': return 'Team & heads of department'
      case 'offices': return 'Offices'
      case 'market': return 'Market & pricing'
      case 'stats': return 'Company stats'
      case 'inbox': return 'Inbox'
      case 'more': return 'More'
      case 'officePick': return 'Your offices'
      case 'product': return 'Your product'
    }
  }

  return (
    <div className={`world ${phone ? 'phone' : ''} ${landscape ? 'land' : ''}`} style={{ '--hud-top': `${insets.top}px`, '--hud-bottom': `${insets.bottom}px` } as CSSProperties}>
      <div className="world-canvas" ref={hostRef} />
      <Moments s={s} />
      <div className="hud-sound"><SoundControls s={s} hidden={phone} room={s.stage === 'bedroom' ? 'bedroom' : office.garage ? 'garage' : 'office'} /></div>

      {!phone && (
        <div className="hud hud-top">
          <div className="hud-left">
          <div className="hud-box hud-title">
            <div className="pixel hud-company">{s.companyName} <span className="chip accent">{STAGES[s.stage].name}</span></div>
            <div className="small">{CITIES[s.homeCity].name} · Chapter {chapter.chapter} · {chapter.title} · {monthLabel(s.month)}</div>
            <div className="hud-goal tiny" title={chapter.goal}>{progressText}</div>
            <div className="hud-progress" title={chapter.goal} role="progressbar" aria-valuenow={Math.round(chapter.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={chapter.goal}>
              <div style={{ width: `${chapter.progress * 100}%` }} />
            </div>
            <ChecklistLine s={s} />
          </div>
          <ProductBar s={s} onOpen={openProduct} className={pulse('product')} />
          {guideCard}
          </div>
          <div className="office-tabs">{officeTabs}</div>
          <div className="hud-box hud-stats">
            {hudStats(s).map((x) => (
              <div key={x.k} className="stat"><span className="k">{x.k}</span><HudValue s={s} label={x.k} fallback={x.v} tone={x.tone} /></div>
            ))}
            <div className="stat"><span className="k">Stake</span><span className="v">{s.founderEquity.toFixed(0)}%</span></div>
          </div>
        </div>
      )}
      {phone && (
        <div className={`phone-top ${landscape ? 'land' : ''}`} ref={topRef}>
          <button className="hud-box phone-strip" onClick={() => open({ kind: 'stats' })} aria-label={`${chapter.goal}. Open company stats`}>
            <span className="phone-chapter">
              <span className="phone-chapter-line">
                <span className="chip accent">Ch {chapter.chapter} · {STAGES[s.stage].name}</span>
                <span className="tiny phone-month">{monthLabel(s.month)}</span>
              </span>
              <span className="tiny phone-home-city" title={officeLabel(office)}>{officeLabel(office)}</span>
              <span className="hud-progress" role="progressbar" aria-valuenow={Math.round(chapter.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${chapter.progress * 100}%` }} />
              </span>
            </span>
            <span className="phone-stats">
              {hudStats(s).slice(0, 2).map((x) => (
                <span key={x.k} className="stat"><span className="k">{x.k}</span><HudValue s={s} label={x.k} fallback={x.v} tone={x.tone} /></span>
              ))}
            </span>
          </button>
          {s.offices.length === 1 ? null : landscape ? (
            <button className="office-tab active phone-office" onClick={() => open({ kind: 'officePick' })}>
              {officeLabel(office)} ▾
              {marks.some((x) => x.a.officeId !== office.id) && <span className="badge warn">!</span>}
            </button>
          ) : (
            <div className="office-tabs phone-offices">{officeTabs}</div>
          )}
          <ProductBar s={s} onOpen={openProduct} className={`phone-product${pulse('product')}`} />
        </div>
      )}
      {phone && guideCard}

      {hint && !blocked && <div className="hud-hint pixel">{hint}</div>}

      {toast && !blocked && (
        <div className="hud-toast" onClick={() => setToast(null)}>
          <div className="pixel">{toast.title}</div>
          {toast.lines.map((l, i) => <div key={i} className="small">{l}</div>)}
        </div>
      )}

      {buildOpen && !blocked && (
        <BuildBar s={s} phone={phone} active={build?.roomId ? null : build?.type ?? null} onPick={(t) => setBuild({ type: t })} onCancel={() => { setBuild(null); setBuildOpen(false) }} />
      )}
      {phone && build && !blocked && (
        <div className="place-bar" role="group" aria-label="Place room">
          <div className="place-text small">
            <b>{build.roomId ? `Moving the ${ROOMS[build.type].name.toLowerCase()}` : ROOMS[build.type].name}</b>
            <span className={previewOk === false ? 'bad-text' : 'muted'}>{previewOk === false ? 'Doesn’t fit here: tap another spot' : 'Tap the floor to move it'}</span>
          </div>
          <button className="btn" onClick={() => setBuild(null)}>Cancel</button>
          <button className="btn primary" disabled={previewOk !== true} onClick={() => bridge.confirmPlace?.()}>Place</button>
        </div>
      )}
      {!phone && build?.roomId && !blocked && (
        <div className="hud-toast" style={{ top: 'auto', bottom: 90 }}>
          <div className="pixel">Moving the {ROOMS[build.type].name.toLowerCase()}</div>
          <div className="small">Click a new spot · Esc to cancel</div>
        </div>
      )}


      {phone && <button className="hud-box phone-founder" aria-label={`Monthly focus: ${focus.label}. ${focusPreview(s)}. Change focus, skills and items`} onClick={() => setPanel({ kind: 'founder' })}><Avatar index={s.avatar} /><span className="phone-focus-label">{focus.label}</span></button>}
      {!phone && (
        <div className="hud hud-bottom">
          <div className="stack" style={{ gap: 6 }}>
            <div className="hud-box hud-ticker" onClick={() => setPanel({ kind: 'market' })}><RivalTicker s={s} /></div>
            <div className={`hud-box hud-founder${step?.world?.kind === 'founder' && !blocked ? ' guide-pulse' : ''}`}><button className="hud-founder-main" onClick={() => setPanel({ kind: 'founder' })}>
              <Avatar index={s.avatar} /><span><b>{s.founderName}:</b> {focus.label}</span>
              <span className={time.free < 50 ? 'warn-text' : ''}><b>{time.free}h</b> available this month</span>
              <span className="tiny">{focusPreview(s)}</span>
              </button><RoadmapBadge s={s} update={update} />
            </div>
          </div>
          <div className="hud-actions">
            <button className={`btn hud-btn ${buildOpen ? 'on' : ''}${pulse('build')}`} disabled={locked('build')} title={locked('build') ? lockTitle : undefined} onClick={() => { setBuildOpen(!buildOpen); setBuild(null) }}>Build</button>
            <button className={`btn hud-btn${pulse('hire')}`} disabled={locked('hire')} title={locked('hire') ? lockTitle : undefined} onClick={() => setPanel({ kind: 'hire' })}>Hire {candidatesHere > 0 && !locked('hire') && <span className="badge">{candidatesHere}</span>}</button>
            <button className="btn hud-btn" disabled={locked('team')} title={locked('team') ? lockTitle : undefined} onClick={() => setPanel({ kind: 'team' })}>Team</button>
            <button className={`btn hud-btn${pulse('market')}`} disabled={locked('market')} title={locked('market') ? lockTitle : undefined} onClick={() => setPanel({ kind: 'market' })}>Market</button>
            <button className="btn hud-btn" disabled={locked('stats')} title={locked('stats') ? lockTitle : undefined} onClick={() => setPanel({ kind: 'stats' })}>Stats</button>
            <button className={`btn hud-btn${pulse('inbox')}`} onClick={() => setPanel({ kind: 'inbox' })}>
              Inbox {pending.length > 0 ? <span className="badge warn">{pending.length}</span> : unread > 0 ? <span className="badge">{unread}</span> : null}
            </button>
            <div style={{ position: 'relative' }}>
              <button className="btn hud-btn" onClick={() => setMenu(!menu)}>Menu</button>
              {menu && (
                <div className="menu menu-up" role="menu" onClick={() => setMenu(false)}>
                  <button className="btn ghost" onClick={() => setHelp(true)}>How to play</button>
                  <button className="btn ghost" onClick={restartTutorial}>{tutorial ? 'Restart tutorial' : 'Replay tutorial'}</button>
                  <button className="btn ghost" onClick={() => exportSave(s)}>Export save file</button>
                  <button className="btn ghost" onClick={() => fileRef.current?.click()}>Import save file</button>
                  <button className="btn ghost" onClick={onExit}>Save and back to your career</button>
                  {!s.ending && (
                    <>
                      <button className="btn ghost" disabled={!!s.flags.seekingBuyer} onClick={() => setConfirmAction('buyer')}>
                        {s.flags.seekingBuyer ? 'Bankers are looking for a buyer…' : 'Look for a buyer'}
                      </button>
                      <button className="btn ghost danger" onClick={() => setConfirmAction('windDown')}>Wind down the company</button>
                    </>
                  )}
                  <button className="btn ghost danger" onClick={() => setConfirmAbandon(true)}>Delete this company</button>
                </div>
              )}
            </div>
            <button className={`btn primary hud-btn hud-end${pulse('end')}`} disabled={!can.ok || locked('end')} title={locked('end') ? 'Finish the step on the left first' : can.reason} onClick={endMonth}>
              {s.ending ? 'Company closed' : locked('end') ? 'End month (soon)' : can.ok ? 'End month →' : `${pending.length} waiting (!)`}
            </button>
          </div>
        </div>
      )}
      {phone && (
        <nav className={`tabbar ${landscape ? 'rail' : ''}`} ref={bottomRef} aria-label="Actions">
          <button className={`tab-btn ${buildOpen ? 'on' : ''}${pulse('build')}`} disabled={locked('build')} onClick={() => { setPanel(null); setBuildOpen(!buildOpen); setBuild(null) }}>Build</button>
          <button className={`tab-btn${pulse('hire')}`} disabled={locked('hire')} onClick={() => open({ kind: 'hire' })}>Hire{candidatesHere > 0 && !locked('hire') && <span className="badge">{candidatesHere}</span>}</button>
          <button className={`tab-btn${pulse('inbox')}`} onClick={() => open({ kind: 'inbox' })}>Inbox{inboxBadge}</button>
          <button className={`tab-btn${pulse('market')}`} onClick={() => open({ kind: 'more' })}>More</button>
          <button className={`btn primary hud-btn tab-end${pulse('end')}`} disabled={!can.ok || locked('end')} onClick={endMonth}>
            {s.ending ? 'Closed' : locked('end') ? 'End month' : can.ok ? 'End month →' : `${pending.length} waiting`}
          </button>
        </nav>
      )}
      {phone && endReasonShown && (
        <button className="end-reason small" onClick={() => open({ kind: 'inbox' })}>{can.reason} · tap to open</button>
      )}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) onImport(f)
        e.target.value = ''
      }} />

      {panel && !blocked && (
        <PanelShell title={title(panel)} kind={panel.kind} onClose={closePanel}>
          {panel.kind === 'room' && (
            <RoomPanel
              s={s} update={update} officeId={panel.officeId} roomId={panel.roomId} onClose={closePanel}
              onEmployee={(id) => setPanel({ kind: 'employee', id })}
              onMove={(type, roomId) => { setPanel(null); setBuild({ type, roomId }) }}
              onMarket={() => setPanel({ kind: 'market' })}
              onProduct={openProduct}
            />
          )}
          {panel.kind === 'employee' && <EmployeePanel id={panel.id} s={s} update={update} onClose={closePanel} />}
          {panel.kind === 'candidate' && <Candidates s={s} update={update} officeId={office.id} only={panel.id} onBuild={(r) => startBuild(r)} onRejected={() => setPanel({ kind: 'hire' })} />}
          {panel.kind === 'founder' && <FounderPanel s={s} update={update} />}
          {panel.kind === 'hire' && <Candidates s={s} update={update} officeId={office.id} onBuild={(r) => startBuild(r)} />}
          {panel.kind === 'team' && <OrgPanel s={s} update={update} onEmployee={(id) => setPanel({ kind: 'employee', id })} />}
          {panel.kind === 'offices' && <OfficesPanel s={s} update={update} onOpened={setPendingCity} />}
          {panel.kind === 'market' && <Tabbed sections={[
            { label: 'Markets', content: <Market s={s} update={update} /> },
            { label: 'Marketing', content: <div className="card"><MarketingControl s={s} update={update} /></div> },
            { label: 'Rival', content: <RivalCard s={s} /> },
          ]} />}
          {panel.kind === 'stats' && <Tabbed sections={[
            { label: 'Stats', content: <MetricsGrid s={s} /> },
            { label: 'Advisor', content: <AdvisorCard s={s} /> },
            { label: 'Last month', content: <LastMonthCard s={s} /> },
          ]} />}
          {panel.kind === 'product' && <ProductPanel s={s} update={update} onMarket={() => setPanel({ kind: 'market' })} />}
          {panel.kind === 'inbox' && <div className="inbox-panel"><Inbox s={s} update={update} /></div>}
          {panel.kind === 'officePick' && (
            <div className="stack more-list">
              {s.offices.map((o) => {
                const n = marks.filter((x) => x.a.officeId === o.id).length
                return (
                  <button key={o.id} className={`btn more-item ${o.id === office.id ? 'on' : ''}`} onClick={() => { setView(o.id); setPanel(null) }}>
                    <b>{officeLabel(o)}</b>{n > 0 && <span className="badge warn">{n}!</span>}
                  </button>
                )
              })}
              <button className="btn more-item" onClick={() => setPanel({ kind: 'offices' })}>+ Open an office</button>
            </div>
          )}
          {panel.kind === 'more' && (
            <PanelPages>
              <button className="btn more-item more-focus" onClick={() => setPanel({ kind: 'founder' })}>
                <b>Your focus: {focus.label}</b>
                <span className={`small ${time.free < 50 ? 'warn-text' : 'muted'}`}>{time.free}% of your week free</span>
              </button>
              <div className="more-grid" aria-label="Navigation">
                <button className="btn more-item" disabled={locked('team')} onClick={() => setPanel({ kind: 'team' })}>Team</button>
                <button className={`btn more-item${pulse('market')}`} disabled={locked('market')} onClick={() => setPanel({ kind: 'market' })}>Market</button>
                <button className="btn more-item" disabled={locked('stats')} onClick={() => setPanel({ kind: 'stats' })}>Stats</button>
                <button className="btn more-item" onClick={openProduct}>Product</button>
                <button className="btn more-item" onClick={() => setPanel({ kind: 'offices' })}>Offices</button>
              </div>
              <div className="more-list" aria-label="Help & career">
                <button className="btn ghost" onClick={() => { setPanel(null); setHelp(true) }}>How to play</button>
                <button className="btn ghost" onClick={restartTutorial}>{tutorial ? 'Restart tutorial' : 'Replay tutorial'}</button>
                <button className="btn ghost" onClick={onExit}>Save and back to your career</button>
              </div>
              <Fold title="Sound"><AudioSettings /></Fold>
              <Fold title="Save file" meta="Export or import">
                <div className="more-list">
                  <SaveStatus />
                  <button className="btn ghost" onClick={() => exportSave(s)}>Export save file</button>
                  <button className="btn ghost" onClick={() => fileRef.current?.click()}>Import save file</button>
                </div>
              </Fold>
              <Fold title="Sell or close the company">
                <div className="more-list">
                  {!s.ending && (
                    <>
                      <button className="btn ghost" disabled={!!s.flags.seekingBuyer} onClick={() => { setPanel(null); setConfirmAction('buyer') }}>
                        {s.flags.seekingBuyer ? 'Bankers are looking for a buyer…' : 'Look for a buyer'}
                      </button>
                      <button className="btn ghost danger" onClick={() => { setPanel(null); setConfirmAction('windDown') }}>Wind down the company</button>
                    </>
                  )}
                  <button className="btn ghost danger" onClick={() => { setPanel(null); setConfirmAbandon(true) }}>Delete this company</button>
                </div>
              </Fold>
            </PanelPages>
          )}
        </PanelShell>
      )}

      {dialogMsg && <DialogBox msg={dialogMsg} onChoose={choose} onClose={closeDialog} />}
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {intro && (
        <IntroCards
          s={s} full={!!s.flags.tutorial}
          onDone={() => update((x) => { x.flags.introSeen = 1 })}
          onSkipTutorial={() => update((x) => { x.flags.introSeen = 1; skipTutorial(x) })}
        />
      )}
      {story && <MonthStory s={s} title={monthLabel(s.month - 1)} onClose={() => update((x) => { x.flags.explainSeen = x.month })} />}

      {showRecap && !s.ending && (
        <Modal onClose={closeRecap}>
          <h2 className="pixel">Previously, at {s.companyName}…</h2>
          <ul><Paged size={3}>{recap(s).map((l, i) => <li key={i}>{l}</li>)}</Paged></ul>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" onClick={closeRecap}>Back to work</button>
          </div>
        </Modal>
      )}

      {quarter && !s.ending && !showRecap && (
        <Modal>
          <div className="muted small">{monthLabel(s.month)}</div>
          <h2 className="pixel">{quarter.title}</h2>
          <ul><Paged size={3}>{quarter.lines.map((l, i) => <li key={i} className="num">{l}</li>)}</Paged></ul>
          <div className={`verdict ${quarter.tone}`}>{quarter.verdict}</div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button className="btn primary" onClick={() => update((x) => { x.flags.quarterSeen = x.report!.month })}>Continue</button>
          </div>
        </Modal>
      )}

      {confirmAbandon && (
        <Modal blocking onClose={() => setConfirmAbandon(false)}>
          <h2>Delete {s.companyName}?</h2>
          <p className="muted">The company is deleted and won’t appear in your career: no record, no experience, no money. This can’t be undone (unless you exported a save file). To end it properly instead, use “Wind down the company”.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirmAbandon(false)}>Keep playing</button>
            <button className="btn danger" onClick={() => { setConfirmAbandon(false); onAbandon() }}>Delete company</button>
          </div>
        </Modal>
      )}

      {confirmAction === 'buyer' && (
        <Modal blocking onClose={() => setConfirmAction(null)}>
          <h2>Look for a buyer?</h2>
          <p className="muted">Bankers start calling around. An offer arrives next month. {mrr(s) >= 5_000 ? 'With real revenue, expect an offer for the company.' : 'With so little revenue, expect an offer for the team rather than the product.'} You can turn it down, but accepting ends {s.companyName}.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirmAction(null)}>Not now</button>
            <button className="btn primary" onClick={() => { setConfirmAction(null); update(seekBuyer); flash('Looking for a buyer', ['An offer should arrive next month.']) }}>Look for a buyer</button>
          </div>
        </Modal>
      )}

      {confirmAction === 'windDown' && (
        <Modal blocking onClose={() => setConfirmAction(null)}>
          <h2>Wind down {s.companyName}?</h2>
          <p className="muted">You close the company on your own terms: everyone is paid, and the {money(Math.max(0, s.cash))} left in the bank is returned to shareholders (your {s.founderEquity.toFixed(0)}% share comes back to you). This ends the company.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirmAction(null)}>Keep going</button>
            <button className="btn danger" onClick={() => { setConfirmAction(null); update(windDown) }}>Wind it down</button>
          </div>
        </Modal>
      )}

      {s.ending && <EndScreen s={s} onFinish={onFinish} />}
    </div>
  )
}

function EndScreen({ s, onFinish }: { s: GameState; onFinish: () => void }) {
  const e = s.ending!
  const good = ['ipo', 'acquired', 'hotSeriesA', 'seriesA'].includes(e.id)
  const st = STAGES[s.stage]
  return (
    <Modal wide>
      <div className="muted small">End of a chapter · {s.companyName} · reached Chapter {st.chapter} ({st.name}) · {e.month} month{e.month === 1 ? '' : 's'} · ended {monthLabel(e.month)}</div>
      <h2 className="pixel" style={{ fontSize: 32 }}>{e.title}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{e.summary}</p>
      <PanelPages>
      <div aria-label="Score" className="grid-3 end-stats" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="muted small">Your shares are worth</div>
          <div className="big-number" style={{ color: good ? 'var(--good)' : undefined }}>{money(e.founderValue)}</div>
        </div>
        <div className="card">
          <div className="muted small">Company valuation</div>
          <div className="big-number">{money(e.valuation)}</div>
        </div>
        <div className="card">
          <div className="muted small">Score</div>
          <div className="big-number">{e.score.toLocaleString()}</div>
        </div>
      </div>
      <div aria-label="Company" className="grid-2" style={{ marginTop: 12 }}>
        <div className="stack small" style={{ gap: 4 }}>
          <div className="kv"><span className="k">Final MRR</span><span className="v">{money(mrr(s))} ({money(mrr(s) * 12)} ARR)</span></div>
          <div className="kv"><span className="k">Customers</span><span className="v">{totalCustomers(s)}</span></div>
          <div className="kv"><span className="k">Team</span><span className="v">{s.team.length + 1} people in {s.offices.length} office{s.offices.length > 1 ? 's' : ''}</span></div>
          <div className="kv"><span className="k">Your stake</span><span className="v">{s.founderEquity.toFixed(0)}%</span></div>
          <div className="kv"><span className="k">Funding</span><span className="v">{fundingSummary(s).map((line) => <div key={line}>{line}</div>)}</span></div>
          <div className="kv"><span className="k">Cash left</span><span className="v">{money(s.cash)}</span></div>
        </div>
        <div>
          <div className="muted small">Your key decisions</div>
          <div className="timeline">
            {s.log.length === 0 && <div className="muted">No major decisions recorded.</div>}
            <Paged>{s.log.map((l, i) => (
              <div key={i}><span className="muted">{monthLabel(l.month)}</span> · {l.text}</div>
            ))}</Paged>
          </div>
        </div>
      </div>
      </PanelPages>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <span className="muted small" style={{ marginRight: 'auto' }}>What you learned, earned and the people who’d follow you carry over to your next company.</span>
        <button className="btn primary big" onClick={onFinish}>Back to your career</button>
      </div>
    </Modal>
  )
}
