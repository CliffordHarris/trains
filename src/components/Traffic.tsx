// Cars, buses and the two level crossings (barriers drop when the train is near).
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CROSS_ROAD_S, CROSS_TRACK_S, CROSS_X, TRACK_LEN, TRACK_Z, loopA, loopB } from '../world/layout'
import { Batch, poolMesh } from '../world/builders'
import { matBlink, matHeadlight, matTail } from '../world/materials'
import { instances, matrixAt, model, rig, type ModelName } from '../world/assets'
import { env, headingOf, train } from '../world/env'
import { clamp, damp, mod, mulberry32, smoothstep } from '../world/noise'
import type { PolyPath } from '../world/path'
import { TRAIN_TAIL } from './Train'

/** Is the level crossing (0 = west, 1 = east) closed to road traffic right now? */
export const crossing = { closed: [false, false], arm: [0, 0] }
function updateCrossings(dt: number) {
  for (let i = 0; i < 2; i++) {
    const ahead = mod(CROSS_TRACK_S[i] - train.s, TRACK_LEN)
    const behind = mod(train.s - CROSS_TRACK_S[i], TRACK_LEN)
    crossing.closed[i] = ahead < 14 + train.v * 2.6 || behind < TRAIN_TAIL + 6
    crossing.arm[i] += ((crossing.closed[i] ? 1 : 0) - crossing.arm[i]) * damp(3, dt)
  }
}

interface Agent {
  group: THREE.Group
  wheels: THREE.Object3D[]
  wheelR: number
  path: PolyPath
  dir: 1 | -1
  s: number
  v: number
  vmax: number
  len: number
}

/** Kenney Car Kit models and how long each should be in the scene. */
const CARS: [ModelName, number][] = [
  ['sedan', 4.3], ['sedan_sports', 4.3], ['hatchback_sports', 4.5], ['suv', 4.6], ['suv_luxury', 4.8], ['taxi', 4.5],
  ['van', 4.7], ['truck', 4.9], ['truck_flat', 4.8], ['sedan', 4.3], ['suv', 4.6], ['taxi', 4.5],
]
const BIG: [ModelName, number][] = [['delivery_van', 5.7], ['garbage_truck', 6.1], ['firetruck', 6.3], ['ambulance', 5.7], ['delivery_flat', 5.7], ['police_car', 4.9]]

/** Both lamps of a pair in one mesh; stretched across the car by scale.z. */
const lampGeo = (() => {
  const b = new Batch()
  for (const z of [-0.5, 0.5]) b.box(0.08, 0.14, 0.16, 0, 0, z, '#fff')
  return b.mesh().geometry
})()

function makeCar(name: ModelName, len: number) {
  const r = rig(name, { length: len, yaw: Math.PI / 2 })
  const wheels: THREE.Object3D[] = []
  r.inner.traverse((o) => {
    if (!o.name.startsWith('wheel')) return
    wheels.push(o)
    // the body's shadow already covers them
    o.traverse((w) => (w.castShadow = false))
  })
  // lamps that come on at dusk, and a pool of light on the road ahead
  const wid = r.size.z
  const head = new THREE.Mesh(lampGeo, matHeadlight)
  head.position.set(len / 2 + 0.02, r.size.y * 0.36, 0)
  const tail = new THREE.Mesh(lampGeo, matTail)
  tail.position.set(-len / 2 - 0.02, r.size.y * 0.38, 0)
  head.scale.z = tail.scale.z = wid * 0.6
  r.root.add(head, tail, poolMesh([[len / 2 + 3.2, 0.07, 0, 3.4]]))
  return { group: r.root, wheels, wheelR: r.size.y * 0.19, len }
}

const _p = new THREE.Vector3()
const _t = new THREE.Vector3()

