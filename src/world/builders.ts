// Procedural low-poly model builders. Everything is made from primitives so the
// scene needs no downloaded assets and keeps one consistent "toy" style.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { matFlat, matGlow, matHeadlight, matLamp, matPool, matTail } from './materials'
import type { PolyPath } from './path'

type V3 = [number, number, number]
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _c = new THREE.Color()

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()
UNIT_BOX.deleteAttribute('uv')

/** Collects coloured primitives and merges them into a single geometry (one draw call). */
export class Batch {
  private parts: THREE.BufferGeometry[] = []

  get empty() {
    return this.parts.length === 0
  }

  /** Adds a geometry (it is consumed – pass a fresh one or `keep = true`). */
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1, keep = false) {
    let g = geo.index ? geo.toNonIndexed() : keep ? geo.clone() : geo
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    }
    if (!g.attributes.normal) g.computeVertexNormals()
    _e.set(rot[0], rot[1], rot[2])
    _q.setFromEuler(_e)
    if (typeof scale === 'number') _s.set(scale, scale, scale)
    else _s.set(scale[0], scale[1], scale[2])
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q, _s)
    g.applyMatrix4(_m)
    _c.set(color)
    const n = g.attributes.position.count
    const arr = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r
      arr[i * 3 + 1] = _c.g
      arr[i * 3 + 2] = _c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
    this.parts.push(g)
    return this
  }

  /** Box centred at (x, y, z). `ry` rotates about the vertical axis. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, ry = 0, rot?: V3) {
    return this.add(UNIT_BOX, color, [x, y, z], rot ?? [0, ry, 0], [w, h, d], true)
  }

  /** Vertical cylinder centred at (x, y, z) unless rotated. */
  cyl(rTop: number, rBot: number, h: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, seg = 10, rot: V3 = [0, 0, 0], scale: number | V3 = 1) {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, [x, y, z], rot, scale)
  }

  ball(r: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, scale: V3 = [1, 1, 1], detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, [x, y, z], [0, 0, 0], scale)
  }

  /** Adds everything from another batch, transformed. */
  merge(other: Batch, pos: V3 = [0, 0, 0], ry = 0) {
    _e.set(0, ry, 0)
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e), _s.set(1, 1, 1))
    for (const g of other.parts) this.parts.push(g.clone().applyMatrix4(_m))
    return this
  }

  build() {
    if (this.parts.length === 0) return new THREE.BufferGeometry()
    const g = mergeGeometries(this.parts, false)!
    return g
  }

  mesh(material: THREE.Material = matFlat) {
    const m = new THREE.Mesh(this.build(), material)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }
}

/** A static structure: coloured solids, glowing windows, lamp bulbs and pools of lamp light. */
export class StaticSet {
  solid = new Batch()
  glow = new Batch()
  bulbs = new Batch()
  pools: [number, number, number, number][] = []

  /** Street-lamp style light: bulb + pool of light on the ground below. */
  lampBulb(x: number, y: number, z: number, groundY = 0, r = 0.22, poolR = 6) {
    this.bulbs.ball(r, x, y, z, '#ffffff')
    this.pools.push([x, groundY + 0.06, z, poolR])
  }

  /** Adds a set built in local coordinates at a position / heading. */
  place(local: StaticSet, pos: V3, ry = 0) {
    this.solid.merge(local.solid, pos, ry)
    this.glow.merge(local.glow, pos, ry)
    this.bulbs.merge(local.bulbs, pos, ry)
    const c = Math.cos(ry)
    const s = Math.sin(ry)
    for (const [x, y, z, r] of local.pools) this.pools.push([pos[0] + x * c + z * s, pos[1] + y, pos[2] - x * s + z * c, r])
    return this
  }

  toGroup() {
    const g = new THREE.Group()
    if (!this.solid.empty) g.add(this.solid.mesh())
    if (!this.glow.empty) {
      const m = this.glow.mesh(matGlow)
      m.castShadow = false
      g.add(m)
    }
    if (!this.bulbs.empty) {
      const m = this.bulbs.mesh(matLamp)
      m.castShadow = false
      m.receiveShadow = false
      g.add(m)
    }
    if (this.pools.length) g.add(poolMesh(this.pools))
    return g
  }
}

