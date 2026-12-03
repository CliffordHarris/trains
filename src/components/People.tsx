// Townsfolk: walkers on the pavements, people waiting on the platform, and the main character.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CROSS_ROAD_S, FOUNTAIN, PLATFORM, POND, TRACK_Z, loopA, loopB, stationFloor } from '../world/layout'
import { Batch, SHIRTS } from '../world/builders'
import { play, rig, type ModelName, type Rig } from '../world/assets'
import { env, headingOf, hero, train } from '../world/env'
import { damp, mod, mulberry32, smoothstep } from '../world/noise'
import type { PolyPath } from '../world/path'
import { crossing } from './Traffic'

/** A Kenney mini character with its walk and idle clips. */
interface Person {
  rig: Rig
  group: THREE.Group
  mode: string
}
const FOLK: ModelName[] = [
  'mini_female_a', 'mini_female_b', 'mini_female_c', 'mini_female_d', 'mini_female_e', 'mini_female_f',
  'mini_male_b', 'mini_male_c', 'mini_male_d', 'mini_male_e', 'mini_male_f',
]
const HERO: ModelName = 'mini_male_a'

function makePerson(name: ModelName, height: number): Person {
  const r = rig(name, { height, yaw: Math.PI / 2 })
  return { rig: r, group: r.root, mode: '' }
}
/** Walk or stand; `rate` scales the clip so the feet keep up with the ground speed. */
function animate(p: Person, mode: string, dt: number, rate = 1) {
  if (mode !== p.mode) {
    p.mode = mode
    play(p.rig, [mode, 'idle'], 0.25)
  }
  p.rig.mixer!.update(dt * rate)
}

interface Walker {
  fig: Person
  path: PolyPath
  off: number
  dir: 1 | -1
  s: number
  speed: number
  phase: number
  moving: number
  umbrella?: THREE.Object3D
}
interface Stroller {
  fig: Person
  a: number
  dir: number
  r: number
  phase: number
  umbrella?: THREE.Object3D
}
interface Idler {
  fig: Person
  base: number
  seed: number
  umbrella?: THREE.Object3D
}

function makeUmbrella(color: string) {
  const b = new Batch()
  b.add(new THREE.ConeGeometry(0.95, 0.38, 8), color, [0.05, 2.75, 0])
  b.cyl(0.02, 0.02, 1.3, 0.25, 2.1, 0.3, '#333', 4)
  const m = b.mesh()
  m.scale.setScalar(0.001)
  return m
}

const _p = new THREE.Vector3()
const _t = new THREE.Vector3()

function build() {
  const rnd = mulberry32(31337)
  const root = new THREE.Group()
  const walkers: Walker[] = []
  const strollers: Stroller[] = []
  const idlers: Idler[] = []
  const person = () => makePerson(FOLK[Math.floor(rnd() * FOLK.length)], 1.6 + rnd() * 0.22)
  const umbrellaFor = (fig: Person, chance = 0.65) => {
    if (rnd() > chance) return undefined
    const u = makeUmbrella(SHIRTS[Math.floor(rnd() * SHIRTS.length)])
    fig.group.add(u)
    return u
  }

  const addWalkers = (path: PolyPath, n: number, off: number) => {
    for (let i = 0; i < n; i++) {
      const fig = person()
      root.add(fig.group)
      walkers.push({
        fig,
        path,
        off: (rnd() < 0.5 ? -1 : 1) * (off + rnd() * 0.5),
        dir: rnd() < 0.5 ? 1 : -1,
        s: rnd() * path.len,
        speed: 1.15 + rnd() * 0.7,
        phase: rnd() * 6,
        moving: 1,
        umbrella: umbrellaFor(fig),
      })
    }
  }
  addWalkers(loopA, 16, 5.1)
  addWalkers(loopB, 12, 5.7)

  for (let i = 0; i < 4; i++) {
    const fig = person()
    root.add(fig.group)
    strollers.push({ fig, a: rnd() * 6.28, dir: i % 2 ? 1 : -1, r: 12.1 + rnd() * 0.7, phase: rnd() * 6, umbrella: umbrellaFor(fig) })
  }

  // waiting passengers and people in the plaza: [x, z, facing]
  const north = Math.PI / 2
  const spots: [number, number, number][] = [
    [29, 43.8, north], [36.5, 44.6, north + 0.3], [48, 43.6, north], [52.5, 45.2, north - 0.4],
    [59, 43.9, north], [63.5, 44.4, north + 0.2], [64.2, 45.0, north - 2.6], [73, 44, north],
    [66, 62.6, north], [67.4, 63.0, north + 0.5], [47.2, 66.2, -1.0], [56, 59.8, 2.4],
  ]
  for (const [x, z, face] of spots) {
    const fig = person()
    fig.group.position.set(x, stationFloor(x, z), z)
    root.add(fig.group)
    // the canopy keeps people on the platform dry
    idlers.push({ fig, base: face, seed: rnd() * 10, umbrella: z > PLATFORM.z1 ? umbrellaFor(fig, 0.8) : undefined })
  }
  return { root, walkers, strollers, idlers }
}

