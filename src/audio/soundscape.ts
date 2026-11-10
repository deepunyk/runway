import { getAudio, isMuted, subscribeMuted } from './sfx.ts'

type Mix = { music: number; ambience: number }
export type RoomSound = 'bedroom' | 'garage' | 'office'
const KEY = 'runway.audio.mix'
let mix: Mix = { music: 25, ambience: 18 }
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  for (const channel of ['music', 'ambience'] as const) if (typeof saved?.[channel] === 'number' && Number.isFinite(saved[channel])) mix[channel] = Math.max(0, Math.min(100, saved[channel]))
} catch { /* Keep defaults when browser storage is unavailable. */ }
const listeners = new Set<() => void>()
export const getMix = () => mix
export function subscribeMix(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function setMix(channel: keyof Mix, value: number) {
  if (!Number.isFinite(value)) return
  mix = { ...mix, [channel]: Math.max(0, Math.min(100, value)) }
  try { localStorage.setItem(KEY, JSON.stringify(mix)) } catch { /* Session preference still works. */ }
  listeners.forEach(listener => listener())
}

const chords = [[48, 55, 59, 64, 74], [45, 52, 55, 60, 71], [41, 48, 52, 57, 67], [43, 50, 55, 59, 69]]
const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Original, slow ambient score and quiet room sounds. No downloaded audio or network requests. */
export function startSoundscape(room: RoomSound) {
  let ctx: AudioContext | undefined
  let music: GainNode | undefined
  let ambience: GainNode | undefined
  let reverb: ConvolverNode | undefined
  let wet: GainNode | undefined
  let roomTone: AudioBufferSourceNode | undefined
  let noise: AudioBuffer | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let beat = 0
  let nextBeat = 0
  let disposed = false
  const voices = new Set<OscillatorNode | AudioBufferSourceNode>()
  const nodes = new Set<AudioNode>()

  const levels = () => {
    if (!ctx || !music || !ambience) return
    music.gain.setTargetAtTime(isMuted() ? 0 : mix.music / 100, ctx.currentTime, .25)
    ambience.gain.setTargetAtTime(isMuted() ? 0 : mix.ambience / 100, ctx.currentTime, .25)
  }
  const note = (midi: number, at: number, duration: number, level: number, pad = false) => {
    if (!ctx || !music) return
    const osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = frequency(midi)
    osc.detune.value = pad ? (midi % 3 - 1) * 3 : 0
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + (pad ? 1.8 : .025))
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    osc.connect(gain); gain.connect(music)
    if (reverb) gain.connect(reverb)
    voices.add(osc)
    osc.onended = () => { voices.delete(osc); osc.disconnect(); gain.disconnect() }
    osc.start(at); osc.stop(at + duration + .05)
  }
  const keyboard = (at: number) => {
    if (!ctx || !ambience || !noise) return
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = noise
    filter.type = 'bandpass'; filter.frequency.value = 700 + Math.random() * 900; filter.Q.value = .7
    gain.gain.setValueAtTime(.014, at); gain.gain.exponentialRampToValueAtTime(.0001, at + .045)
    source.connect(filter); filter.connect(gain); gain.connect(ambience)
    voices.add(source)
    source.onended = () => { voices.delete(source); source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(at, Math.random() * .5, .05)
  }
  const schedule = () => {
    if (!ctx) return
    // Reset after a suspended audio device instead of replaying missed notes in a burst.
    if (nextBeat < ctx.currentTime - 1) nextBeat = ctx.currentTime + .1
    while (nextBeat < ctx.currentTime + .4) {
      const chord = chords[Math.floor(beat / 8) % chords.length]
      if (beat % 8 === 0) chord.forEach((midi, i) => note(midi, nextBeat + i * .08, 9, .024, true))
      if (beat % 2 === 0 && beat % 8 !== 6) {
        const index = [2, 1, 3, 2, 1, 2, 0, 3][Math.floor(beat / 2) % 8]
        note(chord[index] + 12, nextBeat + .2, 2.8, .035)
      }
      const activity = room === 'bedroom' ? .15 : room === 'garage' ? .3 : .5
      if (Math.random() < activity) {
        keyboard(nextBeat + .2)
        keyboard(nextBeat + .34)
        if (room === 'office') keyboard(nextBeat + .53)
      }
      beat++; nextBeat += 1 // 60 BPM, eight beats per chord.
    }
  }
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = undefined
    for (const voice of voices) { try { voice.stop() } catch { /* Already ended. */ } voice.disconnect() }
    voices.clear()
    if (roomTone) { roomTone.stop(); roomTone.disconnect(); roomTone = undefined }
    nodes.forEach(node => node.disconnect()); nodes.clear()
    music = undefined; ambience = undefined; reverb = undefined; wet = undefined
  }
  const start = () => {
    if (disposed || document.hidden || isMuted()) return
    if (timer) { levels(); return }
    ctx = getAudio()
    if (!ctx) return // Browser audio unlock waits for a real pointer/key gesture.
    music = ctx.createGain(); music.gain.value = 0; music.connect(ctx.destination)
    ambience = ctx.createGain(); ambience.gain.value = 0; ambience.connect(ctx.destination)
    reverb = ctx.createConvolver(); wet = ctx.createGain(); wet.gain.value = .22
    const impulse = ctx.createBuffer(2, ctx.sampleRate * 2.5, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel)
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
    }
    reverb.buffer = impulse; reverb.connect(wet); wet.connect(music)
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    roomTone = ctx.createBufferSource(); roomTone.buffer = noise; roomTone.loop = true
    const filter = ctx.createBiquadFilter(), hum = ctx.createGain()
    filter.type = 'lowpass'; filter.frequency.value = room === 'office' ? 420 : 260
    hum.gain.value = room === 'bedroom' ? .018 : .035
    roomTone.connect(filter); filter.connect(hum); hum.connect(ambience); roomTone.start()
    for (const node of [music, ambience, reverb, wet, filter, hum]) nodes.add(node)
    levels(); nextBeat = ctx.currentTime + .1; schedule()
    timer = setInterval(schedule, 250)
  }
  const gesture = (event: Event) => { if (event.isTrusted) start() }
  const visibility = () => { if (document.hidden) stop(); else start() }
  const change = () => { if (isMuted()) stop(); else start(); levels() }
  const unsubscribeMix = subscribeMix(change), unsubscribeMute = subscribeMuted(change)
  window.addEventListener('pointerdown', gesture)
  window.addEventListener('keydown', gesture)
  document.addEventListener('visibilitychange', visibility)
  start()
  return () => {
    disposed = true; stop(); unsubscribeMix(); unsubscribeMute()
    window.removeEventListener('pointerdown', gesture); window.removeEventListener('keydown', gesture)
    document.removeEventListener('visibilitychange', visibility)
  }
}
