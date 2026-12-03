// The star of the show: a 4-6-0 steam locomotive, tender, two coaches and an open observation car.
// It is built by hand (rather than from a kit model) so that everything on it can work:
// spoked wheels and rods turn, the exhaust beats in time with the wheels, doors open at the platform.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CROSS_TRACK_S, RAIL_Y, STOP_S, TRACK_LEN, bridges, track, tunnelFactor, tunnels, wrapTrack } from '../world/layout'
import { Batch } from '../world/builders'
import { makeSignTexture, matHeadlight, matLamp, matTail } from '../world/materials'
import { play, rig } from '../world/assets'
import { env, headingOf, train } from '../world/env'
import { clamp, damp, mod } from '../world/noise'
import { useStore } from '../store'
import { emitPuff } from './Puffs'

type V3 = [number, number, number]
const X_AXIS: V3 = [0, 0, Math.PI / 2]
const Z_AXIS: V3 = [Math.PI / 2, 0, 0]

const GREEN = '#1c6a48'
const DKGREEN = '#145238'
const BLACK = '#1f2227'
const IRON = '#33373d'
const RED = '#b3282d'
const MAROON = '#8a2a35'
const CREAM = '#f3e6c6'
const ROOF = '#4d535b'
const WOOD = '#b98b5a'

