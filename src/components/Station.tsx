import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { FOUNTAIN, PLATFORM, STAIRS, STATION } from '../world/layout'
import { StaticSet, roofGeo } from '../world/builders'
import { makeClockTexture, makeSignTexture } from '../world/materials'
import { env } from '../world/env'

const BRICK = '#c46a4a'
const STONE = '#b9b2a4'
const SLATE = '#56606c'
const IRON = '#2f5d50'
const WOOD = '#8a5a35'

function build() {
  const set = new StaticSet()
  const b = set.solid
  const P = PLATFORM
  const cx = (P.x0 + P.x1) / 2
  const pz = (P.z0 + P.z1) / 2
  const pw = P.x1 - P.x0

  // platform
  b.box(pw, P.y, P.z1 - P.z0, cx, P.y / 2, pz, '#cfc9bb')
  b.box(pw, 0.06, 0.5, cx, P.y - 0.02, P.z0 + 0.25, '#8f8a80')
  b.box(pw, 0.02, 0.22, cx, P.y + 0.012, P.z0 + 0.75, '#f0c93a')
  for (const x of [P.x0 - 1.5, P.x1 + 1.5]) b.box(3, 0.1, P.z1 - P.z0, x, P.y / 2 - 0.02, pz, '#cfc9bb', 0, [0, 0, x < cx ? 0.31 : -0.31])

  // stairs from platform down to the plaza
  const S = STAIRS
  for (let i = 0; i < 4; i++) {
    const top = P.y * (1 - (i + 1) / 5)
    b.box(S.x1 - S.x0, top, 0.76, (S.x0 + S.x1) / 2, top / 2, S.z0 + 0.38 + i * 0.75, STONE)
  }
  for (const x of [S.x0, S.x1]) b.box(0.25, 1.5, 3.2, x, 0.75, S.z0 + 1.6, STONE)

  // main building
  const B = STATION
  const bx = (B.x0 + B.x1) / 2
  const bz = (B.z0 + B.z1) / 2
  const bw = B.x1 - B.x0
  const bd = B.z1 - B.z0
  b.box(bw + 0.5, 1.0, bd + 0.4, bx, 0.5, bz, STONE)
  b.box(bw, 5.6, bd, bx, 3.8, bz, BRICK)
  b.box(bw + 0.3, 0.3, bd + 0.3, bx, 6.6, bz, '#e6dcc6')
  b.add(roofGeo(bd + 1.6, 3.0, bw + 1.2), SLATE, [bx, 6.75, bz], [0, Math.PI / 2, 0])
  for (const x of [B.x0 + 4, B.x1 - 4]) b.box(0.9, 2.2, 0.9, x, 9.3, bz, BRICK).box(1.1, 0.2, 1.1, x, 10.45, bz, STONE)
  // clock tower
  const tz = B.z0 + 2.1
  b.box(4.2, 12.6, 4.2, bx, 6.3, tz, BRICK)
  b.box(4.6, 0.35, 4.6, bx, 12.6, tz, '#e6dcc6')
  b.add(new THREE.ConeGeometry(3.3, 3.4, 4), SLATE, [bx, 14.45, tz], [0, Math.PI / 4, 0])
  b.cyl(0.04, 0.04, 1.4, bx, 16.6, tz, '#d4a843', 5)
  // windows + doors, both long sides
  for (const side of [-1, 1]) {
    const z = side < 0 ? B.z0 - 0.02 : B.z1 + 0.02
    for (let i = 0; i < 7; i++) {
      const x = B.x0 + 2.4 + i * 3.2
      if (Math.abs(x - bx) < 2.6) continue
      if (i === 1 || i === 5) {
        b.box(1.7, 2.9, 0.14, x, 2.4, z, '#5a3d2b')
        set.glow.box(1.1, 0.7, 0.18, x, 3.3, z, '#fff')
      } else {
        b.box(1.9, 2.5, 0.1, x, 3.7, z, '#e6dcc6')
        set.glow.box(1.5, 2.1, 0.16, x, 3.7, z, '#fff')
      }
    }
  }
  // main entrance facing the plaza
  b.box(3.4, 3.6, 0.2, bx, 2.75, B.z1 + 0.02, '#e6dcc6')
  b.box(2.6, 3.1, 0.26, bx, 2.5, B.z1 + 0.02, '#5a3d2b')
  set.glow.box(2.2, 0.8, 0.3, bx, 4.0, B.z1 + 0.02, '#fff')
  for (let i = 0; i < 4; i++) {
    const top = 0.95 * (1 - (i + 1) / 5)
    b.box(7, top, 0.7, bx, top / 2, B.z1 + 0.55 + i * 0.7, STONE)
  }
  set.glow.box(1.0, 1.6, 0.14, bx, 8.0, tz - 2.12, '#fff')
  set.glow.box(1.0, 1.6, 0.14, bx, 8.0, tz + 2.12, '#fff')

  // platform canopy
  const cz = P.z0 + 2.75
  b.box(pw - 3, 0.18, 5.6, cx, 4.62, cz, IRON)
  b.box(pw - 3, 0.1, 5.9, cx, 4.76, cz, '#e6dcc6')
  for (const z of [P.z0 - 0.05, P.z0 + 5.55]) {
    for (let x = P.x0 + 2; x < P.x1 - 1.5; x += 1.3) b.box(0.9, 0.45, 0.06, x + 0.3, 4.35, z, x % 2.6 < 1.3 ? '#e6dcc6' : IRON)
  }
  for (let x = P.x0 + 3; x <= P.x1 - 3; x += 6.25) {
    b.cyl(0.11, 0.13, 3.65, x, P.y + 1.83, P.z0 + 1.5, IRON, 8)
    b.box(0.12, 0.12, 4.6, x, 4.45, cz, IRON)
    b.box(0.1, 0.9, 0.1, x, 4.2, P.z0 + 1.9, IRON, 0, [0.8, 0, 0])
  }
  for (let x = P.x0 + 6; x <= P.x1 - 5; x += 11) {
    b.cyl(0.02, 0.02, 0.4, x, 4.35, cz, '#222', 4)
    set.lampBulb(x, 4.1, cz, P.y, 0.2, 5)
  }

  // benches, luggage, planters
  const bench = (x: number, z: number, y: number, ry = 0) => {
    const c = Math.cos(ry)
    const s = Math.sin(ry)
    b.box(2.0, 0.1, 0.5, x, y + 0.45, z, WOOD, ry)
    b.box(2.0, 0.5, 0.08, x - s * 0.24, y + 0.75, z + c * 0.24, WOOD, ry)
    for (const d of [-0.8, 0.8]) b.box(0.1, 0.45, 0.45, x + c * d, y + 0.22, z - s * d, '#333', ry)
  }
  for (const x of [25, 42, 58, 67, 74]) bench(x, P.z1 - 0.5, P.y)
  // luggage trolley
  b.box(1.8, 0.1, 1.0, 70.5, P.y + 0.4, 44.6, '#44484e')
  b.box(0.08, 1.1, 1.0, 71.4, P.y + 0.9, 44.6, '#44484e')
  b.box(0.7, 0.5, 0.45, 70.2, P.y + 0.7, 44.5, '#b3402f')
  b.box(0.6, 0.4, 0.5, 70.9, P.y + 0.65, 44.7, '#2f6f8f')
  b.box(0.55, 0.3, 0.4, 70.3, P.y + 1.1, 44.55, '#d9a441')
  for (const x of [P.x0 + 1.2, P.x1 - 1.2, 46, 54]) {
    const z = x > 40 && x < 60 ? P.z1 - 0.6 : P.z0 + 4.6
    b.box(1.1, 0.5, 1.1, x, P.y + 0.25, z, '#9c6b4a')
    b.ball(0.6, x, P.y + 0.8, z, '#4f9a45', [1, 0.7, 1])
    b.ball(0.16, x + 0.3, P.y + 1.08, z + 0.2, '#f25c7a').ball(0.16, x - 0.25, P.y + 1.1, z - 0.1, '#ffd447').ball(0.15, x, P.y + 1.15, z + 0.3, '#fff')
  }

  // white fence along the far side of the track through town
  for (let x = 6; x <= 94; x += 2) {
    b.box(0.14, 1.0, 0.14, x, 0.5, 36.9, '#f1ead8')
  }
  b.box(88, 0.1, 0.08, 50, 0.8, 36.9, '#f1ead8').box(88, 0.1, 0.08, 50, 0.45, 36.9, '#f1ead8')

  // water tower for the engine
  const wx = -8
  const wz = 45.6
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.22, 4.4, 0.22, wx + dx * 1.1, 2.2, wz + dz * 1.1, '#6b4a2f')
  b.cyl(1.9, 1.9, 2.6, wx, 5.7, wz, '#9b6b43', 12)
  b.cyl(1.94, 1.94, 0.12, wx, 5.0, wz, '#44484e', 12).cyl(1.94, 1.94, 0.12, wx, 6.4, wz, '#44484e', 12)
  b.add(new THREE.ConeGeometry(2.2, 1.1, 12), '#6f4a30', [wx, 7.55, wz])
  b.box(0.2, 0.2, 2.6, wx, 4.6, wz - 2.4, '#44484e', 0, [-0.35, 0, 0])

  // plaza: fountain, lamps, benches
  const F = FOUNTAIN
  b.cyl(2.8, 3.0, 0.55, F.x, 0.27, F.z, STONE, 16)
  b.cyl(2.45, 2.45, 0.1, F.x, 0.55, F.z, '#4fa3d1', 16)
  b.cyl(0.35, 0.5, 1.5, F.x, 1.0, F.z, STONE, 8)
  b.cyl(1.1, 0.4, 0.3, F.x, 1.85, F.z, STONE, 10)
  b.cyl(0.95, 0.95, 0.06, F.x, 2.0, F.z, '#4fa3d1', 10)
  for (const [x, z] of [[40, 58.5], [60, 58.5], [40, 66.5], [60, 66.5], [28, 62], [72, 62]] as [number, number][]) {
    b.cyl(0.08, 0.12, 3.6, x, 1.8, z, IRON, 8)
    b.cyl(0.3, 0.1, 0.25, x, 3.7, z, IRON, 8)
    set.lampBulb(x, 3.45, z, 0, 0.24, 6.5)
  }
  bench(44.5, 62.5, 0, Math.PI / 2)
  bench(55.5, 62.5, 0, -Math.PI / 2)
  bench(50, 68, 0, Math.PI)
  // kiosk
  b.box(2.4, 2.2, 2.0, 66, 1.1, 60, '#2f6f8f')
  b.box(3.0, 0.15, 2.8, 66, 2.35, 60, '#f1ead8')
  for (let i = -2; i <= 2; i++) b.box(0.55, 0.16, 2.82, 66 + i * 0.6, 2.36, 60, i % 2 === 0 ? '#d1495b' : '#f1ead8')
  set.glow.box(1.8, 0.9, 0.1, 66, 1.5, 61.0, '#fff')

  return set.toGroup()
}

