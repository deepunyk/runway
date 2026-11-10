import { useSyncExternalStore } from 'react'
import { exportSave, getStorageStatus, subscribeStorage } from '../game/save.ts'
import type { GameState } from '../game/types.ts'

export function SaveStatus() {
  const status = useSyncExternalStore(subscribeStorage, getStorageStatus)
  return <span className="tiny muted" role="status">{status === 'memory' ? 'Progress is only in this tab' : status === 'saved' ? 'Progress saved on this device' : status === 'checking' ? 'Checking saves…' : 'Browser storage available'}</span>
}

export function StorageNotice({ game }: { game: GameState | null }) {
  const status = useSyncExternalStore(subscribeStorage, getStorageStatus)
  if (status !== 'memory') return null
  return <aside className="storage-notice hud-box" role="alert">
    <b>Browser saving is unavailable.</b>
    <span className="small">Progress is only in this tab. {game ? 'Export before closing or reloading.' : 'Enable site storage before starting a career.'}</span>
    {game && <button className="btn sm" onClick={() => exportSave(game)}>Export save</button>}
  </aside>
}
