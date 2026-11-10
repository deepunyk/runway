import { useEffect, useSyncExternalStore } from 'react'
import type { GameState } from '../game/types.ts'
import { isMuted, subscribeMuted, toggleMute } from '../audio/sfx.ts'
import { getMix, setMix, startSoundscape, subscribeMix, type RoomSound } from '../audio/soundscape.ts'
import { useSfxForState } from '../audio/useSfx.ts'
import './SoundControls.css'

export function AudioSettings() {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false)
  const mix = useSyncExternalStore(subscribeMix, getMix)
  return <div className="runway-audio-settings">
    <button type="button" className="btn" aria-pressed={muted} onClick={toggleMute}>{muted ? 'Unmute all sound' : 'Mute all sound'}</button>
    <label>Calm music <span>{mix.music}%</span><input type="range" min="0" max="100" value={mix.music} aria-label="Music volume" onChange={event => setMix('music', Number(event.target.value))} /></label>
    <label>Room ambience <span>{mix.ambience}%</span><input type="range" min="0" max="100" value={mix.ambience} aria-label="Room ambience volume" onChange={event => setMix('ambience', Number(event.target.value))} /></label>
    <p className="tiny muted">Soft keys and warm chords. Room sounds change between your bedroom, garage and office. Pauses when you leave this tab.</p>
  </div>
}

/** Mounted on phones and desktop so playback follows the company, not its settings panel. */
export function SoundControls({ s, room, hidden = false }: { s: GameState; room: RoomSound; hidden?: boolean }) {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false)
  useSfxForState(s)
  useEffect(() => startSoundscape(room), [room])
  if (hidden) return null
  return <details className="runway-audio-menu">
    <summary className="runway-sound-toggle">Sound {muted ? 'off' : 'on'}</summary>
    <div className="hud-box"><AudioSettings /></div>
  </details>
}
