// Sound made on the spot with the Web Audio API (no audio files): exhaust beats in time with the
// wheels, a chime whistle, wheels over rail joints, the level-crossing bell and rain.
import { env, train } from './world/env'
import { crossing } from './components/Traffic'
import { CROSS_X, TRACK_Z } from './world/layout'

let ctx: AudioContext | null = null
let master: GainNode
let noise: AudioBuffer
let whistle: { gain: GainNode; stop: () => void } | null = null
let rain: GainNode | null = null
let wanted = false
let lastChuff = 0
let lastChuffAt = 0
let joint = 0
let bellT = 0

function ensure() {
  if (ctx) return ctx
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return ctx
}

/** Call from a click or key press: browsers only start audio on a user gesture. */
export function setSound(on: boolean) {
  wanted = on
  if (!on && !ctx) return
  const c = ensure()
  if (on) void c.resume()
  master.gain.setTargetAtTime(on ? 0.5 : 0, c.currentTime, 0.08)
}

/** A short burst of filtered noise. */
function burst(freq: number, q: number, gain: number, attack: number, decay: number) {
  if (!ctx || gain < 0.002) return
  const t = ctx.currentTime
  const src = ctx.createBufferSource()
  src.buffer = noise
  src.loop = true
  src.loopStart = Math.random()
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0008, t + attack + decay)
  src.connect(f).connect(g).connect(master)
  src.start(t, Math.random())
  src.stop(t + attack + decay + 0.05)
}

function ding(freq: number, gain: number) {
  if (!ctx || gain < 0.002) return
  const t = ctx.currentTime
  for (const [mult, amt] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
    const o = ctx.createOscillator()
    o.frequency.value = freq * mult
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain * amt, t)
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.5)
    o.connect(g).connect(master)
    o.start(t)
    o.stop(t + 0.55)
  }
}

function startWhistle(level: number) {
  if (!ctx || whistle) return
  const c = ctx
  const t = c.currentTime
  const gain = c.createGain()
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(level, t + 0.07)
  gain.connect(master)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2400
  lp.connect(gain)
  // three-chime whistle with a slow wobble, plus a breath of steam
  const lfo = c.createOscillator()
  lfo.frequency.value = 5.5
  const depth = c.createGain()
  depth.gain.value = 3
  lfo.connect(depth)
  lfo.start(t)
  const sources: AudioScheduledSourceNode[] = [lfo]
  for (const f of [392, 494, 622]) {
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(f * 0.94, t)
    o.frequency.linearRampToValueAtTime(f, t + 0.12)
    depth.connect(o.frequency)
    const g = c.createGain()
    g.gain.value = 0.2
    o.connect(g).connect(lp)
    o.start(t)
    sources.push(o)
  }
  const hiss = c.createBufferSource()
  hiss.buffer = noise
  hiss.loop = true
  const hf = c.createBiquadFilter()
  hf.type = 'bandpass'
  hf.frequency.value = 3200
  const hg = c.createGain()
  hg.gain.value = 0.09
  hiss.connect(hf).connect(hg).connect(gain)
  hiss.start(t)
  sources.push(hiss)
  whistle = {
    gain,
    stop: () => {
      gain.gain.cancelScheduledValues(c.currentTime)
      gain.gain.setTargetAtTime(0, c.currentTime, 0.06)
      for (const n of sources) n.stop(c.currentTime + 0.35)
    },
  }
}
function stopWhistle() {
  whistle?.stop()
  whistle = null
}

/** Once per frame. (cx, cy, cz) is the camera, so sounds fade with distance. */
export function audioFrame(dt: number, cx: number, cy: number, cz: number) {
  if (!ctx || !wanted) return
  const d = Math.hypot(cx - train.pos.x, cy - train.pos.y, cz - train.pos.z)
  const near = 1 / (1 + (d / 45) ** 2)

  // exhaust: a beat per chuff, softening into a roar at speed
  if (train.chuffs !== lastChuff) {
    lastChuff = train.chuffs
    const now = ctx.currentTime
    if (now - lastChuffAt > 0.055) {
      lastChuffAt = now
      const load = 0.25 + train.effort * 0.75
      burst(380 + Math.random() * 60, 0.9, 0.5 * load * near, 0.012, 0.11 + 0.1 * load)
      burst(1400, 0.6, 0.12 * load * near, 0.008, 0.07)
    }
  }
  // wheels over the rail joints: clack-clack ... clack-clack
  const j = Math.floor(train.odo / 9)
  if (j !== joint) {
    joint = j
    const g = Math.min(1, train.v / 9) * 0.22 * near
    burst(900, 4, g, 0.002, 0.05)
    setTimeout(() => burst(760, 4, g * 0.8, 0.002, 0.05), Math.min(160, 1400 / Math.max(train.v, 1)))
  }
  if (train.whistle > 0) startWhistle(0.5 * Math.max(near, 0.12))
  else stopWhistle()

  // crossing bells
  if (crossing.closed[0] || crossing.closed[1]) {
    bellT -= dt
    if (bellT <= 0) {
      bellT = 0.42
      let g = 0
      for (let i = 0; i < 2; i++) if (crossing.closed[i]) g = Math.max(g, 1 / (1 + (Math.hypot(cx - CROSS_X[i], cz - TRACK_Z) / 30) ** 2))
      ding(1180, 0.16 * g)
    }
  }
  // rain on everything
  if (!rain) {
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'highpass'
    f.frequency.value = 1800
    rain = ctx.createGain()
    rain.gain.value = 0
    src.connect(f).connect(rain).connect(master)
    src.start()
  }
  rain.gain.setTargetAtTime(Math.max(env.rain, env.storm) * 0.09, ctx.currentTime, 0.5)
}
