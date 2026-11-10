// No context is created until a trusted pointer/key gesture unlocks audio.
const MUTE_KEY = 'runway.sound.muted'
export const MASTER_VOLUME = 0.25
let muted = false
try { muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === 'true' } catch { /* Storage may be disabled. */ }
let context: AudioContext | undefined
let master: GainNode | undefined
let unlocked = false
const muteListeners = new Set<() => void>()

export function subscribeMuted(listener: () => void): () => void {
  muteListeners.add(listener)
  return () => { muteListeners.delete(listener) }
}

export function isMuted(): boolean { return muted }
export function setMuted(value: boolean): void {
  muted = value
  if (master && context) master.gain.setValueAtTime(muted ? 0 : MASTER_VOLUME, context.currentTime)
  try { localStorage.setItem(MUTE_KEY, String(muted)) } catch { /* Keep the session preference. */ }
  muteListeners.forEach((listener) => listener())
}
export function toggleMute(): boolean {
  setMuted(!muted)
  return muted
}

function unlock(event: Event) {
  if (!event.isTrusted || (event instanceof KeyboardEvent && event.repeat)) return
  unlocked = true
  getAudio()
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, { capture: true })
  window.addEventListener('keydown', unlock, { capture: true })
}

export function getAudio(): AudioContext | undefined {
  if (!unlocked || muted || typeof window === 'undefined') return
  try {
    if (!context || context.state === 'closed') {
      context = new AudioContext()
      master = context.createGain()
      master.gain.value = MASTER_VOLUME
      master.connect(context.destination)
    }
    if (context.state === 'suspended') void context.resume().catch(() => {})
    return context
  } catch { return undefined } // Audio support is optional.
}

type Note = readonly [frequency: number, start: number, duration: number, endFrequency?: number]
function play(notes: readonly Note[], wave: OscillatorType = 'triangle', level = 0.3) {
  const ctx = getAudio()
  if (!ctx || !master) return
  const now = ctx.currentTime + 0.005
  for (const [frequency, offset, duration, endFrequency] of notes) {
    const osc = ctx.createOscillator()
    const envelope = ctx.createGain()
    const start = now + offset
    osc.type = wave
    osc.frequency.setValueAtTime(frequency, start)
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, start + duration)
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(level, start + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(envelope)
    envelope.connect(master)
    osc.onended = () => { osc.disconnect(); envelope.disconnect() }
    osc.start(start)
    osc.stop(start + duration + 0.005)
  }
}

export function playClick() { play([[660, 0, 0.045]], 'square', 0.12) }
export function playOpen() { play([[330, 0, 0.08], [495, 0.06, 0.1]]) }
export function playClose() { play([[440, 0, 0.07], [294, 0.05, 0.09]]) }
export function playCoin() { play([[880, 0, 0.06], [1320, 0.055, 0.16]], 'square', 0.14) }
export function playGong() { play([[196, 0, 0.36], [392, 0, 0.3], [588, 0.02, 0.25]], 'triangle', 0.2) }
export function playBuild() { play([[196, 0, 0.09], [262, 0.08, 0.09], [392, 0.16, 0.13]], 'square', 0.14) }
export function playHire() { play([[392, 0, 0.08], [494, 0.07, 0.08], [587, 0.14, 0.16]]) }
export function playError() { play([[180, 0, 0.09, 140], [140, 0.11, 0.12, 110]], 'square', 0.12) }
export function playMonthEnd() { play([[740, 0, 0.06, 520], [988, 0.08, 0.16]], 'triangle', 0.23) }
export function playAlert() { play([[784, 0, 0.07], [784, 0.12, 0.12]], 'square', 0.12) }
export function playFanfare() {
  play([[392, 0, 0.14], [494, 0.14, 0.14], [587, 0.28, 0.14], [784, 0.44, 0.7], [392, 0.44, 0.7], [494, 0.44, 0.7]], 'triangle', 0.18)
}
export function playSad() { play([[392, 0, 0.1], [330, 0.1, 0.1], [262, 0.2, 0.16]]) }
