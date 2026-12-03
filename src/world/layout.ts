// World layout: everything that decides *where* things are.
// Pure data + math (no DOM), so it can also be run from node for sanity checks.
import * as THREE from 'three'
import { clamp, fbm, mix, mod, noise2, smoothstep } from './noise'
import { PolyPath, roundedRect } from './path'

export const WATER_Y = -0.6
export const TRACK_Z = 40
/** Height of the rail head above the track centreline. */
export const RAIL_Y = 0.34

// ---------------------------------------------------------------- track ----

/** Control points (x, z) of the closed main line. The train runs east at the station. */
const TRACK_PTS: [number, number][] = [
  [-30, 40], [-10, 40], [10, 40], [30, 40], [50, 40], [70, 40], [90, 40], [110, 40],
  [132, 32], [146, 10], [148, -20], [138, -55], [115, -85], [80, -100], [45, -104],
  [10, -104], [-25, -102], [-60, -94], [-95, -82], [-122, -58], [-136, -25], [-137, 10],
  [-125, 38], [-103, 53], [-78, 56], [-52, 48],
]

const curve = new THREE.CatmullRomCurve3(
  TRACK_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  true,
  'centripetal',
)
curve.arcLengthDivisions = 3000
const spaced = curve.getSpacedPoints(1600)
spaced.pop()
export const track = new PolyPath(spaced, true, 0.5)
export const TRACK_LEN = track.len

// ------------------------------------------------------------- features ----

export const LAKE = { x: -80, z: -15, rx: 36, rz: 30 }
export const POND = { x: 50, z: 92, r: 8 }
export const RIVER = { ax: -90, az: 0, bx: -80, bz: 190 }
/** Flattened area the city is built on. */
export const CITY = { x0: -18, x1: 118, z0: -80, z1: 108 }
/** Part of the city that is paved rather than grass. */
export const PAVED = { x0: -14, x1: 114, z0: -76, z1: 76 }
export const FARM = { x: -45, z: 76 }
export const WINDMILL = { x: -40, z: 106 }

const PEAKS = [
  { x: -20, z: -118, h: 40, r: 52 },
  { x: 35, z: -140, h: 30, r: 42 },
  { x: -98, z: -98, h: 34, r: 36 },
  { x: 85, z: -135, h: 20, r: 36 },
  { x: -60, z: -137, h: 28, r: 40 },
]
const HILLS = [
  { x: -40, z: 106, h: 9, r: 32 },
  { x: 128, z: -18, h: 6, r: 20 },
  { x: 40, z: 150, h: 7, r: 30 },
]
const PADS = [{ x: FARM.x, z: FARM.z, r: 12, h: 1.2 }]

type Rect = { x0: number; x1: number; z0: number; z1: number }
export function inRect(x: number, z: number, r: Rect, pad = 0) {
  return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad
}
function boxMask(x: number, z: number, r: Rect, m: number) {
  return (
    smoothstep(r.x0 - m, r.x0, x) *
    (1 - smoothstep(r.x1, r.x1 + m, x)) *
    smoothstep(r.z0 - m, r.z0, z) *
    (1 - smoothstep(r.z1, r.z1 + m, z))
  )
}
function distSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t))
}

/** Terrain height before the railway is cut into it. */
export function naturalHeight(x: number, z: number) {
  const n = fbm(x * 0.011 + 13.1, z * 0.011 - 7.7, 4)
  let h = 0.7 + 2.6 * Math.pow(n * 0.5 + 0.5, 1.3) + 0.35 * noise2(x * 0.07, z * 0.07)
  for (const p of HILLS) {
    const t = Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / p.r)
    h += p.h * t * t * (3 - 2 * t)
  }
  for (const p of PADS) {
    h = mix(h, p.h, 1 - smoothstep(p.r, p.r + 8, Math.hypot(x - p.x, z - p.z)))
  }
  h = mix(h, 0, boxMask(x, z, CITY, 14))

  for (const p of PEAKS) {
    const t = Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / p.r)
    if (t > 0) {
      h += p.h * Math.pow(t, 1.6) * (0.8 + 0.2 * noise2(x * 0.05 + p.x, z * 0.05))
      h += t * 2.5 * noise2(x * 0.11, z * 0.11)
    }
  }

  const lr = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + 0.1 * noise2(x * 0.045, z * 0.045)
  h = mix(h, -5, 1 - smoothstep(0.72, 1.08, lr))

  const dr = distSeg(x, z, RIVER.ax, RIVER.az, RIVER.bx, RIVER.bz) + 1.5 * noise2(x * 0.06, z * 0.06)
  h = mix(h, -3.6, 1 - smoothstep(7, 15, dr))

  h = mix(h, -2.4, 1 - smoothstep(5.5, 10, Math.hypot(x - POND.x, z - POND.z)))

  const r = Math.hypot(x, z) + 14 * noise2(x * 0.014 + 3, z * 0.014 + 9)
  h = mix(h, -8, smoothstep(163, 192, r))
  return h
}

