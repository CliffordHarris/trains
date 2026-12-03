import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import CSM from 'three-custom-shader-material/vanilla'
import { CITY, CROSS_X, FARM, POND, STREETS, TRACK_Z, WINDMILL, groundHeight, inRect, loopA, loopB, track, trackDistance } from '../world/layout'
import { Batch, StaticSet, frameAt, roofGeo, sweep } from '../world/builders'
import { instances, matrixAt, model, place, type ModelName, type Part } from '../world/assets'
import { mulberry32 } from '../world/noise'
import { env } from '../world/env'
import type { PolyPath } from '../world/path'

const WALLS = ['#d9c7a8', '#c9b6a0', '#b9c4cf', '#e3d5c0', '#c98f6b', '#9fb3bf', '#d8d8d2', '#b8a590', '#8fa3ad', '#e8c9a0', '#c4a69a', '#a9b8a2']
/* ---------- buildings: Kenney City Kit, instanced and tinted, with windows that light up at night ---------- */

const cityLights = { uLamps: { value: 0 } }

function buildingMaterial(p: Part, floor: number) {
  return new CSM({
    baseMaterial: THREE.MeshStandardMaterial,
    map: p.material.map,
    roughness: 0.78,
    uniforms: { ...cityLights, uFloor: { value: floor } },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vFace;
      flat varying float vSeed;
      void main() {
        vLocal = position;
        vFace = normal;
        #ifdef USE_INSTANCING
          vSeed = floor(fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.311) * 61.0);
        #else
          vSeed = 0.0;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLamps;
      uniform float uFloor;
      varying vec3 vLocal;
      varying vec3 vFace;
      flat varying float vSeed;
      // integer lattice hash: the same answer for every pixel of a room
      float hash(vec3 p) { p = floor(p + 0.5); return fract(sin(mod(p.x * 127.0 + p.y * 311.0 + p.z * 74.0, 1000.0)) * 437.5453); }
      void main() {
        #ifdef USE_MAP
          vec3 tex = texture2D(map, vMapUv).rgb;
          // the glass in the colour atlas is the only strongly blue thing on these buildings
          float glass = smoothstep(0.2, 0.32, tex.b - tex.r);
          // each storey of each wall (split in two) is its own room: lit or dark
          vec3 cell = vec3(floor(vLocal.y / uFloor), floor(vFace.x * 1.5 + 0.75) + 3.0 * floor(vFace.z * 1.5 + 0.75), step(0.003, abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x));
          float lit = step(0.42, hash(cell + vSeed));
          float warm = hash(cell.zxy * 3.0 + vSeed + 7.0);
          vec3 lamp = mix(vec3(1.0, 0.72, 0.38), vec3(0.82, 0.9, 1.0), step(0.8, warm));
          csm_Emissive = lamp * glass * lit * uLamps * (1.2 + warm);
          #ifdef USE_COLOR
            // per-building paint (not on the glass)
            csm_DiffuseColor.rgb *= mix(vColor.rgb, vec3(1.0), glass);
          #endif
          // by day the glass picks up a little sky
          csm_DiffuseColor.rgb = mix(csm_DiffuseColor.rgb, csm_DiffuseColor.rgb * vec3(0.75, 0.9, 1.1), glass * (1.0 - uLamps));
        #endif
      }
    `,
  }) as unknown as THREE.MeshStandardMaterial
}

const _camp = new THREE.Vector3()
const _camp2 = new THREE.Vector3()

interface Lot {
  x: number
  z: number
  ry: number
  s: number
  sy: number
  tint: THREE.Color
}

function lampPost(set: StaticSet, x: number, z: number, dx: number, dz: number, y = 0) {
  set.solid.cyl(0.07, 0.1, 4.5, x, y + 2.25, z, '#3b4046', 6)
  set.solid.box(0.1, 0.1, 1.4, x + dx * 0.6, y + 4.45, z + dz * 0.6, '#3b4046', Math.atan2(dx, dz))
  set.solid.box(0.3, 0.12, 0.5, x + dx * 1.2, y + 4.4, z + dz * 1.2, '#3b4046', Math.atan2(dx, dz))
  set.lampBulb(x + dx * 1.2, y + 4.28, z + dz * 1.2, y, 0.17, 6.5)
}

function build() {
  const rnd = mulberry32(2024)
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
  const set = new StaticSet()
  const b = set.solid
  const props = new THREE.Group()
  const lots = new Map<ModelName, Lot[]>()
  const LOW: ModelName[] = ['building_a', 'building_b', 'building_d', 'building_f', 'building_g', 'building_h']
  const TALL: ModelName[] = ['skyscraper_a', 'skyscraper_b', 'skyscraper_c']
  const SCALE = 6.8
  /** Put a kit building on a lot, its front door turned towards (fx, fz). */
  const erect = (name: ModelName, x: number, z: number, fx: number, fz: number, s = 1, sy = 1) => {
    const list = lots.get(name) ?? []
    const c = new THREE.Color(pick(WALLS))
    list.push({ x, z, ry: Math.atan2(fx, fz), s, sy: s * sy, tint: c })
    lots.set(name, list)
  }

  // downtown: four blocks inside the northern loop, tallest near the middle
  const blocks: [number, number, number, number][] = [
    [6.5, 43.5, -53.5, -34.5],
    [56.5, 93.5, -53.5, -34.5],
    [6.5, 43.5, -21.5, -2.5],
    [56.5, 93.5, -21.5, -2.5],
  ]
  for (const [x0, x1, z0, z1] of blocks) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const x = x0 + ((i + 0.5) * (x1 - x0)) / 3
        const z = z0 + ((j + 0.5) * (z1 - z0)) / 2
        const central = 1 - Math.min(1, Math.hypot(x - 50, z + 28) / 62)
        const fz = j === 0 ? -1 : 1
        if (central * (0.6 + rnd() * 0.7) > 0.42) erect(pick(TALL), x, z, 0, fz, 1, 0.95 + central * 0.5 * rnd())
        else erect(rnd() < 0.25 ? 'building_e' : pick(LOW), x, z, 0, fz, 1.12, 1 + rnd() * 0.25)
      }
    }
  }
  // lower buildings around the outside of the loop
  for (let x = 8; x <= 92; x += 12) erect(rnd() < 0.3 ? 'building_e' : pick(LOW), x, -68.5, 0, 1, 1.05)
  for (let z = -52; z <= -2; z += 12.5) {
    erect(pick(LOW), -9.6, z, 1, 0)
    erect(pick(LOW), 109.6, z, -1, 0)
  }

  // shops between the road and the railway: low, so the train stays in view from town
  for (const x of [19, 27.4, 72.6, 81]) erect('building_c', x, 30.4, 0, -1, 0.95)

  // houses: beside the station and south of the park road
  const homes: [number, number, number][] = [
    [13, 51, -Math.PI / 2], [13, 61.5, -Math.PI / 2], [87, 51, Math.PI / 2], [87, 61.5, Math.PI / 2],
    [-3, 83, Math.PI], [9, 84, Math.PI], [2, 97, 0], [15, 98, 0], [-9, 95, -Math.PI / 2],
    [84, 83, Math.PI], [97, 84, Math.PI], [88, 97, 0], [101, 98, 0], [109, 92, Math.PI / 2],
  ]
  const HOUSES: ModelName[] = ['building_c', 'building_a', 'building_d', 'building_h', 'building_c']
  for (const [x, z, ry] of homes) erect(pick(HOUSES), x, z, Math.sin(ry), Math.cos(ry), 0.88)

  const buildings = new THREE.Group()
  for (const [name, list] of lots) {
    const m = model(name, { scale: SCALE })
    const mats = new Map<Part, THREE.Material>()
    for (const p of m.parts) mats.set(p, buildingMaterial(p, 0.4 * SCALE))
    const g = instances(m, list.map((l) => matrixAt(l.x, 0, l.z, l.ry, l.s, l.sy)), { material: (p) => mats.get(p)! })
    g.children.forEach((c) => {
      const im = c as THREE.InstancedMesh
      list.forEach((l, i) => im.setColorAt(i, l.tint))
      im.instanceColor!.needsUpdate = true
    })
    buildings.add(g)
  }

  // street lamps along the loops and side streets
  const lampsAlong = (path: PolyPath) => {
    let k = 0
    for (let s = 4; s < path.len - 6; s += 15.5) {
      const f = frameAt(path, s)
      if (Math.abs(f.p.z - TRACK_Z) < 7) continue
      const side = k++ % 2 === 0 ? 1 : -1
      lampPost(set, f.p.x + f.r.x * 4.4 * side, f.p.z + f.r.z * 4.4 * side, -f.r.x * side, -f.r.z * side)
    }
  }
  lampsAlong(loopA)
  lampsAlong(loopB)
  for (let z = -50; z <= 14; z += 16) if (Math.abs(z + 28) > 6) lampPost(set, 54.4, z, -1, 0)
  for (let x = 12; x <= 90; x += 19) if (Math.abs(x - 50) > 6) lampPost(set, x, -23.6, 0, -1)

  // park by the pond
  b.add(new THREE.RingGeometry(11.6, 13.2, 40).rotateX(-Math.PI / 2), '#d9cfb4', [POND.x, 0.06, POND.z])
  b.box(1.8, 0.02, 9, POND.x, 0.06, POND.z - 16.5, '#d9cfb4')
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const x = POND.x + Math.cos(a) * 14.4
    const z = POND.z + Math.sin(a) * 14.4
    b.cyl(0.08, 0.12, 3.4, x, 1.7, z, '#2f5d50', 8)
    set.lampBulb(x, 3.55, z, 0, 0.26, 6)
    const bx = POND.x + Math.cos(a + 0.5) * 14.2
    const bz = POND.z + Math.sin(a + 0.5) * 14.2
    b.box(2.0, 0.1, 0.5, bx, 0.45, bz, '#8a5a35', -a - 0.5 + Math.PI / 2)
    b.box(2.0, 0.5, 0.08, bx + Math.cos(a + 0.5) * 0.25, 0.75, bz + Math.sin(a + 0.5) * 0.25, '#8a5a35', -a - 0.5 + Math.PI / 2)
  }

  // farm: barn, silo, paddock, hay
  {
    const g = groundHeight(FARM.x, FARM.z)
    b.box(9, 5.6, 7, FARM.x, g + 2.3, FARM.z, '#a63c2e')
    b.add(roofGeo(7.9, 3.0, 9.7), '#4a4f58', [FARM.x, g + 5.1, FARM.z], [0, Math.PI / 2, 0])
    b.box(2.6, 3.2, 0.14, FARM.x, g + 1.6, FARM.z - 3.52, '#f1ead8')
    b.box(2.2, 2.8, 0.18, FARM.x, g + 1.4, FARM.z - 3.52, '#7c2a20')
    b.box(0.14, 0.14, 3.6, FARM.x, g + 1.4, FARM.z - 3.62, '#f1ead8', 0, [0, Math.PI / 2, 0.85])
    set.glow.box(1.0, 1.0, 0.14, FARM.x, g + 4.6, FARM.z - 3.52, '#fff')
    b.cyl(1.6, 1.6, 7.5, FARM.x + 7, g + 3.5, FARM.z + 1, '#d8d4c8', 12)
    b.ball(1.62, FARM.x + 7, g + 7.2, FARM.z + 1, '#9aa0a6', [1, 0.6, 1])
    for (const [dx, dz] of [[-6, -5], [-7.5, -3.4], [-6.3, -1.8]]) {
      b.cyl(0.75, 0.75, 1.1, FARM.x + dx, groundHeight(FARM.x + dx, FARM.z + dz) + 0.75, FARM.z + dz, '#e0c060', 10, [Math.PI / 2, 0, 0.4])
    }
    // paddock fence
    const fx0 = -66, fx1 = -34, fz0 = 82, fz1 = 99
    const fenceAt: THREE.Matrix4[] = []
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.6)
      for (let i = 0; i < n; i++) {
        const xa = x0 + ((x1 - x0) * i) / n
        const za = z0 + ((z1 - z0) * i) / n
        const xb = x0 + ((x1 - x0) * (i + 1)) / n
        const zb = z0 + ((z1 - z0) * (i + 1)) / n
        const y = Math.min(groundHeight(xa, za), groundHeight(xb, zb))
        fenceAt.push(matrixAt((xa + xb) / 2, y - 0.05, (za + zb) / 2, Math.atan2(-(zb - za), xb - xa), 1, 1.35))
      }
    }
    fence(fx0, fz0, fx1, fz0)
    fence(fx1, fz0, fx1, fz1)
    fence(fx1, fz1, fx0, fz1)
    fence(fx0, fz1, fx0, fz0)
    props.add(instances(model('fence', { length: (fx1 - fx0) / Math.round((fx1 - fx0) / 2.6) + 0.04 }), fenceAt))

    // a tractor in the yard and a pumpkin patch beside the barn
    props.add(place(model('tractor', { length: 4.4, yaw: Math.PI / 2 }), FARM.x - 6.5, groundHeight(FARM.x - 6.5, FARM.z + 5), FARM.z + 5, 0.5))
    const pumpkins: THREE.Matrix4[] = []
    for (let i = 0; i < 22; i++) {
      const x = FARM.x + 11 + (i % 6) * 1.5 + rnd() * 0.5
      const z = FARM.z - 4 + Math.floor(i / 6) * 1.6 + rnd() * 0.5
      pumpkins.push(matrixAt(x, groundHeight(x, z) - 0.03, z, rnd() * 6.28, 0.7 + rnd() * 0.6))
    }
    props.add(instances(model('pumpkin', { height: 0.55 }), pumpkins))
  }

  // windmill tower (the sails are animated separately)
  {
    const g = groundHeight(WINDMILL.x, WINDMILL.z)
    b.cyl(1.3, 2.3, 8.5, WINDMILL.x, g + 4.0, WINDMILL.z, '#efe6d2', 8)
    b.add(new THREE.ConeGeometry(1.7, 1.8, 8), '#7c3a2c', [WINDMILL.x, g + 9.1, WINDMILL.z])
    b.box(0.9, 1.8, 0.12, WINDMILL.x, g + 0.8, WINDMILL.z - 2.2, '#6b4a2f')
    set.glow.box(0.6, 0.8, 0.12, WINDMILL.x, g + 5.2, WINDMILL.z - 1.72, '#fff')
  }

  // jetty on the lake
  {
    let x = -40
    while (x > -60 && groundHeight(x, -12) > -0.2) x -= 0.5
    const x0 = x + 3
    b.box(11, 0.14, 1.9, x0 - 5.5, 0.05, -12, '#b98b5a')
    for (let i = 0; i <= 4; i++) for (const dz of [-0.85, 0.85]) b.cyl(0.11, 0.11, 3.2, x0 - i * 2.6, -1.0, -12 + dz, '#6b4a2f', 6)
    b.cyl(0.07, 0.07, 2.2, x0 - 10.6, 1.2, -12.8, '#6b4a2f', 6)
    set.lampBulb(x0 - 10.6, 2.4, -12.8, 0.1, 0.2, 4)
    JETTY.x = x0 - 11
  }

  // goods on the platform ends and the jetty, and a camp in the woods
  {
    const crates: THREE.Matrix4[] = []
    const barrels: THREE.Matrix4[] = []
    for (const [x, z, r] of [[24.2, 46.4, 0.2], [25.9, 46.6, 1.4], [24.9, 45.2, 0.9], [76.2, 46.5, 0.4]]) crates.push(matrixAt(x, 0.95, z, r, 1))
    crates.push(matrixAt(24.9, 0.95 + 0.62, 46.4, 0.5, 0.85))
    for (const [x, z] of [[75, 46.7], [75.9, 45.4], [77.1, 45.7]]) barrels.push(matrixAt(x, 0.95, z, rnd() * 6, 1))
    barrels.push(matrixAt(JETTY.x + 6.2, 0.12, -12.4, 0.3, 1), matrixAt(JETTY.x + 7.2, 0.12, -11.6, 1.3, 1))
    crates.push(matrixAt(JETTY.x + 8.6, 0.12, -12.3, 0.2, 0.9))
    props.add(instances(model('crate', { height: 0.62 }), crates), instances(model('barrels', { height: 1.0 }), barrels))

    // find a level clearing for the camp
    let camp: [number, number] | null = null
    for (const [cx, cz] of [[-28, -44], [-30, 20], [130, 30], [-25, 130], [140, -40], [-120, 60], [60, 140]]) {
      for (let k = 0; k < 120 && !camp; k++) {
        const x = cx + (rnd() - 0.5) * 70
        const z = cz + (rnd() - 0.5) * 70
        const h = groundHeight(x, z)
        const slope = Math.abs(groundHeight(x + 3, z) - groundHeight(x - 3, z)) + Math.abs(groundHeight(x, z + 3) - groundHeight(x, z - 3))
        // near enough to the line to be seen from the train (trackDistance only measures close to it)
        const d = _camp.set(x, 0, z).distanceTo(track.at(track.nearestS(x, z), _camp2).setY(0))
        if (h > 0.5 && h < 5 && slope < 0.7 && d > 13 && d < 34 && !inRect(x, z, CITY, 8)) camp = [x, z]
      }
    }
    if (camp) {
      const [x, z] = camp
      const g = groundHeight(x, z)
      props.add(place(model('tent', { height: 2.0 }), x - 2.4, g, z + 0.6, 0.5), place(model('tent', { height: 1.8 }), x + 1.2, g, z + 2.6, -0.9))
      props.add(place(model('campfire', { width: 1.5 }), x, g, z))
      props.add(place(model('log', { length: 2.0 }), x + 0.4, g, z - 1.9, 0.2), place(model('log', { length: 1.8 }), x + 2.0, g, z - 0.2, 1.4))
      set.lampBulb(x, g + 0.3, z, g, 0.1, 6)
      CAMP.x = x
      CAMP.z = z
      CAMP.found = true
    }
  }

  // ---- roads --------------------------------------------------------------
  const roads = new Batch()
  const ASPHALT = '#3e4249'
  const LINE = '#e6e2d6'
  for (const path of [loopA, loopB]) {
    roads.add(sweep(path, 0, path.len, 1, [[-3.5, 0.05, 3.5, 0.05]]), ASPHALT)
    for (let s = 1; s < path.len; s += 5) {
      const f = frameAt(path, s)
      if (path === loopB && Math.abs(f.p.z - TRACK_Z) < 5) continue
      roads.box(1.7, 0.02, 0.16, f.p.x, 0.062, f.p.z, LINE, f.yaw)
    }
  }
  for (const [x0, z0, x1, z1] of STREETS) {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const yaw = Math.atan2(-(z1 - z0), x1 - x0)
    roads.box(len, 0.02, 7, (x0 + x1) / 2, 0.036, (z0 + z1) / 2, ASPHALT, yaw)
    for (let d = 6; d < len - 5; d += 5) {
      const t = d / len
      roads.box(1.7, 0.02, 0.16, x0 + (x1 - x0) * t, 0.056, z0 + (z1 - z0) * t, LINE, yaw)
    }
  }
  // zebra crossing from the plaza to the park
  for (let z = 69.2; z <= 75; z += 1.0) roads.box(2.8, 0.02, 0.5, 50, 0.064, z, LINE)
  // level crossings: timber deck between the rails
  for (const x of CROSS_X) b.box(7.4, 0.3, 6.6, x, 0.18, TRACK_Z, '#5a4a3c')

  const group = set.toGroup()
  const roadMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const roadMesh = roads.mesh(roadMat)
  roadMesh.castShadow = false
  group.add(buildings, props, roadMesh)
  return { group, roadMat }
}

/** Filled in while building: where the end of the jetty is (for the moored rowboat). */
export const JETTY = { x: -55, z: -12 }
/** Where the camp ended up (the campfire smokes). */
export const CAMP = { x: 0, z: 0, found: false }

function Windmill() {
  const ref = useRef<THREE.Group>(null!)
  const sails = useMemo(() => {
    const b = new Batch()
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      b.box(0.14, 5.2, 0.1, Math.sin(a) * 2.7, Math.cos(a) * 2.7, 0, '#6b4a2f', 0, [0, 0, -a])
      b.box(1.1, 3.6, 0.05, Math.sin(a) * 3.2 + Math.cos(a) * 0.6, Math.cos(a) * 3.2 - Math.sin(a) * 0.6, 0, '#f4efe2', 0, [0, 0, -a])
    }
    b.cyl(0.25, 0.25, 0.7, 0, 0, 0.2, '#6b4a2f', 8, [Math.PI / 2, 0, 0])
    return b.mesh()
  }, [])
  const g = groundHeight(WINDMILL.x, WINDMILL.z)
  useFrame((_, dt) => {
    ref.current.rotation.z -= Math.min(dt, 0.1) * (0.35 + env.wind.length() * 0.18)
  })
  return (
    <group ref={ref} position={[WINDMILL.x, g + 7.9, WINDMILL.z - 2.0]}>
      <primitive object={sails} />
    </group>
  )
}

export function City() {
  const { group, roadMat } = useMemo(build, [])
  useFrame(() => {
    // wet roads shine a little
    roadMat.roughness = 0.9 - 0.55 * Math.max(env.rain, env.storm)
    roadMat.metalness = 0.25 * env.rain
    cityLights.uLamps.value = env.lamps
  })
  return (
    <>
      <primitive object={group} />
      <Windmill />
    </>
  )
}