function build() {
  const rnd = mulberry32(555)
  const root = new THREE.Group()
  const lanes: Agent[][] = []
  const addLane = (path: PolyPath, dir: 1 | -1, n: number, big: number) => {
    const lane: Agent[] = []
    for (let i = 0; i < n; i++) {
      const [name, len] = i < big ? BIG[Math.floor(rnd() * BIG.length)] : CARS[Math.floor(rnd() * CARS.length)]
      const car = makeCar(name, len)
      root.add(car.group)
      lane.push({
        ...car,
        path,
        dir,
        s: ((i + rnd() * 0.6) / n) * path.len,
        v: 6,
        vmax: (i < big ? 6.5 : 7.5) + rnd() * 3,
      })
    }
    // keep them ordered in the direction of travel
    lane.sort((a, b) => (a.s - b.s) * dir)
    lanes.push(lane)
  }
  addLane(loopA, 1, 6, 1)
  addLane(loopA, -1, 6, 1)
  addLane(loopB, 1, 5, 1)
  addLane(loopB, -1, 5, 1)

  // parked cars along the kerbs
  const parked = new Map<string, { name: ModelName; len: number; at: THREE.Matrix4[] }>()
  const park = (x: number, z: number, ry: number) => {
    const [name, len] = CARS[Math.floor(rnd() * CARS.length)]
    const e = parked.get(name) ?? { name, len, at: [] }
    e.at.push(matrixAt(x, 0.05, z, ry + (rnd() < 0.5 ? 0 : Math.PI)))
    parked.set(name, e)
  }
  for (const x of [12, 18.5, 31, 62, 68.5, 81, 87.5]) if (rnd() < 0.8) park(x, -28 + (rnd() < 0.5 ? -4.6 : 4.6), 0)
  for (const z of [-48, -41, -14, -7.5]) if (rnd() < 0.8) park(50 + (rnd() < 0.5 ? -4.6 : 4.6), z, Math.PI / 2)
  for (const [x, z, ry] of [[20, 57.5, 0], [80, 57.5, 0], [8, 77.4, 0], [92, 77.4, 0], [-6.5, 62, Math.PI / 2], [106.5, 58, Math.PI / 2]] as const) park(x, z, ry)
  for (const e of parked.values()) root.add(instances(model(e.name, { length: e.len, yaw: Math.PI / 2 }), e.at))

  // crossing gates: one barrier for each approach
  const arms: { pivot: THREE.Group; index: number }[] = []
  const statics = new Batch()
  const lights = new Batch()
  CROSS_X.forEach((x, index) => {
    for (const side of [-1, 1]) {
      // side -1: north of the track, serving southbound traffic (which keeps to the west half)
      const gx = x + side * 4.3
      const gz = TRACK_Z + side * 5.2
      statics.cyl(0.12, 0.14, 1.3, gx, 0.65, gz, '#d9d4c8', 8)
      statics.box(0.5, 0.5, 0.5, gx, 0.25, gz, '#44484e')
      // warning cross + lamps
      statics.cyl(0.06, 0.06, 3.4, gx + side * 0.9, 1.7, gz, '#d9d4c8', 6)
      statics.box(1.5, 0.16, 0.05, gx + side * 0.9, 3.2, gz, '#f4f1e8', 0, [0, 0, 0.7])
      statics.box(1.5, 0.16, 0.05, gx + side * 0.9, 3.2, gz, '#f4f1e8', 0, [0, 0, -0.7])
      lights.ball(0.14, gx + side * 0.9 - 0.3, 2.6, gz - side * 0.06, '#fff')
      lights.ball(0.14, gx + side * 0.9 + 0.3, 2.6, gz - side * 0.06, '#fff')
      const pivot = new THREE.Group()
      pivot.position.set(gx, 1.15, gz)
      const arm = new Batch()
      for (let i = 0; i < 6; i++) arm.box(0.72, 0.12, 0.1, -side * (0.36 + i * 0.72), 0, 0, i % 2 === 0 ? '#d1392b' : '#f4f1e8')
      arm.box(0.5, 0.3, 0.2, side * 0.35, 0, 0, '#44484e')
      pivot.add(arm.mesh())
      pivot.userData.side = side
      root.add(pivot)
      arms.push({ pivot, index })
    }
  })
  root.add(statics.mesh())
  const lm = lights.mesh(matBlink)
  lm.castShadow = false
  root.add(lm)
  return { root, lanes, arms }
}

export function Traffic() {
  const { root, lanes, arms } = useMemo(build, [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    updateCrossings(dt)
    for (const { pivot, index } of arms) {
      // raised = pointing up, lowered = across the road
      pivot.rotation.z = -pivot.userData.side * (1 - crossing.arm[index]) * 1.45
    }
    const anyClosed = crossing.closed[0] || crossing.closed[1]
    matBlink.emissiveIntensity = anyClosed && Math.sin(env.elapsed * 9) > 0 ? 5 : 0

    const wet = 1 - 0.25 * Math.max(env.rain, env.snow)
    for (const lane of lanes) {
      const n = lane.length
      for (let i = 0; i < n; i++) {
        const c = lane[i]
        const L = c.path.len
        const ahead = lane[(i + 1) % n]
        const gap = mod((ahead.s - c.s) * c.dir, L) - (c.len + ahead.len) / 2
        let limit = n > 1 ? gap - 2.6 : 999
        if (c.path === loopB) {
          for (let k = 0; k < 2; k++) {
            if (!crossing.closed[k]) continue
            const dc = mod((CROSS_ROAD_S[k] - c.s) * c.dir, L)
            if (dc > 5.2 && dc < 45) limit = Math.min(limit, dc - 7.2 - c.len / 2)
          }
        }
        const target = Math.min(c.vmax * wet, Math.sqrt(Math.max(0, 2 * 4.5 * limit)))
        c.v += clamp(target - c.v, -11 * dt, 3.2 * dt)
        if (c.v < 0.02) c.v = 0
        c.s = c.path.wrap(c.s + c.dir * c.v * dt)

        c.path.at(c.s, _p)
        c.path.tan(c.s, _t)
        const dx = _t.x * c.dir
        const dz = _t.z * c.dir
        // keep right
        const x = _p.x - dz * 1.72
        const z = _p.z + dx * 1.72
        let y = 0.05
        if (c.path === loopB) y += 0.27 * (1 - smoothstep(2.6, 5.6, Math.abs(z - TRACK_Z)))
        c.group.position.set(x, y, z)
        c.group.rotation.y = headingOf(dx, dz)
        const roll = (c.v * dt) / c.wheelR
        for (const w of c.wheels) w.rotation.x += roll
      }
    }
  }, -1)

  return <primitive object={root} />
}