// ------------------------------------------------- track classification ----

export const OPEN = 0
export const TUNNEL = 1
export const BRIDGE = 2

/** Per track sample: is this bit of line in the open, in a tunnel or on a bridge? */
const trackKind = new Uint8Array(track.n)
for (let i = 0; i < track.n; i++) {
  const p = track.pts[i]
  const hn = naturalHeight(p.x, p.z)
  trackKind[i] = hn > 7.2 ? TUNNEL : hn < -0.3 ? BRIDGE : OPEN
}
// Drop runs too short to be worth a structure.
{
  let i = 0
  while (i < track.n) {
    let j = i
    while (j < track.n && trackKind[j] === trackKind[i]) j++
    if (trackKind[i] !== OPEN && j - i < 16) trackKind.fill(OPEN, i, j)
    i = j
  }
}

export interface Range {
  s0: number
  s1: number
}
function runs(kind: number): Range[] {
  const out: Range[] = []
  let i = 0
  while (i < track.n) {
    if (trackKind[i] !== kind) {
      i++
      continue
    }
    let j = i
    while (j < track.n && trackKind[j] === kind) j++
    out.push({ s0: (i - 0.5) * track.step, s1: (j - 0.5) * track.step })
    i = j
  }
  return out
}
export const tunnels = runs(TUNNEL)
export const bridges = runs(BRIDGE)

/** 0 in the open, 1 inside a tunnel, with a soft ramp at the portals. */
export function tunnelFactor(s: number) {
  s = track.wrap(s)
  let f = 0
  for (const t of tunnels) {
    const a = smoothstep(t.s0 - 14, t.s0 - 3, s)
    const b = 1 - smoothstep(t.s1 + 3, t.s1 + 14, s)
    f = Math.max(f, a * b)
  }
  return f
}

// ---------------------------------------------------------- terrain grid ----

export const T_SIZE = 440
export const T_SEG = 264
export const T_CELL = T_SIZE / T_SEG
const NV = T_SEG + 1

function buildTerrain() {
  const heights = new Float32Array(NV * NV)
  const tdist = new Float32Array(NV * NV).fill(99)
  const tkind = new Int8Array(NV * NV).fill(-1)

  // Spatial hash of track samples so each vertex only checks nearby ones.
  const H = 12
  const hash = new Map<number, number[]>()
  const key = (cx: number, cz: number) => (cx + 500) * 1000 + (cz + 500)
  for (let i = 0; i < track.n; i++) {
    const p = track.pts[i]
    const k = key(Math.floor(p.x / H), Math.floor(p.z / H))
    let list = hash.get(k)
    if (!list) hash.set(k, (list = []))
    list.push(i)
  }

  for (let iz = 0; iz < NV; iz++) {
    for (let ix = 0; ix < NV; ix++) {
      const x = -T_SIZE / 2 + ix * T_CELL
      const z = -T_SIZE / 2 + iz * T_CELL
      const idx = iz * NV + ix
      const hn = naturalHeight(x, z)
      let best = -1
      let bd = 144
      const cx = Math.floor(x / H)
      const cz = Math.floor(z / H)
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const list = hash.get(key(cx + a, cz + b))
          if (!list) continue
          for (const i of list) {
            const p = track.pts[i]
            const d = (p.x - x) ** 2 + (p.z - z) ** 2
            if (d < bd) {
              bd = d
              best = i
            }
          }
        }
      }
      let h = hn
      if (best >= 0) {
        const d = Math.sqrt(bd)
        const k = trackKind[best]
        tdist[idx] = d
        tkind[idx] = k
        if (k === OPEN) h = mix(hn, 0, 1 - smoothstep(3.2, 10, d))
        else if (k === TUNNEL) {
          h = Math.max(hn, 7.8 * (1 - smoothstep(5, 11, d)))
          // right behind a portal, hold the hillside down to the top of the stonework so they meet
          const s = best * track.step
          let a = 99
          for (const t of tunnels) a = Math.min(a, Math.abs(s - t.s0), Math.abs(s - t.s1))
          h = Math.min(h, 6.9 + Math.max(0, a - 2.6) * 0.9 + Math.max(0, d - 5.8) * 1.2)
        }
      }
      heights[idx] = h
    }
  }
  return { heights, tdist, tkind }
}