function setUmbrella(u: THREE.Object3D | undefined, k: number) {
  if (u) u.scale.setScalar(Math.max(0.001, k))
}

export function People() {
  const { root, walkers, strollers, idlers } = useMemo(build, [])
  const wet = useMemo(() => ({ k: 0 }), [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    wet.k += ((Math.max(env.rain, env.snow * 0.6) > 0.3 ? 1 : 0) - wet.k) * damp(2, dt)

    for (const w of walkers) {
      let go = 1
      if (w.path === loopB) {
        for (let k = 0; k < 2; k++) {
          if (!crossing.closed[k]) continue
          const dc = mod((CROSS_ROAD_S[k] - w.s) * w.dir, w.path.len)
          if (dc > 4.6 && dc < 7.5) go = 0
        }
      }
      w.moving += (go - w.moving) * damp(6, dt)
      const v = w.speed * w.moving
      w.s = w.path.wrap(w.s + w.dir * v * dt)
      w.phase += v * dt * 4.2
      w.path.at(w.s, _p)
      w.path.tan(w.s, _t)
      const x = _p.x - _t.z * w.off
      const z = _p.z + _t.x * w.off
      const y = w.path === loopB ? 0.2 * (1 - smoothstep(2.2, 3.4, Math.abs(z - TRACK_Z))) : 0
      w.fig.group.position.set(x, y, z)
      w.fig.group.rotation.y = headingOf(_t.x * w.dir, _t.z * w.dir)
      animate(w.fig, w.moving > 0.4 ? 'walk' : 'idle', dt, w.moving > 0.4 ? w.speed / 1.45 : 1)
      setUmbrella(w.umbrella, wet.k)
    }

    for (const s of strollers) {
      const v = 1.1
      s.a += (s.dir * v * dt) / s.r
      s.phase += v * dt * 4.2
      s.fig.group.position.set(POND.x + Math.cos(s.a) * s.r, 0.06, POND.z + Math.sin(s.a) * s.r)
      s.fig.group.rotation.y = headingOf(-Math.sin(s.a) * s.dir, Math.cos(s.a) * s.dir)
      animate(s.fig, 'walk', dt, 0.8)
      setUmbrella(s.umbrella, wet.k)
    }

    for (const p of idlers) {
      const t = env.elapsed + p.seed
      p.fig.group.rotation.y = p.base + Math.sin(t * 0.35) * 0.35
      animate(p.fig, 'idle', dt, 0.8 + (p.seed % 1) * 0.4)
      setUmbrella(p.umbrella, wet.k)
    }
  })

  return (
    <>
      <primitive object={root} />
      <Hero />
    </>
  )
}

// ---------------------------------------------------------------- hero ----

type HeroState = 'wait' | 'board' | 'ride' | 'alight' | 'stroll' | 'pause'
const WAIT_SPOT: [number, number] = [41.2, 44.0]
/** Walk taken between trains. `pause` = seconds to stand there looking at `look`. */
const STROLL: { p: [number, number]; pause?: number; look?: [number, number] }[] = [
  { p: [34, 45.8] }, { p: [34, 47.6] }, { p: [34, 51] }, { p: [36.5, 56.5] },
  { p: [45.8, 60], pause: 7, look: [FOUNTAIN.x, FOUNTAIN.z] },
  { p: [43, 60.6] }, { p: [42.6, 65] }, { p: [46.5, 66.7] }, { p: [53.5, 66.7] }, { p: [58, 65] }, { p: [63, 63.3] },
  { p: [65.6, 62.9], pause: 5, look: [66, 60] },
  { p: [58, 65] }, { p: [53.5, 66.7] }, { p: [46.5, 66.7] }, { p: [42.6, 65] }, { p: [38, 58] },
  { p: [34, 51] }, { p: [34, 47.6] }, { p: [34, 45.8] }, { p: WAIT_SPOT },
]

