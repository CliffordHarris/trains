// Fine particle effects (three.quarks): embers from the chimney, sparks off the wheels under
// braking, and the campfire. The big faceted smoke puffs stay in Puffs.tsx.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  ApplyForce,
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ConeEmitter,
  ConstantColor,
  ConstantValue,
  Gradient,
  IntervalValue,
  Noise,
  ParticleSystem,
  PiecewiseBezier,
  RenderMode,
  SizeOverLife,
  Vector3 as QVector3,
  Vector4 as QVector4,
  type Behavior,
} from 'three.quarks'
import { RAIL_Y, groundHeight } from '../world/layout'
import { env, train } from '../world/env'
import { clamp, damp } from '../world/noise'
import { CAMP } from './City'

/** A soft round dot, drawn once. */
function dotTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const white = new ConstantColor(new QVector4(1, 1, 1, 1))
const shrink = () => new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.95, 0.6, 0), 0]]))
const grow = () => new SizeOverLife(new PiecewiseBezier([[new Bezier(0.35, 0.8, 1, 1.15), 0]]))
/** Colours above 1 are picked up by the bloom pass, so hot particles glow. */
const hot = (alpha: [number, number][]) =>
  new ColorOverLife(
    new Gradient(
      [
        [new QVector3(5, 3.6, 1.4), 0],
        [new QVector3(4, 1.5, 0.25), 0.45],
        [new QVector3(1.4, 0.18, 0.02), 1],
      ],
      alpha,
    ),
  )

function build() {
  const map = dotTexture()
  const glow = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  const haze = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  const batch = new BatchedRenderer()
  const root = new THREE.Group()
  root.add(batch)

  const rates: Record<string, ConstantValue> = {}
  const system = (
    name: string,
    o: {
      material: THREE.Material
      life: [number, number]
      speed: [number, number]
      size: [number, number]
      cone: { radius: number; angle: number }
      behaviors: Behavior[]
      max?: number
      stretched?: boolean
    },
  ) => {
    rates[name] = new ConstantValue(0)
    const ps = new ParticleSystem({
      looping: true,
      duration: 1,
      worldSpace: true,
      startLife: new IntervalValue(o.life[0], o.life[1]),
      startSpeed: new IntervalValue(o.speed[0], o.speed[1]),
      startSize: new IntervalValue(o.size[0], o.size[1]),
      startColor: white,
      emissionOverTime: rates[name],
      shape: new ConeEmitter({ radius: o.cone.radius, angle: o.cone.angle, thickness: 1 }),
      material: o.material,
      renderMode: o.stretched ? RenderMode.StretchedBillBoard : RenderMode.BillBoard,
      speedFactor: o.stretched ? 0.05 : 0,
      renderOrder: 6,
      behaviors: o.behaviors,
    })
    batch.addSystem(ps)
    root.add(ps.emitter)
    return ps.emitter
  }
  const up = new QVector3(0, 1, 0)

  // glowing cinders thrown up with the exhaust when the engine works hard
  const embers = system('embers', {
    material: glow,
    life: [0.9, 2.2],
    speed: [3.5, 7],
    size: [0.07, 0.15],
    cone: { radius: 0.16, angle: 0.3 },
    behaviors: [hot([[1, 0], [1, 0.55], [0, 1]]), shrink(), new ApplyForce(up, new ConstantValue(-2.4)), new Noise(new ConstantValue(0.6), new ConstantValue(1.6))],
  })
  // streaks off the driving wheels when the brakes bite
  const brakes = [-1, 1].map((side) =>
    system(`brake${side}`, {
      material: glow,
      life: [0.18, 0.5],
      speed: [3, 8],
      size: [0.05, 0.1],
      cone: { radius: 0.05, angle: 0.5 },
      behaviors: [hot([[1, 0], [0.9, 0.6], [0, 1]]), shrink(), new ApplyForce(up, new ConstantValue(-9))],
      stretched: true,
    }),
  )
  // the campfire: flames, a few sparks, and a thin column of smoke
  const flames = system('flames', {
    material: glow,
    life: [0.4, 0.85],
    speed: [0.8, 1.8],
    size: [0.28, 0.5],
    cone: { radius: 0.17, angle: 0.14 },
    behaviors: [
      new ColorOverLife(
        new Gradient(
          [
            [new QVector3(2.6, 1.7, 0.5), 0],
            [new QVector3(2.2, 0.7, 0.08), 0.5],
            [new QVector3(0.8, 0.08, 0.0), 1],
          ],
          [[0, 0], [0.4, 0.15], [0.3, 0.6], [0, 1]],
        ),
      ),
      shrink(),
    ],
  })
  const fireSparks = system('fireSparks', {
    material: glow,
    life: [1, 2.4],
    speed: [1.2, 2.6],
    size: [0.04, 0.08],
    cone: { radius: 0.15, angle: 0.35 },
    behaviors: [hot([[1, 0], [1, 0.5], [0, 1]]), new Noise(new ConstantValue(0.8), new ConstantValue(1.2))],
  })
  const wind = new QVector3(1, 0, 0)
  const smoke = system('smoke', {
    material: haze,
    life: [3, 5],
    speed: [0.8, 1.3],
    size: [0.7, 1.2],
    cone: { radius: 0.12, angle: 0.12 },
    behaviors: [
      new ColorOverLife(new Gradient([[new QVector3(0.5, 0.5, 0.52), 0], [new QVector3(0.72, 0.72, 0.74), 1]], [[0, 0], [0.3, 0.2], [0.18, 0.7], [0, 1]])),
      grow(),
      new ApplyForce(wind, new ConstantValue(0.35)),
    ],
  })
  for (const e of [embers, flames, fireSparks, smoke]) e.rotation.x = -Math.PI / 2
  return { root, batch, rates, embers, brakes, flames, fireSparks, smoke, wind }
}