function Clock({ position, rotationY }: { position: [number, number, number]; rotationY: number }) {
  const hour = useRef<THREE.Mesh>(null!)
  const minute = useRef<THREE.Mesh>(null!)
  const tex = useMemo(makeClockTexture, [])
  const hands = useMemo(() => {
    const h = new THREE.BoxGeometry(0.1, 0.62, 0.03)
    h.translate(0, 0.27, 0)
    const m = new THREE.BoxGeometry(0.07, 0.95, 0.03)
    m.translate(0, 0.42, 0)
    return { h, m }
  }, [])
  useFrame(() => {
    hour.current.rotation.z = -((env.time % 12) / 12) * Math.PI * 2
    minute.current.rotation.z = -(env.time % 1) * Math.PI * 2
  })
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh>
        <circleGeometry args={[1.25, 24]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.35} />
      </mesh>
      <mesh ref={hour} geometry={hands.h} position-z={0.03}>
        <meshStandardMaterial color="#1c1c1c" />
      </mesh>
      <mesh ref={minute} geometry={hands.m} position-z={0.05}>
        <meshStandardMaterial color="#1c1c1c" />
      </mesh>
    </group>
  )
}

function Sign({ position, rotationY, width }: { position: [number, number, number]; rotationY: number; width: number }) {
  const tex = useMemo(() => makeSignTexture('MAPLE JUNCTION'), [])
  return (
    <mesh position={position} rotation-y={rotationY}>
      <planeGeometry args={[width, (width * 96) / 512]} />
      <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.25} />
    </mesh>
  )
}

