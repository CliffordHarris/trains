import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CITY, PAVED, T_CELL, T_SEG, T_SIZE, WATER_Y, inRect, isTunnelMouth, terrain } from '../world/layout'
import { env } from '../world/env'
import { fbm, noise2, smoothstep } from '../world/noise'

const NV = T_SEG + 1

function build() {
  const pos = new Float32Array(NV * NV * 3)
  for (let iz = 0; iz < NV; iz++) {
    for (let ix = 0; ix < NV; ix++) {
      const i = iz * NV + ix
      pos[i * 3] = -T_SIZE / 2 + ix * T_CELL
      pos[i * 3 + 1] = terrain.heights[i]
      pos[i * 3 + 2] = -T_SIZE / 2 + iz * T_CELL
    }
  }
  const index: number[] = []
  for (let iz = 0; iz < T_SEG; iz++) {
    for (let ix = 0; ix < T_SEG; ix++) {
      const a = iz * NV + ix
      const b = a + 1
      const c = a + NV
      const d = c + 1
      // alternate the diagonal so the low-poly facets don't all lean the same way
      const tris = (ix + iz) % 2 === 0 ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]]
      for (const [p, q, r] of tris) if (!isTunnelMouth(p, q, r)) index.push(p, q, r)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()

  const nor = geo.attributes.normal.array as Float32Array
  const base = new Float32Array(NV * NV * 3)
  const snowy = new Float32Array(NV * NV * 3)
  const c = new THREE.Color()
  const grassA = new THREE.Color('#6fae4e')
  const grassB = new THREE.Color('#4c9140')
  const grassHigh = new THREE.Color('#8a9a58')
  const rock = new THREE.Color('#8b857b')
  const rockDark = new THREE.Color('#6f6a63')
  const sand = new THREE.Color('#d8c690')
  const bed = new THREE.Color('#5f7468')
  const paving = new THREE.Color('#b9b5ab')
  const snow = new THREE.Color('#f4f7fb')
  for (let i = 0; i < NV * NV; i++) {
    const x = pos[i * 3]
    const h = pos[i * 3 + 1]
    const z = pos[i * 3 + 2]
    const ny = nor[i * 3 + 1]
    const n = noise2(x * 0.09, z * 0.09)
    const patch = fbm(x * 0.03 + 40, z * 0.03, 3)
    c.copy(grassA).lerp(grassB, smoothstep(-0.4, 0.4, patch))
    c.lerp(grassHigh, smoothstep(5, 14, h))
    const steep = 1 - smoothstep(0.62, 0.8, ny)
    c.lerp(n > 0 ? rock : rockDark, Math.max(steep, smoothstep(15, 22, h + n * 2)))
    c.lerp(snow, smoothstep(25, 29, h + n * 2.5))
    if (inRect(x, z, PAVED) && h > -0.2 && h < 0.2) c.copy(paving).multiplyScalar(0.96 + 0.04 * n)
    else if (inRect(x, z, CITY) && h > -0.2 && h < 0.25) c.multiplyScalar(1.04)
    c.lerp(sand, 1 - smoothstep(WATER_Y + 0.25, WATER_Y + 0.8, h))
    c.lerp(bed, 1 - smoothstep(WATER_Y - 2.5, WATER_Y - 0.2, h))
    base[i * 3] = c.r
    base[i * 3 + 1] = c.g
    base[i * 3 + 2] = c.b
    // version with snow lying on everything that isn't steep or under water
    const cover = smoothstep(0.55, 0.85, ny) * smoothstep(WATER_Y + 0.1, WATER_Y + 0.6, h)
    c.lerp(snow, cover * 0.92)
    snowy[i * 3] = c.r
    snowy[i * 3 + 1] = c.g
    snowy[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(base.slice(), 3))
  return { geo, base, snowy }
}

export function Terrain() {
  const { geo, base, snowy } = useMemo(build, [])
  const applied = useRef(0)
  useFrame(() => {
    const target = env.snowCover
    if (Math.abs(target - applied.current) < 0.012) return
    applied.current = target
    const attr = geo.attributes.color as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    for (let i = 0; i < arr.length; i++) arr[i] = base[i] + (snowy[i] - base[i]) * target
    attr.needsUpdate = true
  })
  return (
    <mesh geometry={geo} receiveShadow castShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.95} />
    </mesh>
  )
}
