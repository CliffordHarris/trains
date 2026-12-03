import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { WATER_Y } from '../world/layout'
import { env } from '../world/env'

const SIZE = 440
const SEG = 110

/** One sheet of gently rolling low-poly water for the lake, river, pond and sea. */
export function Water() {
  const mesh = useRef<THREE.Mesh>(null!)
  const { geo, outer, mat } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG)
    geo.rotateX(-Math.PI / 2)
    const s = new THREE.Shape()
    const R = 2600
    s.moveTo(-R, -R); s.lineTo(R, -R); s.lineTo(R, R); s.lineTo(-R, R); s.closePath()
    const hole = new THREE.Path()
    const r = SIZE / 2
    hole.moveTo(-r, -r); hole.lineTo(-r, r); hole.lineTo(r, r); hole.lineTo(r, -r); hole.closePath()
    s.holes.push(hole)
    const outer = new THREE.ShapeGeometry(s)
    outer.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshStandardMaterial({
      color: '#3f93c9',
      roughness: 0.18,
      metalness: 0.15,
      flatShading: true,
      transparent: true,
      opacity: 0.86,
    })
    return { geo, outer, mat }
  }, [])

  useFrame(() => {
    const t = env.elapsed
    const pos = geo.attributes.position as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    const amp = 0.07 + env.storm * 0.12 + env.rain * 0.04
    for (let i = 0; i < arr.length; i += 3) {
      const x = arr[i]
      const z = arr[i + 2]
      // fade the waves out towards the edge so it meets the flat outer sea
      const edge = Math.min(1, (SIZE / 2 - Math.max(Math.abs(x), Math.abs(z))) / 30)
      arr[i + 1] = (Math.sin(x * 0.21 + t * 1.3) + Math.sin(z * 0.17 - t * 1.05) + Math.sin((x + z) * 0.11 + t * 0.7)) * amp * edge
    }
    pos.needsUpdate = true
    mat.color.set('#3f93c9').lerp(_gray, env.overcast * 0.6)
  })

  return (
    <group position-y={WATER_Y}>
      <mesh ref={mesh} geometry={geo} material={mat} receiveShadow />
      <mesh geometry={outer} material={mat} />
    </group>
  )
}
const _gray = new THREE.Color('#5d7f93')
