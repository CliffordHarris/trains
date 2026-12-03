import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { LAKE, POND, WATER_Y, groundHeight, trackDistance } from '../world/layout'
import { makeBird, makeCow, makeDuck, makeSheep, type Animal, type Bird } from '../world/builders'
import { play, rig, type ModelName, type Rig } from '../world/assets'
import { env, headingOf } from '../world/env'
import { damp, mulberry32 } from '../world/noise'

interface Wanderer {
  /** hand-built animal with swinging legs … */
  a?: Animal
  /** … or a rigged kit model with its own walk cycle */
  rig?: Rig
  root: THREE.Object3D
  mode: string
  /** pick a new spot to walk to */
  pick: () => [number, number]
  x: number
  z: number
  tx: number
  tz: number
  walking: boolean
  timer: number
  heading: number
  speed: number
  phase: number
  graze: number
}

function build() {
  const rnd = mulberry32(808)
  const root = new THREE.Group()
  const wanderers: Wanderer[] = []
  const base = { walking: false, heading: 0, phase: 0, graze: 0, mode: '' }
  const add = (a: Animal, pick: () => [number, number], speed: number, scale = 1) => {
    const [x, z] = pick()
    a.group.scale.setScalar(scale)
    root.add(a.group)
    wanderers.push({ ...base, a, root: a.group, pick, x, z, tx: x, tz: z, timer: rnd() * 8, heading: rnd() * 6.28, speed })
  }
  const addRig = (name: ModelName, height: number, pick: () => [number, number], speed: number) => {
    const [x, z] = pick()
    const r = rig(name, { height, yaw: Math.PI / 2 })
    root.add(r.root)
    wanderers.push({ ...base, rig: r, root: r.root, pick, x, z, tx: x, tz: z, timer: rnd() * 8, heading: rnd() * 6.28, speed })
  }
  // paddock on the farm
  const paddock = (): [number, number] => [-64 + rnd() * 28, 84 + rnd() * 13]
  for (let i = 0; i < 4; i++) add(makeCow(rnd), paddock, 0.55, 0.95 + rnd() * 0.15)
  for (let i = 0; i < 6; i++) add(makeSheep(), paddock, 0.6, 0.9 + rnd() * 0.2)
  // deer in the southern meadow, a few sheep loose on the east side
  const roam = (cx: number, cz: number, r: number) => (): [number, number] => {
    for (let k = 0; k < 20; k++) {
      const a = rnd() * 6.28
      const d = Math.sqrt(rnd()) * r
      const x = cx + Math.cos(a) * d
      const z = cz + Math.sin(a) * d
      if (groundHeight(x, z) > 0.4 && trackDistance(x, z) > 9) return [x, z]
    }
    return [cx, cz]
  }
  // deer in the southern meadow and the western woods, foxes on the forest edge
  for (let i = 0; i < 4; i++) addRig(i < 1 ? 'stag' : 'deer', i < 1 ? 2.5 : 2.0 + rnd() * 0.25, roam(62, 138, 17), 1.1)
  for (let i = 0; i < 3; i++) addRig(i === 0 ? 'stag' : 'deer', i === 0 ? 2.5 : 2.1, roam(-150, -5, 9), 1.1)
  for (let i = 0; i < 2; i++) addRig('fox', 0.85, roam(i ? 135 : -20, i ? -30 : 125, 14), 1.5)
  // dogs in the park, a cat near the station houses
  const park = (cx: number, cz: number, r: number, hole = 0) => (): [number, number] => {
    for (let k = 0; k < 20; k++) {
      const a = rnd() * 6.28
      const d = hole + Math.sqrt(rnd()) * (r - hole)
      const x = cx + Math.cos(a) * d
      const z = cz + Math.sin(a) * d
      if (groundHeight(x, z) > -0.05) return [x, z]
    }
    return [cx + hole + 1, cz]
  }
  for (let i = 0; i < 2; i++) addRig('shiba', 0.95, park(POND.x, POND.z, 15.5, 11), 1.7)
  addRig('cat', 0.6, park(20, 63, 5), 0.9)
  for (let i = 0; i < 4; i++) add(makeSheep(), roam(128, 70, 12), 0.6, 1)

  const ducks = Array.from({ length: 5 }, (_, i) => {
    const m = makeDuck(i % 2 === 0)
    root.add(m)
    return { m, r: 1.8 + rnd() * 3.4, a: rnd() * 6.28, speed: (0.25 + rnd() * 0.25) * (i % 2 ? 1 : -1), cx: POND.x + (rnd() - 0.5) * 2, cz: POND.z + (rnd() - 0.5) * 2 }
  })

  const birds: { b: Bird; flock: number; dx: number; dz: number; dy: number; phase: number }[] = []
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < 7; i++) {
      const b = makeBird()
      b.group.scale.setScalar(f === 1 ? 1.5 : 1.9)
      root.add(b.group)
      const row = Math.ceil(i / 2)
      birds.push({ b, flock: f, dx: -row * 1.8, dz: (i % 2 ? 1 : -1) * row * 1.5, dy: rnd() * 0.8, phase: rnd() * 6 })
    }
  }
  root.traverse((o) => {
    o.castShadow = true
  })
  // too small and too high to be worth a shadow pass each
  for (const b of birds) b.b.group.traverse((o) => (o.castShadow = false))
  for (const d of ducks) d.m.traverse((o) => (o.castShadow = false))
  return { root, wanderers, ducks, birds }
}