function Hero() {
  const { fig, marker, group } = useMemo(() => {
    const fig = makePerson(HERO, 1.9)
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb703', emissiveIntensity: 1.6, flatShading: true }),
    )
    const group = new THREE.Group()
    group.add(fig.group, marker)
    hero.pos.set(WAIT_SPOT[0], PLATFORM.y, WAIT_SPOT[1])
    return { fig, marker, group }
  }, [])
  const st = useMemo(
    () => ({ state: 'wait' as HeroState, idx: 0, timer: 0, phase: 0, heading: Math.PI / 2, left: false, moving: 0 }),
    [],
  )

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const pos = hero.pos
    let wantHeading = st.heading
    let moving = 0
    let wave = 0

    /** Walk towards (x, z); returns true on arrival. */
    const walkTo = (x: number, z: number, speed = 1.6) => {
      const dx = x - pos.x
      const dz = z - pos.z
      const d = Math.hypot(dx, dz)
      if (d < 0.12) return true
      const step = Math.min(d, speed * dt)
      pos.x += (dx / d) * step
      pos.z += (dz / d) * step
      wantHeading = headingOf(dx, dz)
      moving = 1
      return false
    }

    switch (st.state) {
      case 'wait':
        wantHeading = Math.PI / 2
        pos.y = PLATFORM.y
        if (train.phase === 'dwell' && train.dwell > 4.5 && train.dwell < 9.5) st.state = 'board'
        break
      case 'board': {
        const arrived = walkTo(train.seat.x, train.seat.z, 1.9)
        pos.y += ((pos.z < PLATFORM.z0 ? train.seat.y : PLATFORM.y) - pos.y) * damp(12, dt)
        if (arrived) {
          st.state = 'ride'
          st.left = false
        }
        break
      }
      case 'ride':
        pos.copy(train.seat)
        wantHeading = train.seatHeading - Math.PI / 2 + Math.sin(env.elapsed * 0.3) * 0.5
        wave = 1
        if (train.phase === 'run' && train.v > 3) st.left = true
        if (st.left && train.phase === 'dwell' && train.dwell < 10) st.state = 'alight'
        break
      case 'alight': {
        const arrived = walkTo(WAIT_SPOT[0], WAIT_SPOT[1], 1.9)
        pos.y += ((pos.z < PLATFORM.z0 ? train.seat.y : PLATFORM.y) - pos.y) * damp(12, dt)
        if (arrived) {
          st.state = 'stroll'
          st.idx = 0
        }
        break
      }
      case 'stroll': {
        const wp = STROLL[st.idx]
        if (walkTo(wp.p[0], wp.p[1])) {
          if (wp.pause) {
            st.state = 'pause'
            st.timer = wp.pause
          } else if (++st.idx >= STROLL.length) st.state = 'wait'
        }
        pos.y = stationFloor(pos.x, pos.z)
        break
      }
      case 'pause': {
        const wp = STROLL[st.idx]
        if (wp.look) wantHeading = headingOf(wp.look[0] - pos.x, wp.look[1] - pos.z)
        st.timer -= dt
        if (st.timer <= 0) {
          st.idx++
          st.state = 'stroll'
        }
        break
      }
    }

    // turn smoothly
    let dh = wantHeading - st.heading
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    st.heading += dh * damp(st.state === 'ride' ? 20 : 9, dt)
    st.moving += (moving - st.moving) * damp(10, dt)
    st.phase += moving * dt * 6.5

    fig.group.position.copy(pos)
    fig.group.rotation.y = st.heading
    animate(fig, st.moving > 0.3 ? 'walk' : wave ? 'emote-yes' : 'idle', dt, st.moving > 0.3 ? 1.15 : 1)
    marker.position.set(pos.x, pos.y + 2.65 + Math.sin(env.elapsed * 2.4) * 0.12, pos.z)
    marker.rotation.y = env.elapsed * 1.5

    hero.heading = st.heading
    hero.riding = st.state === 'ride'
  })

  return <primitive object={group} />
}
