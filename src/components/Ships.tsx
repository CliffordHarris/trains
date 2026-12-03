import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { LAKE, WATER_Y } from '../world/layout'
import { Batch, makeFerry, makeFigure, makeRowboat, makeSailboat } from '../world/builders'
import { env, headingOf } from '../world/env'
import { mulberry32 } from '../world/noise'
import { emitPuff } from './Puffs'
import { JETTY } from './City'

interface Boat {
  group: THREE.Group
  cx: number
  cz: number
  a: number
  b: number
  angle: number
  speed: number
  heel: number
  smoke?: number
}

function build() {
  const rnd = mulberry32(4)
  const root = new THREE.Group()
  const boats: Boat[] = []
  const add = (group: THREE.Group, cx: number, cz: number, a: number, b: number, speed: number, heel: number, smoke?: number) => {
    root.add(group)
    boats.push({ group, cx, cz, a, b, angle: rnd() * 6.28, speed, heel, smoke })
  }
  add(makeSailboat('#f7f4ea', '#2f6f8f'), LAKE.x, LAKE.z, 19, 13.5, 0.07, 0.1)
  add(makeSailboat('#f2a65a', '#b3402f'), LAKE.x + 2, LAKE.z - 1, 12, 8, -0.09, 0.1)
  add(makeFerry(), LAKE.x, LAKE.z, 27, 20.5, -0.045, 0.02, 0)
  // out at sea
  add(makeSailboat('#f7f4ea', '#3f7d5a'), 0, 0, 212, 212, 0.012, 0.1)
  const big = makeFerry()
  big.scale.setScalar(1.7)
  add(big, 0, 0, 240, 240, -0.006, 0.02, 0)

  // rowboat tied up at the jetty, and someone fishing
  const row = makeRowboat()
  row.position.set(JETTY.x + 1.5, WATER_Y + 0.1, JETTY.z + 2.2)
  row.rotation.y = 0.3
  row.name = 'rowboat'
  root.add(row)
  const angler = makeFigure({ shirt: '#3f7d5a', pants: '#3d405b', skin: '#e0ac69', hair: '#b0b0b0', hat: '#c9b79c' })
  angler.group.position.set(JETTY.x + 0.35, 0.12 - 0.82 * 0.92, JETTY.z)
  angler.group.rotation.y = Math.PI
  angler.armL.rotation.z = 1.1
  angler.armR.rotation.z = 1.1
  angler.group.add(new Batch().box(3.0, 0.035, 0.035, 1.75, 1.75, 0.2, '#6b4a2f', 0, [0, 0, 0.45]).cyl(0.004, 0.004, 2.4, 3.1, 1.2, 0.2, '#ddd', 3).mesh())
  root.add(angler.group)
  return { root, boats, row }
}

const _p = new THREE.Vector3()

export function Ships() {
  const { root, boats, row } = useMemo(build, [])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const t = env.elapsed
    const chop = 1 + env.storm * 2
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i]
      b.angle += b.speed * dt
      const x = b.cx + Math.cos(b.angle) * b.a
      const z = b.cz + Math.sin(b.angle) * b.b
      const dir = Math.sign(b.speed)
      const tx = -Math.sin(b.angle) * b.a * dir
      const tz = Math.cos(b.angle) * b.b * dir
      b.group.position.set(x, WATER_Y + 0.02 + Math.sin(t * 1.3 + i) * 0.05 * chop, z)
      b.group.rotation.set(Math.sin(t * 1.1 + i * 2) * 0.03 * chop + b.heel, headingOf(tx, tz), Math.sin(t * 0.9 + i) * 0.015 * chop)
      if (b.smoke !== undefined) {
        b.smoke += dt * 2.2
        if (b.smoke > 1) {
          b.smoke = 0
          const s = b.group.scale.x
          const h = b.group.rotation.y
          _p.set(x + Math.cos(h) * -1.6 * s, WATER_Y + 4.6 * s, z - Math.sin(h) * -1.6 * s)
          emitPuff(_p, 0, 1.8, 0, (0.5 + Math.random() * 0.3) * s, 3.2, '#b9b9b9')
        }
      }
    }
    row.position.y = WATER_Y + 0.1 + Math.sin(t * 1.5) * 0.04 * chop
    row.rotation.z = Math.sin(t * 1.2) * 0.05 * chop
  })
  return <primitive object={root} />
}