const FLOCKS = [
  { cx: 30, cz: -10, r: 95, y: 44, speed: 0.085 },
  { cx: LAKE.x, cz: LAKE.z, r: 30, y: 20, speed: -0.2 },
  { cx: 20, cz: -90, r: 60, y: 52, speed: 0.11 },
]

export function Animals() {
  const { root, wanderers, ducks, birds } = useMemo(build, [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const t = env.elapsed
    for (const w of wanderers) {
      w.timer -= dt
      if (w.walking) {
        const dx = w.tx - w.x
        const dz = w.tz - w.z
        const d = Math.hypot(dx, dz)
        if (d < 0.2 || w.timer < -30) {
          w.walking = false
          w.timer = 4 + Math.random() * 9
        } else {
          const step = Math.min(d, w.speed * dt)
          w.x += (dx / d) * step
          w.z += (dz / d) * step
          let dh = headingOf(dx, dz) - w.heading
          dh = Math.atan2(Math.sin(dh), Math.cos(dh))
          w.heading += dh * damp(3, dt)
          w.phase += w.speed * dt * 5
        }
      } else if (w.timer <= 0) {
        const [x, z] = w.pick()
        w.tx = x
        w.tz = z
        w.walking = true
        w.timer = 0
      }
      const grazing = !w.walking && Math.sin(t * 0.4 + w.tx) > -0.3 ? 1 : 0
      w.root.position.set(w.x, Math.max(0, groundHeight(w.x, w.z)), w.z)
      w.root.rotation.y = w.heading
      if (w.rig) {
        const mode = w.walking ? 'walk' : grazing ? 'eat' : 'idle'
        if (mode !== w.mode) {
          w.mode = mode
          play(w.rig, mode === 'walk' ? ['Walk'] : mode === 'eat' ? ['Eating', 'Idle_Eating', 'Idle_Headlow', 'Idle'] : ['Idle', 'Idle_2'], 0.4)
        }
        w.rig.mixer!.update(dt)
        continue
      }
      const a = w.a!
      w.graze += (grazing - w.graze) * damp(2, dt)
      a.head.rotation.z = -w.graze * 0.95 + Math.sin(t * 5 + w.tx) * 0.04 * w.graze
      const swing = w.walking ? Math.sin(w.phase) * 0.5 : 0
      a.legs[0].rotation.z = swing
      a.legs[1].rotation.z = -swing
      a.legs[2].rotation.z = -swing
      a.legs[3].rotation.z = swing
    }

    for (const d of ducks) {
      d.a += d.speed * dt
      const x = d.cx + Math.cos(d.a) * d.r
      const z = d.cz + Math.sin(d.a) * d.r
      d.m.position.set(x, WATER_Y + 0.03 + Math.sin(t * 2 + d.r) * 0.02, z)
      d.m.rotation.y = headingOf(-Math.sin(d.a) * Math.sign(d.speed), Math.cos(d.a) * Math.sign(d.speed))
    }

    for (const b of birds) {
      const F = FLOCKS[b.flock]
      const a = t * F.speed + b.flock * 2
      const dir = Math.sign(F.speed)
      const fx = -Math.sin(a) * dir
      const fz = Math.cos(a) * dir
      const cx = F.cx + Math.cos(a) * F.r
      const cz = F.cz + Math.sin(a) * F.r
      b.b.group.position.set(cx + fx * b.dx - fz * b.dz, F.y + b.dy + Math.sin(t * 0.5 + b.phase) * 1.2, cz + fz * b.dx + fx * b.dz)
      b.b.group.rotation.y = headingOf(fx, fz)
      const flap = Math.sin(t * 7 + b.phase) * 0.75
      b.b.wingL.rotation.x = flap
      b.b.wingR.rotation.x = -flap
    }
  })

  return <primitive object={root} />
}