/* ---------- materials: glossy paint, polished brass and steel pick up the sky reflections ---------- */
const matPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12 })
const matBrass = new THREE.MeshStandardMaterial({ color: '#e0ae45', roughness: 0.24, metalness: 0.95 })
const matSteel = new THREE.MeshStandardMaterial({ color: '#c3c9d1', roughness: 0.3, metalness: 0.9 })
/** carriage and cab windows: dark and reflective by day, lit from inside at night */
const matGlass = new THREE.MeshStandardMaterial({ color: '#17222c', roughness: 0.06, metalness: 0.7, emissive: '#ffd49a', emissiveIntensity: 0 })
const matFire = new THREE.MeshStandardMaterial({ color: '#2a1208', emissive: '#ff5a14', emissiveIntensity: 1 })
// The headlamp's shaft of light: an additive shell that is brightest seen face-on and melts away
// at its silhouette and along its length, so it reads as a soft glow rather than a solid cone.
const matBeam = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color('#ffe9b8') }, uOpacity: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute float fade;
    varying float vFade;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFade = fade;
      vN = normalMatrix * normal;
      vV = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vFade;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float face = abs(dot(normalize(vN), normalize(vV)));
      gl_FragColor = vec4(uColor * (uOpacity * vFade * pow(face, 2.2)), 1.0);
    }
  `,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
})

interface Kit {
  paint: Batch
  brass: Batch
  steel: Batch
  glass: Batch
}
const kit = (): Kit => ({ paint: new Batch(), brass: new Batch(), steel: new Batch(), glass: new Batch() })
function kitMeshes(k: Kit) {
  const out: THREE.Mesh[] = []
  if (!k.paint.empty) out.push(k.paint.mesh(matPaint))
  if (!k.brass.empty) out.push(k.brass.mesh(matBrass))
  if (!k.steel.empty) out.push(k.steel.mesh(matSteel))
  if (!k.glass.empty) {
    const g = k.glass.mesh(matGlass)
    g.castShadow = false
    out.push(g)
  }
  return out
}

function plate(text: string, w: number, h: number, bg: string, fg: string) {
  const tex = makeSignTexture(text, bg, fg)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.3 }))
  m.castShadow = false
  return m
}
/** The same plate on both sides of a vehicle. */
function plates(group: THREE.Group, text: string, w: number, h: number, x: number, y: number, z: number, bg: string, fg = '#e9c46a') {
  const a = plate(text, w, h, bg, fg)
  a.position.set(x, y, z)
  const b = plate(text, w, h, bg, fg)
  b.position.set(x, y, -z)
  b.rotation.y = Math.PI
  group.add(a, b)
}

/* ---------- wheels: two instanced meshes for the whole train ---------- */

const DRIVER_R = 0.72
const CRANK = 0.3

function driverGeo() {
  const b = new Batch()
  b.add(new THREE.TorusGeometry(DRIVER_R - 0.06, 0.065, 8, 32), '#c9ced6')
  b.cyl(DRIVER_R + 0.03, DRIVER_R + 0.03, 0.03, 0, 0, -0.06, '#aeb4bc', 32, Z_AXIS)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    b.box(DRIVER_R - 0.08, 0.055, 0.07, Math.cos(a) * (DRIVER_R / 2 - 0.02), Math.sin(a) * (DRIVER_R / 2 - 0.02), 0, RED, 0, [0, 0, a])
  }
  b.cyl(0.15, 0.15, 0.2, 0, 0, 0, RED, 14, Z_AXIS)
  b.cyl(0.07, 0.07, 0.24, 0, 0, 0, '#c9ced6', 10, Z_AXIS)
  // balance weight opposite the crank pin
  b.add(new THREE.CylinderGeometry(DRIVER_R - 0.12, DRIVER_R - 0.12, 0.08, 14, 1, false, -0.7, 1.4), RED, [0, 0, 0], [Math.PI / 2, 0, Math.PI / 2])
  // crank pin
  b.cyl(0.075, 0.075, 0.3, CRANK, 0, 0.12, '#c9ced6', 10, Z_AXIS)
  return b.build()
}
/** Unit-radius carrying wheel, scaled per instance. */
function wheelGeo() {
  const b = new Batch()
  b.add(new THREE.TorusGeometry(0.9, 0.11, 8, 22), '#c9ced6')
  b.cyl(1.06, 1.06, 0.06, 0, 0, -0.12, '#aeb4bc', 22, Z_AXIS)
  b.cyl(0.84, 0.84, 0.16, 0, 0, 0, IRON, 20, Z_AXIS)
  b.cyl(0.3, 0.3, 0.3, 0, 0, 0.04, '#5b6068', 12, Z_AXIS)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4
    b.cyl(0.14, 0.14, 0.2, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0, '#17191c', 8, Z_AXIS)
  }
  return b.build()
}

interface WheelDef {
  v: number
  x: number
  z: number
  r: number
  driver: boolean
}

interface Vehicle {
  group: THREE.Group
  /** centre, as distance behind the loco centre */
  offset: number
  /** half the distance between the points that follow the rails */
  bogie: number
  doorsA?: THREE.Object3D
  doorsB?: THREE.Object3D
}

function buffers(k: Kit, x: number, dir: 1 | -1) {
  for (const z of [-0.72, 0.72]) {
    k.paint.cyl(0.07, 0.07, 0.34, x + dir * 0.17, 0.98, z, BLACK, 8, X_AXIS)
    k.steel.cyl(0.17, 0.17, 0.06, x + dir * 0.36, 0.98, z, '#fff', 14, X_AXIS)
  }
  k.steel.box(0.3, 0.09, 0.07, x + dir * 0.15, 0.8, 0, '#fff')
}

/* ---------- locomotive ---------- */

const DRIVER_X = [-0.9, 0.55, 2.0]
const ROD_L = 1.6
const CYL_REAR = 2.55
/** loco-local spots that things come out of */
const CHIMNEY: V3 = [3.4, 4.02, 0]
const WHISTLE: V3 = [-1.0, 3.5, 0.32]
const DRAINS: V3[] = [[3.35, 0.5, 1.22], [3.35, 0.5, -1.22]]
const VALVE: V3 = [-0.55, 3.3, 0]

function makeLoco(defs: WheelDef[]) {
  const group = new THREE.Group()
  const k = kit()
  const p = k.paint
  // frames, running boards, splashers
  p.box(7.3, 0.3, 1.25, 0.15, 0.98, 0, BLACK)
  p.box(5.7, 0.07, 2.24, 0.95, 1.24, 0, BLACK)
  for (const z of [-1.12, 1.12]) k.brass.box(5.7, 0.045, 0.035, 0.95, 1.24, z, '#fff')
  for (const x of DRIVER_X) {
    for (const z of [-0.88, 0.88]) {
      p.box(1.15, 0.26, 0.34, x, 1.4, z, GREEN)
      k.brass.box(1.17, 0.035, 0.36, x, 1.54, z, '#fff')
    }
  }
  // boiler, bands, firebox
  p.cyl(0.84, 0.84, 4.4, 0.9, 2.1, 0, GREEN, 30, X_AXIS)
  for (const x of [-0.95, 0.15, 1.25, 2.35]) k.brass.cyl(0.862, 0.862, 0.07, x, 2.1, 0, '#fff', 30, X_AXIS)
  p.box(1.25, 1.2, 1.5, -0.75, 1.7, 0, DKGREEN)
  // smokebox, door, saddle
  p.cyl(0.885, 0.885, 0.95, 3.5, 2.1, 0, BLACK, 30, X_AXIS)
  p.cyl(0.52, 0.76, 0.12, 4.02, 2.1, 0, IRON, 26, X_AXIS)
  k.brass.cyl(0.79, 0.79, 0.035, 3.985, 2.1, 0, '#fff', 30, X_AXIS)
  k.steel.box(0.04, 0.07, 0.95, 4.1, 2.1, 0, '#fff', 0, [0.6, 0, 0])
  k.steel.cyl(0.09, 0.09, 0.08, 4.1, 2.1, 0, '#fff', 10, X_AXIS)
  for (const y of [1.8, 2.4]) p.box(0.06, 0.07, 0.36, 4.03, y, 0.62, BLACK)
  p.box(0.95, 0.8, 1.15, 3.45, 1.32, 0, BLACK)
  // chimney with a brass cap
  p.cyl(0.3, 0.46, 0.2, CHIMNEY[0], 3.0, 0, BLACK, 18)
  p.cyl(0.24, 0.3, 0.85, CHIMNEY[0], 3.5, 0, BLACK, 18)
  k.brass.cyl(0.36, 0.26, 0.18, CHIMNEY[0], 3.93, 0, '#fff', 18)
  // domes, safety valves, whistle
  k.brass.cyl(0.34, 0.38, 0.42, 1.6, 3.1, 0, '#fff', 20)
  k.brass.add(new THREE.SphereGeometry(0.34, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#fff', [1.6, 3.3, 0], [0, 0, 0], [1, 0.8, 1])
  p.cyl(0.28, 0.32, 0.36, 0.3, 3.05, 0, GREEN, 18)
  p.add(new THREE.SphereGeometry(0.28, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), GREEN, [0.3, 3.22, 0], [0, 0, 0], [1, 0.7, 1])
  for (const z of [-0.14, 0.14]) k.brass.cyl(0.05, 0.07, 0.36, VALVE[0], 3.08, z, '#fff', 8)
  k.brass.cyl(0.035, 0.035, 0.4, WHISTLE[0], 3.2, WHISTLE[2], '#fff', 8)
  k.brass.cyl(0.075, 0.075, 0.16, WHISTLE[0], 3.42, WHISTLE[2], '#fff', 10)
  // handrails, pipes
  for (const z of [-0.93, 0.93]) {
    k.steel.cyl(0.024, 0.024, 4.7, 1.0, 2.62, z, '#fff', 6, X_AXIS)
    for (const x of [-1.0, 0.4, 1.8, 3.2]) k.steel.cyl(0.02, 0.02, 0.16, x, 2.58, z * 0.96, '#fff', 5, [z > 0 ? 0.9 : -0.9, 0, 0])
    k.brass.cyl(0.04, 0.04, 2.4, 1.5, 1.42, z * 0.78, '#fff', 6, X_AXIS)
  }
  // cab: panelled sides, arched roof, glass
  p.box(2.0, 1.05, 2.24, -2.2, 1.78, 0, GREEN)
  p.box(2.0, 0.26, 2.24, -2.2, 3.08, 0, GREEN)
  for (const x of [-3.14, -2.2, -1.26]) for (const z of [-1.06, 1.06]) p.box(0.13, 0.66, 0.13, x, 2.63, z, GREEN)
  p.box(0.1, 0.66, 2.0, -1.25, 2.63, 0, GREEN)
  p.box(0.08, 1.0, 2.24, -3.16, 1.78, 0, GREEN)
  for (const z of [-1.125, 1.125]) {
    k.brass.box(2.04, 0.05, 0.03, -2.2, 2.3, z, '#fff')
    k.brass.box(2.04, 0.05, 0.03, -2.2, 1.3, z, '#fff')
  }
  for (const z of [-1.08, 1.08]) for (const x of [-2.67, -1.73]) k.glass.box(0.8, 0.66, 0.04, x, 2.63, z, '#fff')
  for (const z of [-0.55, 0.55]) k.glass.cyl(0.25, 0.25, 0.05, -1.19, 2.72, z, '#fff', 14, X_AXIS)
  p.add(new THREE.CylinderGeometry(1.36, 1.36, 2.6, 18, 1, false, 0.52, Math.PI - 1.04), BLACK, [-2.2, 2.32, 0], X_AXIS)
  p.box(2.6, 0.05, 2.34, -2.2, 3.22, 0, BLACK)
  p.box(1.9, 0.08, 2.0, -2.2, 1.26, 0, WOOD)
  for (const z of [-1.16, 1.16]) for (const y of [0.45, 0.85]) p.box(0.5, 0.05, 0.26, -2.2, y, z, IRON)
  // cylinders, slide bars
  for (const z of [-1.06, 1.06]) {
    p.cyl(0.31, 0.31, 0.95, CYL_REAR + 0.475, DRIVER_R, z, BLACK, 18, X_AXIS)
    k.brass.cyl(0.32, 0.32, 0.05, CYL_REAR + 0.97, DRIVER_R, z, '#fff', 18, X_AXIS)
    k.brass.cyl(0.32, 0.32, 0.05, CYL_REAR - 0.02, DRIVER_R, z, '#fff', 18, X_AXIS)
    p.box(0.7, 0.3, 0.36, CYL_REAR + 0.45, 1.12, z * 0.94, BLACK)
    for (const y of [DRIVER_R - 0.17, DRIVER_R + 0.17]) k.steel.box(0.95, 0.045, 0.07, CYL_REAR - 0.5, y, z, '#fff')
  }
  // buffer beam, cow-catcher, lamps
  p.box(0.22, 0.5, 2.3, 3.88, 0.95, 0, RED)
  buffers(k, 3.98, 1)
  for (let i = -3; i <= 3; i++) p.box(1.0, 0.07, 0.14, 4.28, 0.42, i * 0.3, IRON, 0, [0, 0, -0.5])
  p.box(0.12, 0.12, 2.0, 4.66, 0.18, 0, IRON)
  p.box(0.36, 0.42, 0.36, 3.7, 3.24, 0, BLACK)
  p.box(0.1, 0.24, 0.1, 3.7, 2.98, 0, BLACK)
  k.brass.cyl(0.21, 0.21, 0.06, 3.9, 3.24, 0, '#fff', 16, X_AXIS)
  for (const z of [-0.82, 0.82]) p.box(0.18, 0.2, 0.18, 3.98, 1.32, z, BLACK)
  group.add(...kitMeshes(k))

  const lenses = new Batch().cyl(0.17, 0.17, 0.05, 3.93, 3.24, 0, '#fff', 16, X_AXIS)
  for (const z of [-0.82, 0.82]) lenses.cyl(0.07, 0.07, 0.04, 4.08, 1.32, z, '#fff', 10, X_AXIS)
  const lens = lenses.mesh(matHeadlight)
  lens.castShadow = false
  group.add(lens)

  // glowing firebox under the cab
  const fire = new Batch().box(0.9, 0.3, 0.95, -1.45, 0.82, 0, '#fff').mesh(matFire)
  fire.castShadow = false
  const fireLight = new THREE.PointLight('#ff7a2a', 0, 8, 1.6)
  fireLight.position.set(-1.5, 0.75, 0)
  group.add(fire, fireLight)

  plates(group, 'No. 7', 0.95, 0.3, -2.2, 1.78, 1.127, DKGREEN)

  // headlamp beam: a real spot light plus a faint visible cone
  const spot = new THREE.SpotLight('#ffe7b0', 0, 70, 0.36, 1, 2)
  spot.position.set(3.95, 3.24, 0)
  spot.target.position.set(30, -1, 0)
  // the visible beam: brightest at the lamp, gone before it reaches the ground
  const beam = new THREE.ConeGeometry(1.25, 10, 20, 8, true).translate(0, -5, 0)
  {
    const pos = beam.attributes.position
    const fade = new Float32Array(pos.count)
    for (let i = 0; i < pos.count; i++) fade[i] = Math.pow(1 + pos.getY(i) / 10, 1.6)
    beam.setAttribute('fade', new THREE.BufferAttribute(fade, 1))
  }
  const cone = new THREE.Mesh(beam.rotateZ(Math.PI / 2), matBeam)
  cone.position.set(3.95, 3.24, 0)
  cone.rotation.z = -0.05
  cone.renderOrder = 5
  group.add(spot, spot.target, cone)

  // crew
  const driver = rig('mini_male_c', { height: 1.55, yaw: Math.PI / 2 })
  driver.root.position.set(-2.3, 1.3, 0.42)
  play(driver, ['idle'], 0)
  group.add(driver.root)

  // motion: coupling rod, connecting rod, crosshead and piston rod on each side
  const motion = [-1, 1].map((side) => {
    const z = side * 1.0
    const coupling = new Batch().box(DRIVER_X[2] - DRIVER_X[0] + 0.3, 0.13, 0.06, 0, 0, 0, '#fff').mesh(matSteel)
    for (const x of DRIVER_X) coupling.add(new Batch().cyl(0.11, 0.11, 0.07, x - DRIVER_X[1], 0, 0, '#fff', 10, Z_AXIS).mesh(matSteel))
    const con = new Batch().box(ROD_L, 0.12, 0.06, 0, 0, 0, '#fff').cyl(0.12, 0.12, 0.08, -ROD_L / 2, 0, 0, '#fff', 10, Z_AXIS).mesh(matSteel)
    const cross = new Batch().box(0.24, 0.3, 0.12, 0, 0, 0, '#fff').mesh(matSteel)
    const piston = new Batch().cyl(0.045, 0.045, 1, 0, 0, 0, '#fff', 8, X_AXIS).mesh(matSteel)
    coupling.position.z = z
    con.position.z = side * 1.07
    cross.position.z = side * 1.06
    piston.position.z = side * 1.06
    group.add(coupling, con, cross, piston)
    return { side, coupling, con, cross, piston }
  })

  for (const z of [-0.86, 0.86]) {
    for (const x of DRIVER_X) defs.push({ v: 0, x, z, r: DRIVER_R, driver: true })
    defs.push({ v: 0, x: 2.95, z, r: 0.36, driver: false }, { v: 0, x: 3.75, z, r: 0.36, driver: false }, { v: 0, x: -2.45, z, r: 0.44, driver: false })
  }
  const vehicle: Vehicle = { group, offset: 0, bogie: 2.3 }
  return { vehicle, spot, cone, fireLight, driver, motion }
}

function makeTender(defs: WheelDef[]): Vehicle {
  const group = new THREE.Group()
  const k = kit()
  const p = k.paint
  p.box(4.1, 0.3, 1.3, 0, 0.98, 0, BLACK)
  p.box(3.9, 1.5, 2.1, 0, 1.88, 0, GREEN)
  for (const z of [-1.055, 1.055]) {
    k.brass.box(3.5, 0.04, 0.02, 0, 2.38, z, '#fff')
    k.brass.box(3.5, 0.04, 0.02, 0, 1.4, z, '#fff')
    for (const x of [-1.75, 1.75]) k.brass.box(0.04, 1.0, 0.02, x, 1.89, z, '#fff')
  }
  k.brass.box(3.94, 0.07, 2.14, 0, 2.66, 0, '#fff')
  p.box(3.6, 0.3, 1.8, 0, 2.62, 0, '#141517')
  const lumps: [number, number, number][] = [[-1.1, 0.3, 0.42], [0.0, -0.3, 0.52], [0.9, 0.2, 0.44], [-0.4, 0.45, 0.38], [0.5, -0.45, 0.36], [1.3, -0.3, 0.3], [-1.3, -0.4, 0.34], [0.2, 0.3, 0.4]]
  for (const [x, z, r] of lumps) p.ball(r, x, 2.78, z, '#141517', [1, 0.72, 1], 0)
  p.box(0.9, 0.5, 1.9, -1.5, 2.9, 0, GREEN)
  k.brass.cyl(0.2, 0.2, 0.12, -1.5, 3.2, 0, '#fff', 12)
  // ladder and lamp at the back
  for (const z of [-0.25, 0.25]) k.steel.cyl(0.022, 0.022, 1.8, -2.0, 2.0, z, '#fff', 5)
  for (let y = 1.3; y < 2.9; y += 0.32) k.steel.cyl(0.02, 0.02, 0.5, -2.0, y, 0, '#fff', 5, Z_AXIS)
  buffers(k, 2.05, 1)
  buffers(k, -2.05, -1)
  for (const x of [-1.2, 0, 1.2]) for (const z of [-0.9, 0.9]) p.box(0.5, 0.3, 0.14, x, 0.72, z, IRON)
  group.add(...kitMeshes(k))
  plates(group, 'M · J · R', 2.4, 0.46, 0, 1.89, 1.057, GREEN)
  for (const z of [-0.86, 0.86]) for (const x of [-1.2, 0, 1.2]) defs.push({ v: 1, x, z, r: 0.45, driver: false })
  return { group, offset: 6.4, bogie: 1.2 }
}

function bogies(k: Kit, v: number, defs: WheelDef[], xs: number[]) {
  for (const cx of xs) {
    k.paint.box(2.1, 0.2, 1.3, cx, 0.52, 0, BLACK)
    for (const z of [-0.93, 0.93]) {
      k.paint.box(2.0, 0.16, 0.1, cx, 0.62, z, IRON)
      for (const dx of [-0.62, 0.62]) k.paint.box(0.32, 0.3, 0.12, cx + dx, 0.44, z, IRON)
      k.steel.box(0.5, 0.12, 0.1, cx, 0.42, z, '#fff')
    }
    for (const z of [-0.86, 0.86]) for (const dx of [-0.62, 0.62]) defs.push({ v, x: cx + dx, z, r: 0.4, driver: false })
  }
}

const DOOR_X = 3.12

function makeCoach(v: number, offset: number, defs: WheelDef[], board: string): Vehicle {
  const group = new THREE.Group()
  const k = kit()
  const p = k.paint
  p.box(7.6, 0.22, 1.7, 0, 1.0, 0, BLACK)
  for (const z of [-0.55, 0.55]) p.box(1.7, 0.42, 0.5, 0, 0.72, z, IRON)
  p.box(7.6, 0.86, 2.2, 0, 1.52, 0, MAROON)
  p.box(7.6, 1.0, 2.2, 0, 2.44, 0, CREAM)
  k.brass.box(7.62, 0.05, 2.22, 0, 1.95, 0, '#fff')
  p.box(7.66, 0.09, 2.26, 0, 2.97, 0, MAROON)
  // windows, with a slim frame each
  for (let i = 0; i < 5; i++) {
    const x = -2.2 + i * 1.1
    k.glass.box(0.82, 0.64, 2.23, x, 2.46, 0, '#fff')
    p.box(0.92, 0.06, 2.25, x, 2.11, 0, MAROON)
  }
  // roof with a raised clerestory and vents
  p.add(new THREE.CylinderGeometry(1.5, 1.5, 7.9, 20, 1, false, 0.82, Math.PI - 1.64), ROOF, [0, 2.0, 0], X_AXIS)
  p.box(7.9, 0.06, 2.2, 0, 3.0, 0, ROOF)
  p.box(6.6, 0.16, 0.8, 0, 3.52, 0, '#3f444b')
  for (let x = -2.6; x <= 2.6; x += 1.3) p.cyl(0.1, 0.12, 0.12, x, 3.66, 0, '#2c3036', 8)
  // ends and corridor connections
  for (const x of [-3.83, 3.83]) {
    p.box(0.1, 1.95, 2.0, x, 2.05, 0, MAROON)
    p.box(0.44, 1.75, 0.95, x + Math.sign(x) * 0.2, 2.0, 0, '#1b1d21')
    buffers(k, x + Math.sign(x) * 0.02, x > 0 ? 1 : -1)
  }
  // doorways (the sliding leaves are separate so they can open) and steps
  for (const x of [-DOOR_X, DOOR_X]) {
    for (const z of [-1.108, 1.108]) {
      p.box(0.78, 1.82, 0.02, x, 2.04, z, '#16181b')
      p.box(0.8, 0.05, 0.3, x, 0.86, z * 1.1, IRON)
    }
  }
  bogies(k, v, defs, [-2.6, 2.6])
  group.add(...kitMeshes(k))

  // the platform is always on the right of the train, so only those leaves slide
  const leaf = (d: Kit, x: number, z: number) => {
    d.paint.box(0.76, 0.84, 0.045, x, 1.52, z, MAROON)
    d.paint.box(0.76, 0.96, 0.045, x, 2.46, z, CREAM)
    d.glass.box(0.46, 0.6, 0.055, x, 2.48, z, '#fff')
    d.brass.box(0.05, 0.22, 0.07, x - Math.sign(x) * 0.26, 1.9, z, '#fff')
  }
  const fixed = kit()
  for (const x of [-DOOR_X, DOOR_X]) leaf(fixed, x, -1.13)
  group.add(...kitMeshes(fixed))
  const leaves = (x: number) => {
    const d = kit()
    leaf(d, x, 1.13)
    const g = new THREE.Group()
    g.add(...kitMeshes(d))
    group.add(g)
    return g
  }
  plates(group, board, 2.9, 0.34, 0, 1.52, 1.103, MAROON)
  return { group, offset, bogie: 2.6, doorsA: leaves(-DOOR_X), doorsB: leaves(DOOR_X) }
}

/** Open observation car at the back – this is where the main character rides. */
function makeOpenCar(v: number, offset: number, defs: WheelDef[]): Vehicle {
  const group = new THREE.Group()
  const k = kit()
  const p = k.paint
  p.box(6.6, 0.22, 1.7, 0, 1.0, 0, BLACK)
  p.box(6.6, 0.12, 2.2, 0, 1.17, 0, WOOD)
  for (const z of [-1.06, 1.06]) {
    p.box(6.6, 0.52, 0.07, 0, 1.49, z, MAROON)
    k.brass.cyl(0.035, 0.035, 6.6, 0, 1.8, z, '#fff', 6, X_AXIS)
    for (let x = -3.2; x <= 3.21; x += 0.8) k.brass.cyl(0.02, 0.02, 0.1, x, 1.76, z, '#fff', 5)
  }
  for (const x of [-3.27, 3.27]) p.box(0.07, 0.52, 2.12, x, 1.49, 0, MAROON)
  for (const x of [-3.15, 0, 3.15]) for (const z of [-1.0, 1.0]) k.brass.cyl(0.045, 0.045, 1.95, x, 2.25, z, '#fff', 8)
  // striped canopy
  p.add(new THREE.CylinderGeometry(2.6, 2.6, 6.9, 16, 1, true, 1.1, Math.PI - 2.2), RED, [0, 0.72, 0], X_AXIS)
  for (let i = -3; i <= 3; i++) p.add(new THREE.CylinderGeometry(2.61, 2.61, 0.5, 16, 1, true, 1.1, Math.PI - 2.2), CREAM, [i * 1.0, 0.72, 0], X_AXIS)
  // the lining seen from underneath (mirrored so it faces down)
  p.add(new THREE.CylinderGeometry(2.57, 2.57, 6.9, 16, 1, true, 1.1, Math.PI - 2.2), '#cfc3ab', [0, 0.72, 0], X_AXIS, [1, -1, 1])
  // benches
  for (const x of [1.3, 2.4]) {
    p.box(0.5, 0.1, 1.4, x, 1.62, 0, '#8a5a35')
    p.box(0.08, 0.45, 1.4, x + 0.24, 1.86, 0, '#8a5a35')
  }
  buffers(k, 3.3, 1)
  buffers(k, -3.3, -1)
  bogies(k, v, defs, [-2.1, 2.1])
  group.add(...kitMeshes(k))
  // lanterns under the canopy and tail lamps
  const lanterns = new Batch()
  for (const x of [-3.15, 0, 3.15]) for (const z of [-1.0, 1.0]) lanterns.ball(0.11, x, 3.05, z, '#fff')
  const lm = lanterns.mesh(matLamp)
  lm.castShadow = false
  const tail = new Batch().box(0.06, 0.2, 0.2, -3.36, 1.5, 0.6, '#fff').box(0.06, 0.2, 0.2, -3.36, 1.5, -0.6, '#fff').mesh(matTail)
  tail.castShadow = false
  group.add(lm, tail)
  return { group, offset, bogie: 2.1 }
}

/** Where on the open car the hero stands (car-local: forward, up, right). */
export const SEAT_LOCAL = new THREE.Vector3(-0.9, 1.23, 0.3)
export const OPEN_CAR_OFFSET = 29.4
export const TRAIN_TAIL = 33.2

const _f = new THREE.Vector3()
const _b = new THREE.Vector3()
const _d = new THREE.Vector3()
const _v = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _w = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const _zAxis = new THREE.Vector3(0, 0, 1)
const _one = new THREE.Vector3(1, 1, 1)
const _p = new THREE.Vector3()
const _steam = new THREE.Color()

/** Everything the line passes that deserves a blast on the whistle. */
const WHISTLE_AT = [...tunnels.map((t) => t.s0 - 38), ...CROSS_TRACK_S.map((s) => s - 62)].map(wrapTrack)

export function Train() {
  const built = useMemo(() => {
    const defs: WheelDef[] = []
    const loco = makeLoco(defs)
    const vehicles = [loco.vehicle, makeTender(defs), makeCoach(2, 12.9, defs, 'MAPLE JUNCTION'), makeCoach(3, 21.4, defs, 'LAKESIDE LIMITED'), makeOpenCar(4, OPEN_CAR_OFFSET, defs)]
    const root = new THREE.Group()
    for (const v of vehicles) root.add(v.group)
    const drivers = defs.filter((d) => d.driver)
    const others = defs.filter((d) => !d.driver)
    const driverMesh = new THREE.InstancedMesh(driverGeo(), matPaint, drivers.length)
    const wheelMesh = new THREE.InstancedMesh(wheelGeo(), matPaint, others.length)
    for (const m of [driverMesh, wheelMesh]) {
      m.castShadow = true
      m.receiveShadow = true
      m.frustumCulled = false
      root.add(m)
    }
    train.s = wrapTrack(STOP_S - 150)
    train.v = 12
    return { root, vehicles, loco, drivers, others, driverMesh, wheelMesh }
  }, [])
  const state = useMemo(() => ({ skipStop: false, smoke: 0, travelled: 0, beat: 0, since: 99, last: 0, drainT: 0, lastS: train.s }), [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const { vehicles, loco } = built
    const st = useStore.getState()
    const vmax = 15 * st.trainSpeed

    // --- driving: brake into the station, wait, pull away ------------------
    const dist = mod(STOP_S - train.s, TRACK_LEN)
    const before = train.v
    if (train.phase === 'dwell') {
      train.dwell -= dt
      train.v = 0
      if (train.dwell <= 0 && vmax > 0) {
        train.phase = 'run'
        state.skipStop = true
        state.since = 0
        state.drainT = 7
        train.whistle = Math.max(train.whistle, 1.3)
      }
    } else {
      if (state.skipStop && dist > 60 && dist < TRACK_LEN - 60) state.skipStop = false
      let target = vmax
      if (!state.skipStop && st.stops) target = Math.min(vmax, Math.sqrt(2 * 2.0 * dist) + 0.35)
      train.v += clamp(target - train.v, -7 * dt, 1.7 * dt)
      if (train.v < 0.01 && target === 0) train.v = 0
      const s0 = train.s
      train.s = wrapTrack(train.s + train.v * dt)
      state.travelled += train.v * dt
      if (!state.skipStop && st.stops && dist < 0.45 && vmax > 0) {
        train.phase = 'dwell'
        train.dwell = 12
        train.v = 0
        train.laps++
      }
      // whistle for tunnels and level crossings
      for (const w of WHISTLE_AT) if (mod(w - s0, TRACK_LEN) <= train.v * dt && train.v > 3) train.whistle = Math.max(train.whistle, 1.1)
    }
    state.since += dt
    const accel = (train.v - before) / Math.max(dt, 1e-4)
    train.effort += (clamp(accel / 1.7, 0, 1) * 0.8 + clamp(train.v / 22, 0, 0.35) - train.effort) * damp(3, dt)
    train.toStop = dist
    train.odo = state.travelled
    train.tunnel = tunnelFactor(train.s + 3)
    train.doors += ((train.phase === 'dwell' && train.dwell < 10.5 && train.dwell > 1.6 ? 1 : 0) - train.doors) * damp(4, dt)
    const onBridge = bridges.some((b) => mod(train.s - b.s0, TRACK_LEN) < b.s1 - b.s0 + 6)
    train.status =
      train.phase === 'dwell'
        ? vmax > 0
          ? `At the platform · departs in ${Math.max(0, Math.ceil(train.dwell))} s`
          : 'Held at the platform'
        : train.v < 0.05
          ? 'Stopped on the line'
          : state.since < 9
            ? 'Pulling away'
            : st.stops && !state.skipStop && dist < 70
              ? 'Braking for Maple Junction'
              : train.tunnel > 0.5
                ? 'In the tunnel'
                : onBridge
                  ? 'Crossing the river bridge'
                  : 'Running'

    // --- place every vehicle on the rails ----------------------------------
    for (const v of vehicles) {
      const s = train.s - v.offset
      track.at(s + v.bogie, _f)
      track.at(s - v.bogie, _b)
      _d.subVectors(_f, _b).normalize()
      v.group.position.addVectors(_f, _b).multiplyScalar(0.5)
      v.group.position.y = RAIL_Y
      v.group.rotation.y = headingOf(_d.x, _d.z)
      v.group.updateMatrix()
      if (v.doorsA) {
        v.doorsA.position.x = train.doors * 0.74
        v.doorsB!.position.x = -train.doors * 0.74
      }
    }

    // --- wheels -------------------------------------------------------------
    const place = (mesh: THREE.InstancedMesh, list: WheelDef[]) => {
      for (let i = 0; i < list.length; i++) {
        const d = list[i]
        let a = -state.travelled / d.r
        // quartered cranks: the right-hand side leads by a quarter turn
        if (d.driver && d.z > 0) a += Math.PI / 2
        _q.setFromAxisAngle(_zAxis, d.z < 0 ? a - Math.PI : a)
        if (d.z < 0) _q.multiply(_qFlip)
        _m.compose(_p.set(d.x, d.r, d.z), _q, d.driver ? _one : _v.setScalar(d.r))
        mesh.setMatrixAt(i, _w.multiplyMatrices(vehicles[d.v].group.matrix, _m))
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    place(built.driverMesh, built.drivers)
    place(built.wheelMesh, built.others)

    // --- rods ---------------------------------------------------------------
    const turn = -state.travelled / DRIVER_R
    for (const m of loco.motion) {
      const a = turn + (m.side > 0 ? Math.PI / 2 : 0)
      const cx = Math.cos(a) * CRANK
      const cy = Math.sin(a) * CRANK
      m.coupling.position.x = DRIVER_X[1] + cx
      m.coupling.position.y = DRIVER_R + cy
      const ax = DRIVER_X[1] + cx
      const ay = DRIVER_R + cy
      const bx = ax + Math.sqrt(ROD_L * ROD_L - cy * cy)
      m.con.position.x = (ax + bx) / 2
      m.con.position.y = (ay + DRIVER_R) / 2
      m.con.rotation.z = Math.atan2(DRIVER_R - ay, bx - ax)
      m.cross.position.x = bx
      m.cross.position.y = DRIVER_R
      const end = CYL_REAR + 0.5
      m.piston.position.x = (bx + end) / 2
      m.piston.position.y = DRIVER_R
      m.piston.scale.x = end - bx
    }

    const lg = loco.vehicle.group
    train.pos.copy(lg.position)
    train.heading = lg.rotation.y
    const fx = Math.cos(train.heading)
    const fz = -Math.sin(train.heading)
    const at = (l: V3, out: THREE.Vector3) => out.set(l[0], l[1], l[2]).applyMatrix4(lg.matrix)
    at(CHIMNEY, train.chimney)

    const open = vehicles[4].group
    const ox = Math.cos(open.rotation.y)
    const oz = -Math.sin(open.rotation.y)
    train.seatHeading = open.rotation.y
    train.seatS = train.s - OPEN_CAR_OFFSET + SEAT_LOCAL.x
    train.seat.set(
      open.position.x + ox * SEAT_LOCAL.x - oz * SEAT_LOCAL.z,
      RAIL_Y + SEAT_LOCAL.y,
      open.position.z + oz * SEAT_LOCAL.x + ox * SEAT_LOCAL.z,
    )

    // --- lamps: headlight (also on in tunnels), firebox, carriage lights -----
    const lit = st.lights === 'on' ? 1 : Math.max(env.lamps, train.tunnel)
    loco.spot.intensity = lit * 1300
    matBeam.uniforms.uOpacity.value = lit * 0.5 * (1 + env.fog * 1.5 + env.rain * 0.6)
    matHeadlight.emissiveIntensity = Math.max(matHeadlight.emissiveIntensity, lit * 4)
    const flicker = 0.75 + 0.25 * Math.sin(env.elapsed * 23) * Math.sin(env.elapsed * 7.3)
    const dark = Math.max(env.lamps, train.tunnel)
    matFire.emissiveIntensity = (0.9 + 2.2 * dark + train.effort * 2) * flicker
    loco.fireLight.intensity = dark * 26 * flicker
    matGlass.emissiveIntensity = dark * 1.5
    loco.driver.mixer!.update(dt)

    // --- exhaust: one puff per beat at low speed, a plume at speed ----------
    const inTunnel = train.tunnel > 0.5
    const beat = Math.floor((state.travelled / (Math.PI * 2 * DRIVER_R)) * 4)
    const puff = (scale: number, up: number) => {
      const jitter = () => (Math.random() - 0.5) * 0.7
      const size = (0.62 + train.effort * 0.75 + Math.random() * 0.4) * scale
      const life = inTunnel ? 0.9 : 3.0 + Math.random() * 2.2 + train.effort
      const shade = 0.9 - train.effort * 0.42 + Math.random() * 0.08
      emitPuff(train.chimney, fx * train.v * 0.32 + jitter(), inTunnel ? 0.6 : up, fz * train.v * 0.32 + jitter(), size, life, _steam.setRGB(shade, shade, shade * 1.02))
    }
    if (beat !== state.beat) {
      state.beat = beat
      train.chuffs++
      puff(1, 3.4 + train.effort * 3.2)
      if (train.effort > 0.5) puff(0.8, 4.6)
    }
    // between beats: a lazy wisp when standing, filler at speed
    state.smoke += (train.v < 0.3 ? 1.1 : train.v > 9 ? (train.v - 9) * 0.9 : 0) * dt
    while (state.smoke >= 1) {
      state.smoke -= 1
      puff(train.v < 0.3 ? 0.55 : 0.9, train.v < 0.3 ? 1.5 : 3.2)
    }
    // cylinder drain cocks hiss as it pulls away
    state.drainT -= dt
    if (state.drainT > 0 && train.phase === 'run' && Math.random() < dt * 26) {
      for (const [i, l] of DRAINS.entries()) {
        const side = i === 0 ? 1 : -1
        at(l, _v)
        emitPuff(_v, fx * (train.v + 1.5) - fz * side * 2.6, 0.5, fz * (train.v + 1.5) + fx * side * 2.6, 0.32 + Math.random() * 0.3, 0.9 + Math.random() * 0.5, '#ffffff')
      }
    }
    // whistle and safety valve
    if (train.whistle > 0) {
      train.whistle -= dt
      if (Math.random() < dt * 40) emitPuff(at(WHISTLE, _v), fx * train.v * 0.6, 6.5, fz * train.v * 0.6, 0.22 + Math.random() * 0.2, 0.7 + Math.random() * 0.4, '#ffffff')
    }
    if (train.phase === 'dwell' && Math.random() < dt * 5) emitPuff(at(VALVE, _v), 0, 3.2, 0, 0.2 + Math.random() * 0.14, 0.9, '#ffffff')
  }, -2)

  return <primitive object={built.root} />
}

