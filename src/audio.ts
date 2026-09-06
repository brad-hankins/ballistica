/** Procedural lab sounds. Fission pops by energy; fusion gloops by size. */

let ctx: AudioContext | null = null
let master: DynamicsCompressorNode | null = null
let outGain: GainNode | null = null
let noise: AudioBuffer | null = null
let muted = true

const ENERGY_LO = 80
const ENERGY_HI = 180_000

export function unlockAudio(): void {
  const ac = audio()
  if (ac.state === 'suspended') void ac.resume()
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(next: boolean): void {
  muted = next
  if (!ctx || !outGain) return
  outGain.gain.cancelScheduledValues(ctx.currentTime)
  outGain.gain.setTargetAtTime(next ? 0 : 0.7, ctx.currentTime, 0.03)
}

export function playFission(energy: number): void {
  try {
    const ac = audio()
    if (ac.state === 'suspended') void ac.resume()
    if (muted || !master || !noise) return

    const t = energyT(energy)
    const now = ac.currentTime
    const dur = lerp(0.16, 0.52, t)
    const pan = (Math.random() - 0.5) * 0.5

    const src = ac.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = lerp(1.85, 0.48, t)

    const band = ac.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = lerp(2400, 280, t)
    band.Q.value = lerp(0.7, 1.15, t)

    const tone = ac.createOscillator()
    tone.type = 'sine'
    const thump = lerp(240, 42, t)
    tone.frequency.setValueAtTime(thump * 1.55, now)
    tone.frequency.exponentialRampToValueAtTime(Math.max(28, thump), now + dur * 0.35)

    const noiseGain = ac.createGain()
    const toneGain = ac.createGain()
    noiseGain.gain.setValueAtTime(lerp(0.2, 0.42, t), now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur)
    toneGain.gain.setValueAtTime(lerp(0.1, 0.34, t), now)
    toneGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.72)

    const panner = ac.createStereoPanner()
    panner.pan.value = pan

    src.connect(band).connect(noiseGain).connect(panner)
    tone.connect(toneGain).connect(panner)
    panner.connect(master)

    src.start(now)
    src.stop(now + dur + 0.04)
    tone.start(now)
    tone.stop(now + dur)
  } catch {
    // Autoplay or a missing node should never stall the sim.
  }
}

export function playFusion(radius: number): void {
  try {
    const ac = audio()
    if (ac.state === 'suspended') void ac.resume()
    if (muted || !master || !noise) return

    const t = sizeT(radius)
    const now = ac.currentTime
    const dur = lerp(0.36, 1.05, t)
    const base = lerp(96, 34, t)
    const pan = (Math.random() - 0.5) * 0.22

    const lp = ac.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 0.85
    lp.frequency.setValueAtTime(lerp(280, 140, t), now)
    lp.frequency.exponentialRampToValueAtTime(lerp(90, 48, t), now + dur)

    const panner = ac.createStereoPanner()
    panner.pan.value = pan

    const delay = ac.createDelay(0.3)
    delay.delayTime.value = lerp(0.07, 0.16, t)
    const wet = ac.createGain()
    wet.gain.value = lerp(0.16, 0.28, t)
    const feedback = ac.createGain()
    feedback.gain.value = lerp(0.22, 0.36, t)

    lp.connect(panner)
    panner.connect(master)
    panner.connect(delay).connect(wet).connect(master)
    delay.connect(feedback).connect(delay)

    blorp(ac, lp, now, dur, base * 1.45, base, 'sine', lerp(0.28, 0.42, t), t)
    blorp(ac, lp, now, dur * 1.12, base * 0.52, base * 0.5, 'sine', lerp(0.22, 0.4, t), t)

    const squelch = ac.createBufferSource()
    squelch.buffer = noise
    squelch.playbackRate.value = lerp(0.45, 0.18, t)
    const squelchFilter = ac.createBiquadFilter()
    squelchFilter.type = 'lowpass'
    squelchFilter.frequency.value = lerp(180, 70, t)
    squelchFilter.Q.value = 0.5
    const squelchGain = ac.createGain()
    squelchGain.gain.setValueAtTime(0.0001, now)
    squelchGain.gain.exponentialRampToValueAtTime(lerp(0.1, 0.2, t), now + 0.03)
    squelchGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.6)
    squelch.connect(squelchFilter).connect(squelchGain).connect(lp)
    squelch.start(now)
    squelch.stop(now + dur)

    const bubbles = 1 + Math.round(t * 2)
    for (let i = 0; i < bubbles; i++) {
      const when = now + 0.06 + i * lerp(0.08, 0.16, t) + Math.random() * 0.05
      const chirp = ac.createOscillator()
      chirp.type = 'sine'
      const f = lerp(140, 48, t) * (0.85 + Math.random() * 0.3)
      chirp.frequency.setValueAtTime(f, when)
      chirp.frequency.exponentialRampToValueAtTime(Math.max(28, f * 0.55), when + 0.16)
      const g = ac.createGain()
      g.gain.setValueAtTime(0.0001, when)
      g.gain.exponentialRampToValueAtTime(lerp(0.08, 0.16, t), when + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.18)
      chirp.connect(g).connect(lp)
      chirp.start(when)
      chirp.stop(when + 0.2)
    }
  } catch {
    // Autoplay or a missing node should never stall the sim.
  }
}

function blorp(
  ac: AudioContext,
  dest: AudioNode,
  now: number,
  dur: number,
  from: number,
  to: number,
  type: OscillatorType,
  peak: number,
  t: number,
): void {
  const osc = ac.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, now)
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to * 0.78), now + dur * 0.45)
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), now + dur * 0.85)

  const lfo = ac.createOscillator()
  lfo.type = 'sine'
  lfo.frequency.value = lerp(4.2, 1.8, t)
  const lfoGain = ac.createGain()
  lfoGain.gain.value = lerp(6, 3, t)
  lfo.connect(lfoGain).connect(osc.frequency)

  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.exponentialRampToValueAtTime(peak, now + lerp(0.03, 0.08, t))
  g.gain.exponentialRampToValueAtTime(0.001, now + dur)

  osc.connect(g).connect(dest)
  osc.start(now)
  osc.stop(now + dur + 0.02)
  lfo.start(now)
  lfo.stop(now + dur + 0.02)
}

function audio(): AudioContext {
  if (ctx) return ctx
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  ctx = new Ctor()
  master = ctx.createDynamicsCompressor()
  master.threshold.value = -18
  master.knee.value = 18
  master.ratio.value = 6
  master.attack.value = 0.003
  master.release.value = 0.18
  outGain = ctx.createGain()
  outGain.gain.value = muted ? 0 : 0.7
  master.connect(outGain).connect(ctx.destination)
  noise = makeNoise(ctx)
  return ctx
}

function makeNoise(ac: AudioContext): AudioBuffer {
  const length = ac.sampleRate * 1
  const buffer = ac.createBuffer(1, length, ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

function energyT(energy: number): number {
  const lo = Math.log(ENERGY_LO)
  const hi = Math.log(ENERGY_HI)
  const v = Math.log(Math.max(ENERGY_LO, Math.min(ENERGY_HI, energy)))
  return (v - lo) / (hi - lo)
}

const SIZE_LO = 8
const SIZE_HI = 90

function sizeT(radius: number): number {
  const lo = Math.log(SIZE_LO)
  const hi = Math.log(SIZE_HI)
  const v = Math.log(Math.max(SIZE_LO, Math.min(SIZE_HI, radius)))
  return (v - lo) / (hi - lo)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}
