import type { Skills } from './game/skills.ts'
import { useCallback, useEffect, useState } from 'react'
import { setCalendarOffset } from './game/format.ts'
import { closeCompany, newCareer, startCompany } from './game/career.ts'
import { clearCareer, clearCurrent, importSave, loadCareer, loadGame, requestPersistence, saveCareer, saveGame } from './game/save.ts'
import type { CityId, Career, GameState, StartupDesign } from './game/types.ts'
import { World } from './ui/World.tsx'
import { CareerScreen } from './ui/Career.tsx'
import { StorageNotice } from './ui/SaveStatus.tsx'

const RECAP_AFTER_MS = 6 * 60 * 60 * 1000

export default function App() {
  const [screen, setScreen] = useState<'loading' | 'career' | 'game'>('loading')
  const [career, setCareer] = useState<Career | null>(null)
  const [game, setGame] = useState<GameState | null>(null)
  const [saved, setSaved] = useState<GameState | null>(null)
  const [showRecap, setShowRecap] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    requestPersistence()
    Promise.all([loadCareer(), loadGame()])
      .then(([c, s]) => {
        // A finished company that was already closed into the career: drop the leftover save.
        if (s?.ending && c && !c.active) {
          void clearCurrent()
          s = null
        }
        if (c && s && c.active) {
          s = { ...s, founderName: c.founderName, avatar: c.avatar }
          c = { ...c, skills: { ...s.skills }, skillXP: { ...s.skillXP } }
        }
        setCareer(c)
        setSaved(s)
      })
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setScreen('career'))
  }, [])

  // Save after every change.
  useEffect(() => {
    if (game) {
      void saveGame(game)
      setCareer(prev => {
        if (!prev?.active) return prev
        const next = { ...prev, skills: { ...game.skills }, skillXP: { ...game.skillXP } }
        void saveCareer(next)
        return next
      })
    }
  }, [game])

  const update = useCallback((fn: (s: GameState) => void) => {
    setGame((prev) => {
      if (!prev) return prev
      const next = structuredClone(prev)
      fn(next)
      next.lastPlayed = Date.now()
      return next
    })
  }, [])

  const keepCareer = (c: Career | null) => {
    setCareer(c)
    if (c) void saveCareer(c)
  }

  const play = (s: GameState) => {
    const away = Date.now() - s.lastPlayed
    setShowRecap(!s.ending && (away > RECAP_AFTER_MS || new URLSearchParams(location.search).has('recap')))
    setCalendarOffset(s.calendarOffset ?? 0)
    setGame(s)
    setError(null)
    setScreen('game')
  }

  const toCareer = () => {
    if (career && game) keepCareer({ ...career, skills: { ...game.skills }, skillXP: { ...game.skillXP } })
    setSaved(game)
    setGame(null)
    setScreen('career')
  }

  const createCareer = (name: string, skills: Skills, avatar: number) => keepCareer(newCareer(name, skills, avatar))

  const start = (seed: number, name: string, design: StartupDesign, homeCity: CityId) => {
    if (!career) return
    const { career: next, company } = startCompany(career, seed, name, design, homeCity)
    void clearCurrent().then(() => {
      keepCareer(next)
      play(company)
    })
  }

  /** Closes a finished company into the career exactly once (guarded by `career.active`). */
  const finish = () => {
    const s = game
    if (!s?.ending || !career) return
    const next = career.active ? closeCompany(career, s) : career
    setCareer(next)
    setGame(null)
    setSaved(null)
    setScreen('career')
    void saveCareer(next).then(clearCurrent)
  }

  const abandon = () => {
    void clearCurrent().then(() => {
      if (career) keepCareer({ ...career, active: false })
      setGame(null)
      setSaved(null)
      setScreen('career')
    })
  }

  const doImport = (file: File) => {
    importSave(file)
      .then((s) => {
        // An imported company becomes the career's current chapter. A finished one is shown but not added to the record.
        const base = career && !career.retired ? career : { ...newCareer(s.founderName), skills: { ...s.skills }, skillXP: { ...s.skillXP }, avatar: s.avatar }
        keepCareer({ ...base, skills: { ...s.skills }, skillXP: { ...s.skillXP }, avatar: s.avatar, founderName: s.founderName, active: !s.ending })
        play({ ...s, lastPlayed: 0 })
      })
      .catch((e) => setError(`Couldn't import that file: ${e?.message ?? e}`))
  }

  if (screen === 'loading') return null
  if (screen === 'game' && game) {
    return (
      <><StorageNotice game={game} /><World
        s={game}
        update={update}
        onExit={toCareer}
        onFinish={finish}
        onAbandon={abandon}
        onImport={doImport}
        showRecap={showRecap}
        closeRecap={() => setShowRecap(false)}
      /></>
    )
  }
  return (
    <><StorageNotice game={saved} /><CareerScreen
      career={career}
      saved={saved}
      error={error}
      onCreate={createCareer}
      onContinue={() => saved && play(saved)}
      onStart={start}
      onRetire={() => career && keepCareer({ ...career, retired: true, active: false })}
      onReset={() => void clearCareer().then(() => { setCareer(null); setSaved(null) })}
      onImport={doImport}
    /></>
  )
}