export const terrain = buildTerrain()

/** Should the terrain triangle with these three vertex indices be left out (tunnel mouth)? */
export function isTunnelMouth(a: number, b: number, c: number) {
  const { tdist, tkind } = terrain
  let hasTunnel = false
  let hasOpen = false
  let minD = 99
  for (const v of [a, b, c]) {
    const d = tdist[v]
    if (d < 6) {
      if (tkind[v] === TUNNEL) hasTunnel = true
      else hasOpen = true
    }
    if (d < minD) minD = d
  }
  return hasTunnel && hasOpen && minD < 3.2
}

/** Final ground height (bilinear lookup in the terrain grid). */
export function groundHeight(x: number, z: number) {
  const fx = clamp((x + T_SIZE / 2) / T_CELL, 0, T_SEG - 0.001)
  const fz = clamp((z + T_SIZE / 2) / T_CELL, 0, T_SEG - 0.001)
  const ix = Math.floor(fx)
  const iz = Math.floor(fz)
  const tx = fx - ix
  const tz = fz - iz
  const h = terrain.heights
  const i = iz * NV + ix
  return mix(mix(h[i], h[i + 1], tx), mix(h[i + NV], h[i + NV + 1], tx), tz)
}

/** Approximate distance to the railway (99 when far away). */
export function trackDistance(x: number, z: number) {
  const ix = clamp(Math.round((x + T_SIZE / 2) / T_CELL), 0, T_SEG)
  const iz = clamp(Math.round((z + T_SIZE / 2) / T_CELL), 0, T_SEG)
  return terrain.tdist[iz * NV + ix]
}

// ---------------------------------------------------------------- roads ----

export const ROAD_W = 7
/** Northern city loop and the station loop (which crosses the railway twice). */
export const loopA = new PolyPath(roundedRect(0, -60, 100, 4, 7), true, 0.5)
export const loopB = new PolyPath(roundedRect(0, 22, 100, 72, 7), true, 0.5)
/** Straight side streets, as [x0, z0, x1, z1]. */
export const STREETS: [number, number, number, number][] = [
  [50, -60, 50, 22],
  [0, -28, 100, -28],
]

// -------------------------------------------------------------- station ----

export const PLATFORM = { x0: 22, x1: 78, z0: 41.75, z1: 47.5, y: 0.95 }
export const STATION = { x0: 38, x1: 62, z0: 47.5, z1: 56 }
export const STAIRS = { x0: 30, x1: 38, z0: 47.5, z1: 50.5 }
export const FOUNTAIN = { x: 50, z: 62.5 }

/** Loco centre position (distance along track) when stopped at the platform. */
export const STOP_S = track.nearestS(71.5, TRACK_Z)
/** Level crossings: distance along the track / along loop B. Index 0 = west, 1 = east. */
export const CROSS_TRACK_S = [track.nearestS(0, TRACK_Z), track.nearestS(100, TRACK_Z)]
export const CROSS_ROAD_S = [loopB.nearestS(0, TRACK_Z), loopB.nearestS(100, TRACK_Z)]
export const CROSS_X = [0, 100]

/** Walking height for people around the station (platform, stairs, plaza). */
export function stationFloor(x: number, z: number) {
  if (inRect(x, z, PLATFORM)) return PLATFORM.y
  if (inRect(x, z, STAIRS)) return PLATFORM.y * (1 - smoothstep(STAIRS.z0, STAIRS.z1, z))
  return 0
}

export const wrapTrack = (s: number) => mod(s, TRACK_LEN)