const DROPS = 40
function FountainSpray() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    for (let i = 0; i < DROPS; i++) {
      const jet = i % 8
      const a = (jet / 8) * Math.PI * 2
      const t = (env.elapsed * 0.9 + i / DROPS + jet * 0.37) % 1
      const r = 0.2 + t * 1.7
      dummy.position.set(FOUNTAIN.x + Math.cos(a) * r, 2.0 + 3.4 * t - 4.6 * t * t, FOUNTAIN.z + Math.sin(a) * r)
      dummy.scale.setScalar(0.09 + 0.05 * Math.sin(i * 7.1))
      dummy.updateMatrix()
      ref.current.setMatrixAt(i, dummy.matrix)
    }
    ref.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, DROPS]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#cfeaff" emissive="#9fd0ff" emissiveIntensity={0.25} flatShading />
    </instancedMesh>
  )
}

export function Station() {
  const group = useMemo(build, [])
  const B = STATION
  const bx = (B.x0 + B.x1) / 2
  const tz = B.z0 + 2.1
  return (
    <>
      <primitive object={group} />
      <Clock position={[bx, 10.7, tz - 2.13]} rotationY={Math.PI} />
      <Clock position={[bx, 10.7, tz + 2.13]} rotationY={0} />
      <Sign position={[bx, 3.95, PLATFORM.z0 - 0.1]} rotationY={Math.PI} width={7.5} />
      <Sign position={[bx, 5.85, B.z1 + 0.13]} rotationY={0} width={9} />
      <pointLight position={[35, 4, 44.5]} color="#ffd9a0" distance={26} decay={1.6} ref={lightRef(0)} />
      <pointLight position={[65, 4, 44.5]} color="#ffd9a0" distance={26} decay={1.6} ref={lightRef(1)} />
      <StationLights />
      <FountainSpray />
    </>
  )
}

const lights: (THREE.PointLight | null)[] = [null, null]
const lightRef = (i: number) => (l: THREE.PointLight | null) => {
  lights[i] = l
}
function StationLights() {
  useFrame(() => {
    for (const l of lights) if (l) l.intensity = env.lamps * 55
  })
  return null
}