const _f = new THREE.Vector3()
const _r = new THREE.Vector3()
const _p = new THREE.Vector3()
/** Driving axles, metres ahead of the middle of the engine. */
const AXLES = [-0.55, 1.0, 2.55]

export function Sparks() {
  const fx = useMemo(build, [])
  const state = useMemo(() => ({ v: train.v, braking: 0, placed: false }), [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const { rates } = fx

    // cinders show best after dark; by day only a few escape
    fx.embers.position.copy(train.chimney)
    rates.embers.value = train.v > 1 ? train.effort * (8 + 60 * env.lamps) * (1 - train.tunnel * 0.5) : 0

    // braking: how hard is the train slowing down?
    const accel = (train.v - state.v) / Math.max(dt, 1e-3)
    state.v = train.v
    const want = train.v > 1.2 ? clamp((-accel - 0.7) / 1.3, 0, 1) : 0
    state.braking += (want - state.braking) * damp(8, dt)
    _f.set(Math.cos(train.heading), 0, -Math.sin(train.heading))
    _r.set(-_f.z, 0, _f.x)
    fx.brakes.forEach((e, i) => {
      const side = i ? 1 : -1
      // hop between the axles so every wheel throws some
      const x = AXLES[Math.floor(Math.random() * AXLES.length)] - 0.5
      e.position.copy(train.pos).addScaledVector(_f, x).addScaledVector(_r, side * 0.78)
      e.position.y = RAIL_Y + 0.06
      // thrown back along the rail, a little up and out
      _p.copy(e.position).addScaledVector(_f, -1).addScaledVector(_r, side * 0.25)
      _p.y += 0.3
      e.lookAt(_p)
      rates[`brake${side}`].value = state.braking * 110
    })

    if (CAMP.found) {
      if (!state.placed) {
        state.placed = true
        const y = groundHeight(CAMP.x, CAMP.z)
        fx.flames.position.set(CAMP.x, y + 0.22, CAMP.z)
        fx.fireSparks.position.set(CAMP.x, y + 0.5, CAMP.z)
        fx.smoke.position.set(CAMP.x, y + 0.9, CAMP.z)
      }
      // rain damps the fire down
      const fire = 1 - 0.7 * env.rain
      rates.flames.value = 24 * fire
      rates.fireSparks.value = 5 * fire
      rates.smoke.value = 4 + 4 * env.rain
      const w = env.wind.length()
      if (w > 0.001) fx.wind.set(env.wind.x / w, 0, env.wind.z / w)
    }
    fx.batch.update(dt)
  })

  return <primitive object={fx.root} />
}
