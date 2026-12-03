// Chunky low-poly smoke/steam puffs shared by the train, the ferry and chimneys.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../world/env'
import { smoothstep } from '../world/noise'

const MAX = 720
const px = new Float32Array(MAX * 3)
const pv = new Float32Array(MAX * 3)
const age = new Float32Array(MAX)
const life = new Float32Array(MAX)
const size = new Float32Array(MAX)
const spin = new Float32Array(MAX)
const tint = new Float32Array(MAX * 3)
let count = 0
const _c = new THREE.Color()

export function emitPuff(p: THREE.Vector3, vx: number, vy: number, vz: number, s: number, lifetime: number, color: THREE.ColorRepresentation) {
  if (count >= MAX) return
  const i = count++
  px[i * 3] = p.x
  px[i * 3 + 1] = p.y
  px[i * 3 + 2] = p.z
  pv[i * 3] = vx
  pv[i * 3 + 1] = vy
  pv[i * 3 + 2] = vz
  age[i] = 0
  life[i] = lifetime
  size[i] = s
  spin[i] = Math.random() * 6.28
  _c.set(color)
  tint[i * 3] = _c.r
  tint[i * 3 + 1] = _c.g
  tint[i * 3 + 2] = _c.b
}

export function Puffs() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), [])
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, transparent: true, opacity: 0.88 }),
    [],
  )
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const m = ref.current
    let i = 0
    while (i < count) {
      age[i] += dt
      if (age[i] >= life[i]) {
        // swap-remove
        const j = --count
        for (let k = 0; k < 3; k++) {
          px[i * 3 + k] = px[j * 3 + k]
          pv[i * 3 + k] = pv[j * 3 + k]
          tint[i * 3 + k] = tint[j * 3 + k]
        }
        age[i] = age[j]
        life[i] = life[j]
        size[i] = size[j]
        spin[i] = spin[j]
        continue
      }
      const k = age[i] / life[i]
      // drift towards the wind, slow the initial kick
      const drag = Math.exp(-dt * 1.2)
      pv[i * 3] = env.wind.x + (pv[i * 3] - env.wind.x) * drag
      pv[i * 3 + 2] = env.wind.z + (pv[i * 3 + 2] - env.wind.z) * drag
      pv[i * 3 + 1] += (1.3 - pv[i * 3 + 1]) * (1 - drag)
      px[i * 3] += pv[i * 3] * dt
      px[i * 3 + 1] += pv[i * 3 + 1] * dt
      px[i * 3 + 2] += pv[i * 3 + 2] * dt
      const s = size[i] * (0.3 + 0.7 * Math.sqrt(Math.min(1, k * 2.2))) * (1 - smoothstep(0.55, 1, k))
      dummy.position.set(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])
      dummy.rotation.set(spin[i], spin[i] * 1.7 + age[i] * 0.4, 0)
      dummy.scale.setScalar(Math.max(0.001, s))
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
      m.setColorAt(i, _c.setRGB(tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2]))
      i++
    }
    m.count = count
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, 1 - 2)

  return <instancedMesh ref={ref} args={[geo, mat, MAX]} castShadow frustumCulled={false} />
}