/** Flat additive quads that fake light falling on the ground. */
export function poolMesh(pools: [number, number, number, number][]) {
  const pos: number[] = []
  const uv: number[] = []
  for (const [x, y, z, r] of pools) {
    const q: [number, number, number, number][] = [
      [-1, -1, 0, 0], [-1, 1, 0, 1], [1, -1, 1, 0],
      [1, -1, 1, 0], [-1, 1, 0, 1], [1, 1, 1, 1],
    ]
    for (const [a, b, u, v] of q) {
      pos.push(x + a * r, y, z + b * r)
      uv.push(u, v)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const m = new THREE.Mesh(g, matPool)
  m.renderOrder = 2
  return m
}

// ------------------------------------------------------------- sweeping ----

const _t = new THREE.Vector3()
const _pp = new THREE.Vector3()

export interface Frame {
  p: THREE.Vector3
  /** unit tangent */
  t: THREE.Vector3
  /** unit vector to the right of travel */
  r: THREE.Vector3
  yaw: number
}
export function frameAt(path: PolyPath, s: number): Frame {
  const p = path.at(s, new THREE.Vector3())
  const t = path.tan(s, new THREE.Vector3())
  const r = new THREE.Vector3(-t.z, 0, t.x)
  return { p, t, r, yaw: Math.atan2(-t.z, t.x) }
}

/**
 * Sweeps profile segments [x0, y0, x1, y1] (x = to the right, y = up) along a path.
 * Walk the profile clockwise (seen looking along the direction of travel with
 * right = +x) for outward-facing surfaces.
 */
export function sweep(path: PolyPath, s0: number, s1: number, ds: number, strips: [number, number, number, number][]) {
  const n = Math.max(1, Math.round((s1 - s0) / ds))
  const frames: Frame[] = []
  for (let i = 0; i <= n; i++) frames.push(frameAt(path, s0 + ((s1 - s0) * i) / n))
  const pos: number[] = []
  const put = (f: Frame, x: number, y: number) => {
    pos.push(f.p.x + f.r.x * x, f.p.y + y, f.p.z + f.r.z * x)
  }
  for (let i = 0; i < n; i++) {
    const a = frames[i]
    const b = frames[i + 1]
    for (const [x0, y0, x1, y1] of strips) {
      put(a, x0, y0); put(a, x1, y1); put(b, x0, y0)
      put(a, x1, y1); put(b, x1, y1); put(b, x0, y0)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Triangular prism (pitched roof): ridge runs along Z, base width w (X), height h, length d. */
export function roofGeo(w: number, h: number, d: number) {
  const shape = new THREE.Shape()
  shape.moveTo(-w / 2, 0)
  shape.lineTo(w / 2, 0)
  shape.lineTo(0, h)
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
  g.translate(0, 0, -d / 2)
  return g
}

// -------------------------------------------------------------- figures ----

export interface Figure {
  group: THREE.Group
  legL: THREE.Object3D
  legR: THREE.Object3D
  armL: THREE.Object3D
  armR: THREE.Object3D
  body: THREE.Object3D
}

export interface FigureLook {
  shirt: string
  pants: string
  skin: string
  hair: string
  hat?: string
  scarf?: string
  backpack?: string
  suitcase?: string
  scale?: number
}

function limb(w: number, h: number, color: string, x: number, y: number, z: number, hand?: string) {
  const b = new Batch().box(w, h, w, 0, -h / 2, 0, color)
  if (hand) b.box(w * 0.95, w, w * 0.95, 0, -h - w * 0.4, 0, hand)
  const m = b.mesh()
  m.position.set(x, y, z)
  return m
}

/** A little person, facing +X. Hips at y = 0.82, about 1.9 tall before scaling. */
export function makeFigure(look: FigureLook): Figure {
  const group = new THREE.Group()
  const body = new Batch()
  body.box(0.32, 0.64, 0.5, 0, 1.13, 0, look.shirt)
  body.ball(0.21, 0, 1.68, 0, look.skin)
  body.box(0.4, 0.15, 0.42, -0.03, 1.84, 0, look.hair)
  body.box(0.14, 0.22, 0.42, -0.17, 1.72, 0, look.hair)
  if (look.hat) {
    body.cyl(0.36, 0.36, 0.05, 0, 1.92, 0, look.hat, 12)
    body.cyl(0.2, 0.23, 0.2, 0, 2.03, 0, look.hat, 12)
  }
  if (look.scarf) {
    body.box(0.38, 0.12, 0.54, 0, 1.47, 0, look.scarf)
    body.box(0.08, 0.4, 0.14, 0.2, 1.25, 0.12, look.scarf)
  }
  if (look.backpack) body.box(0.2, 0.5, 0.4, -0.26, 1.16, 0, look.backpack)
  const bodyMesh = body.mesh()
  group.add(bodyMesh)
  const legL = limb(0.2, 0.82, look.pants, 0, 0.82, -0.13, '#3a2c22')
  const legR = limb(0.2, 0.82, look.pants, 0, 0.82, 0.13, '#3a2c22')
  const armL = limb(0.15, 0.56, look.shirt, 0, 1.42, -0.33, look.skin)
  const armR = limb(0.15, 0.56, look.shirt, 0, 1.42, 0.33, look.skin)
  if (look.suitcase) {
    const sc = new Batch().box(0.5, 0.38, 0.18, 0, -0.95, 0, look.suitcase).box(0.2, 0.08, 0.05, 0, -0.74, 0, '#2b2b2b').mesh()
    armL.add(sc)
  }
  group.add(legL, legR, armL, armR)
  group.scale.setScalar(look.scale ?? 0.92)
  return { group, legL, legR, armL, armR, body: bodyMesh }
}

export function animateWalk(f: Figure, phase: number, amount: number) {
  const a = Math.sin(phase) * 0.65 * amount
  f.legL.rotation.z = a
  f.legR.rotation.z = -a
  f.armL.rotation.z = -a * 0.8
  f.armR.rotation.z = a * 0.8
}

export const SKINS = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a9714b']
export const SHIRTS = ['#d1495b', '#edae49', '#00798c', '#30638e', '#6a994e', '#f2f2f2', '#7b5ea7', '#e76f51', '#2a9d8f', '#e9c46a', '#577590', '#f28482']
export const PANTS = ['#2f3e46', '#354f52', '#3d405b', '#5c4d3c', '#22333b', '#4a4e69', '#6b705c']
export const HAIRS = ['#2b1d14', '#4a2f1b', '#8b5a2b', '#d9b26f', '#1c1c1c', '#b0b0b0', '#a23e2a']

export function randomLook(rnd: () => number): FigureLook {
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
  return {
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    skin: pick(SKINS),
    hair: pick(HAIRS),
    hat: rnd() < 0.18 ? pick(['#4d3b2a', '#22333b', '#c9b79c']) : undefined,
    backpack: rnd() < 0.2 ? pick(SHIRTS) : undefined,
    scale: 0.84 + rnd() * 0.14,
  }
}

// ----------------------------------------------------------------- cars ----

export type CarKind = 'car' | 'taxi' | 'van' | 'bus' | 'truck'
export interface Car {
  group: THREE.Group
  len: number
}

export function makeCar(kind: CarKind, color: string): Car {
  const group = new THREE.Group()
  const b = new Batch()
  const head = new Batch()
  const tail = new Batch()
  const glow = new Batch()
  const glass = '#2a3a4a'
  const tyre = '#1d1d1f'
  let len = 3.8
  let wid = 1.7
  let wheelX = 1.2
  if (kind === 'car' || kind === 'taxi') {
    b.box(3.8, 0.6, 1.7, 0, 0.62, 0, color)
    b.box(2.0, 0.52, 1.46, -0.25, 1.17, 0, glass)
    b.box(2.1, 0.09, 1.56, -0.25, 1.47, 0, color)
    b.box(0.12, 0.5, 1.5, 0.72, 1.15, 0, color)
    b.box(0.12, 0.5, 1.5, -1.22, 1.15, 0, color)
    if (kind === 'taxi') glow.box(0.5, 0.18, 0.3, -0.25, 1.6, 0, '#fff')
  } else if (kind === 'van') {
    len = 4.4
    wid = 1.85
    wheelX = 1.4
    b.box(4.4, 1.5, 1.85, 0, 1.08, 0, color)
    b.box(0.1, 0.55, 1.6, 2.17, 1.38, 0, glass)
    b.box(1.0, 0.5, 1.87, 1.5, 1.4, 0, glass)
  } else if (kind === 'truck') {
    len = 6.2
    wid = 2.0
    wheelX = 2.1
    b.box(1.7, 1.6, 1.95, 2.2, 1.15, 0, color)
    b.box(0.1, 0.6, 1.7, 3.02, 1.5, 0, glass)
    b.box(4.2, 2.0, 2.0, -0.95, 1.5, 0, '#e8e4da')
    b.box(6.0, 0.25, 1.6, 0, 0.45, 0, '#33363b')
  } else {
    len = 8.4
    wid = 2.2
    wheelX = 2.8
    b.box(8.4, 2.2, 2.2, 0, 1.5, 0, color)
    b.box(8.42, 0.5, 2.22, 0, 0.72, 0, '#f1ead8')
    glow.box(7.2, 0.7, 2.24, -0.3, 1.85, 0, '#fff')
    b.box(0.1, 0.9, 1.9, 4.18, 1.75, 0, glass)
    for (let i = -3; i <= 3; i++) b.box(0.12, 0.72, 2.26, i * 1.0 - 0.3, 1.85, 0, color)
    b.box(8.3, 0.1, 2.1, 0, 2.63, 0, '#f1ead8')
  }
  const r = kind === 'bus' || kind === 'truck' ? 0.44 : 0.34
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.cyl(r, r, 0.26, sx * wheelX, r, sz * (wid / 2 - 0.08), tyre, 10, [Math.PI / 2, 0, 0])
    }
  }
  const hy = kind === 'bus' ? 0.75 : kind === 'truck' ? 0.75 : 0.7
  for (const sz of [-1, 1]) {
    head.box(0.08, 0.16, 0.3, len / 2 + 0.01, hy, sz * (wid / 2 - 0.3), '#fff')
    tail.box(0.08, 0.14, 0.3, -len / 2 - 0.01, hy, sz * (wid / 2 - 0.3), '#fff')
  }
  group.add(b.mesh())
  const hm = head.mesh(matHeadlight)
  const tm = tail.mesh(matTail)
  hm.castShadow = tm.castShadow = false
  group.add(hm, tm)
  if (!glow.empty) {
    const gm = glow.mesh(matGlow)
    gm.castShadow = false
    group.add(gm)
  }
  // pool of headlight on the road ahead
  const pool = poolMesh([[len / 2 + 3.2, 0.07, 0, 3.4]])
  group.add(pool)
  return { group, len }
}

export const CAR_COLORS = ['#d1495b', '#3a86c8', '#f2f2f2', '#2f3e46', '#6a994e', '#e9c46a', '#8d99ae', '#e76f51', '#5e548e', '#cfd8dc', '#1d3557', '#b5651d']

// -------------------------------------------------------------- animals ----

export interface Animal {
  group: THREE.Group
  legs: THREE.Object3D[]
  head: THREE.Object3D
}

function animalLeg(w: number, h: number, color: string, x: number, z: number) {
  const m = new Batch().box(w, h, w, 0, -h / 2, 0, color).mesh()
  m.position.set(x, h, z)
  return m
}

export function makeCow(rnd: () => number): Animal {
  const group = new THREE.Group()
  const base = rnd() < 0.3 ? '#7a4a2b' : '#f5f1e8'
  const patch = base === '#f5f1e8' ? '#2a2623' : '#f5f1e8'
  const b = new Batch()
  b.box(1.7, 0.85, 0.78, 0, 1.08, 0, base)
  b.box(0.55, 0.5, 0.8, 0.3 - rnd() * 0.3, 1.2, 0, patch)
  b.box(0.45, 0.4, 0.8, -0.55, 0.98, 0, patch)
  b.box(0.3, 0.2, 0.4, -0.3, 0.6, 0, '#f0b6b0')
  b.box(0.08, 0.6, 0.08, -0.9, 1.1, 0, base, 0, [0, 0, -0.25])
  group.add(b.mesh())
  const head = new THREE.Group()
  head.position.set(0.85, 1.35, 0)
  const hb = new Batch()
  hb.box(0.55, 0.45, 0.46, 0.25, 0, 0, base)
  hb.box(0.22, 0.3, 0.4, 0.55, -0.06, 0, '#f0b6b0')
  hb.box(0.1, 0.1, 0.7, 0.12, 0.2, 0, '#e8e0cf')
  hb.box(0.12, 0.2, 0.47, 0.2, 0.08, 0, patch)
  head.add(hb.mesh())
  group.add(head)
  const legs = [
    animalLeg(0.2, 0.68, base, 0.62, 0.26),
    animalLeg(0.2, 0.68, base, 0.62, -0.26),
    animalLeg(0.2, 0.68, base, -0.62, 0.26),
    animalLeg(0.2, 0.68, base, -0.62, -0.26),
  ]
  group.add(...legs)
  return { group, legs, head }
}

export function makeSheep(): Animal {
  const group = new THREE.Group()
  const b = new Batch()
  b.ball(0.5, 0, 0.82, 0, '#f4f0e6', [1.35, 1, 1.05])
  b.ball(0.3, -0.5, 0.95, 0, '#f4f0e6')
  group.add(b.mesh())
  const head = new THREE.Group()
  head.position.set(0.62, 0.95, 0)
  head.add(new Batch().box(0.36, 0.3, 0.3, 0.12, 0, 0, '#2c2927').box(0.08, 0.1, 0.5, 0.02, 0.1, 0, '#2c2927').mesh())
  group.add(head)
  const legs = [
    animalLeg(0.12, 0.46, '#2c2927', 0.35, 0.2),
    animalLeg(0.12, 0.46, '#2c2927', 0.35, -0.2),
    animalLeg(0.12, 0.46, '#2c2927', -0.35, 0.2),
    animalLeg(0.12, 0.46, '#2c2927', -0.35, -0.2),
  ]
  group.add(...legs)
  return { group, legs, head }
}

export function makeDeer(antlers: boolean): Animal {
  const group = new THREE.Group()
  const fur = '#a8703f'
  const b = new Batch()
  b.box(1.25, 0.5, 0.42, 0, 1.12, 0, fur)
  b.box(0.3, 0.25, 0.44, -0.5, 1.02, 0, '#c9925a')
  b.box(0.12, 0.2, 0.2, -0.68, 1.3, 0, '#f6efe2')
  b.box(0.26, 0.7, 0.26, 0.6, 1.5, 0, fur, 0, [0, 0, -0.45])
  group.add(b.mesh())
  const head = new THREE.Group()
  head.position.set(0.82, 1.85, 0)
  const hb = new Batch()
  hb.box(0.42, 0.26, 0.26, 0.12, 0, 0, fur)
  hb.box(0.14, 0.14, 0.2, 0.36, -0.04, 0, '#2c2927')
  hb.box(0.08, 0.2, 0.5, -0.05, 0.16, 0, fur)
  if (antlers) {
    for (const sz of [-1, 1]) {
      hb.box(0.06, 0.5, 0.06, -0.02, 0.4, sz * 0.14, '#e8dcc2', 0, [sz * 0.35, 0, 0])
      hb.box(0.25, 0.05, 0.05, 0.08, 0.5, sz * 0.22, '#e8dcc2')
    }
  }
  head.add(hb.mesh())
  group.add(head)
  const legs = [
    animalLeg(0.11, 0.88, fur, 0.48, 0.14),
    animalLeg(0.11, 0.88, fur, 0.48, -0.14),
    animalLeg(0.11, 0.88, fur, -0.48, 0.14),
    animalLeg(0.11, 0.88, fur, -0.48, -0.14),
  ]
  group.add(...legs)
  return { group, legs, head }
}

export function makeDuck(mallard: boolean) {
  const b = new Batch()
  b.ball(0.24, 0, 0.1, 0, mallard ? '#8a6a4a' : '#fbfbf4', [1.45, 0.8, 1])
  b.box(0.2, 0.14, 0.2, -0.32, 0.2, 0, mallard ? '#6d5238' : '#fbfbf4', 0, [0, 0, -0.5])
  b.ball(0.14, 0.26, 0.36, 0, mallard ? '#1f6b47' : '#fbfbf4')
  b.box(0.16, 0.05, 0.1, 0.42, 0.33, 0, '#f2a233')
  return b.mesh()
}

export interface Bird {
  group: THREE.Group
  wingL: THREE.Object3D
  wingR: THREE.Object3D
}
export function makeBird(): Bird {
  const group = new THREE.Group()
  group.add(new Batch().box(0.5, 0.12, 0.14, 0, 0, 0, '#2f2f38').box(0.14, 0.1, 0.1, 0.3, 0.03, 0, '#2f2f38').mesh())
  const wingL = new Batch().box(0.26, 0.03, 0.6, 0, 0, -0.3, '#3d3d48').mesh()
  const wingR = new Batch().box(0.26, 0.03, 0.6, 0, 0, 0.3, '#3d3d48').mesh()
  group.add(wingL, wingR)
  return { group, wingL, wingR }
}

// ---------------------------------------------------------------- boats ----

/** Pointed hull lying on the water plane, bow towards +X. */
export function hullGeo(len: number, wid: number, h: number) {
  const s = new THREE.Shape()
  const a = len / 2
  const w = wid / 2
  s.moveTo(a, 0)
  s.lineTo(a * 0.45, w)
  s.lineTo(-a * 0.9, w * 0.9)
  s.lineTo(-a, w * 0.5)
  s.lineTo(-a, -w * 0.5)
  s.lineTo(-a * 0.9, -w * 0.9)
  s.lineTo(a * 0.45, -w)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  return g
}

function triGeo(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
  const s = new THREE.Shape()
  s.moveTo(x1, y1)
  s.lineTo(x2, y2)
  s.lineTo(x3, y3)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false })
  g.translate(0, 0, -0.025)
  return g
}

export function makeSailboat(sail: string, stripe: string) {
  const set = new StaticSet()
  const b = set.solid
  b.add(hullGeo(5.4, 1.9, 0.45), stripe, [0, -0.25, 0])
  b.add(hullGeo(5.6, 2.0, 0.4), '#f7f4ea', [0, 0.2, 0])
  b.box(3.2, 0.06, 1.3, -0.4, 0.62, 0, '#b98b5a')
  b.box(1.2, 0.4, 0.9, -0.9, 0.82, 0, '#f7f4ea')
  b.cyl(0.06, 0.07, 5.6, 0.3, 3.4, 0, '#6b4a2f', 6)
  b.box(2.8, 0.07, 0.07, -1.1, 1.15, 0, '#6b4a2f')
  b.add(triGeo(0, 0, -2.7, 0, 0, 4.6), sail, [0.22, 1.3, 0])
  b.add(triGeo(0, 0, 2.0, 0, 0, 3.8), '#f7f4ea', [0.4, 1.0, 0])
  set.bulbs.ball(0.09, 0.3, 6.25, 0, '#fff')
  return set.toGroup()
}

export function makeFerry() {
  const set = new StaticSet()
  const b = set.solid
  b.add(hullGeo(10, 3.4, 0.7), '#7a2e2a', [0, -0.45, 0])
  b.add(hullGeo(10.2, 3.5, 0.7), '#22303c', [0, 0.25, 0])
  b.box(6.4, 1.3, 2.6, -0.6, 1.6, 0, '#f4efe2')
  b.box(6.8, 0.12, 2.9, -0.6, 2.3, 0, '#c9c2b2')
  b.box(2.2, 1.0, 1.9, 1.0, 2.85, 0, '#f4efe2')
  b.box(2.5, 0.1, 2.2, 1.0, 3.4, 0, '#b3402f')
  b.cyl(0.38, 0.42, 1.7, -1.6, 3.2, 0, '#c8452f', 10)
  b.cyl(0.4, 0.4, 0.35, -1.6, 4.15, 0, '#1f1f1f', 10)
  for (let i = 0; i < 5; i++) set.glow.box(0.7, 0.5, 2.64, -3.0 + i * 1.2, 1.7, 0, '#fff')
  set.glow.box(1.4, 0.45, 1.94, 1.2, 2.95, 0, '#fff')
  set.bulbs.ball(0.12, 4.6, 1.2, 0, '#fff')
  set.bulbs.ball(0.12, -4.6, 1.2, 0, '#fff')
  return set.toGroup()
}

export function makeRowboat() {
  const b = new Batch()
  b.add(hullGeo(3.2, 1.2, 0.45), '#8a5a35', [0, -0.15, 0])
  b.box(0.3, 0.06, 1.0, -0.4, 0.26, 0, '#b98b5a')
  b.box(0.3, 0.06, 0.9, 0.6, 0.26, 0, '#b98b5a')
  return b.mesh()
}
