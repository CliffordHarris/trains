// Forests, town trees, rocks and undergrowth: Kenney Nature Kit models, instanced, swaying in the wind.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import CSM from 'three-custom-shader-material/vanilla'
import { CITY, FARM, POND, WINDMILL, groundHeight, inRect, trackDistance } from '../world/layout'
import { instances, matrixAt, model, type ModelName, type Part } from '../world/assets'
import { env } from '../world/env'
import { useStore } from '../store'
import { fbm, mulberry32, noise2, smoothstep } from '../world/noise'

const wind = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) }, uStrength: { value: 0.5 }, uEye: { value: new THREE.Vector3(0, 1e4, 0) }, uFocus: { value: new THREE.Vector3() }, uClear: { value: 0 } }

const SWAY = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWind;
  uniform float uStrength;
  uniform float uHeight;
  uniform float uAmount;
  uniform vec3 uEye;
  uniform vec3 uFocus;
  uniform float uClear;
  void main() {
    vec3 p = position;
    #ifdef USE_INSTANCING
      vec3 root = instanceMatrix[3].xyz;
      // undo the instance rotation so every tree leans the same way
      vec2 dir = vec2(dot(uWind, instanceMatrix[0].xz), dot(uWind, instanceMatrix[2].xz)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
    #else
      vec3 root = vec3(0.0);
      vec2 dir = uWind;
    #endif
    float k = pow(clamp(p.y / uHeight, 0.0, 1.0), 1.8);
    float gust = sin(uTime * 1.3 + root.x * 0.11 + root.z * 0.07) * 0.6 + sin(uTime * 2.9 + root.x * 0.31 - root.z * 0.23) * 0.4;
    float lean = (0.35 + 0.65 * gust) * uStrength * uAmount * k;
    p.xz += dir * lean;
    p.y -= lean * lean * 0.18;
    if (uHeight > 2.0) {
      // a tree the camera is about to pass through sinks out of the way instead of filling the screen
      float top = root.y + uHeight;
      float keep = smoothstep(4.5, 10.0, distance(root.xz, uEye.xz) + max(0.0, uEye.y - top) * 2.0);
      // and so does one standing between the camera and the train
      vec2 ab = uFocus.xz - uEye.xz;
      float t = clamp(dot(root.xz - uEye.xz, ab) / max(dot(ab, ab), 0.01), 0.0, 0.9);
      float off = distance(root.xz, uEye.xz + ab * t) + max(0.0, mix(uEye.y, uFocus.y, t) - top - 1.0) * 2.0;
      keep *= mix(1.0, smoothstep(2.2, 5.5, off), uClear);
      p *= keep;
    }
    csm_Position = p;
  }
`

/** Standard material + a vertex sway that grows with height above the roots. */
function swaying(base: THREE.MeshStandardMaterial, height: number, amount: number) {
  return new CSM({
    baseMaterial: THREE.MeshStandardMaterial,
    color: base.color,
    roughness: 0.9,
    flatShading: true,
    uniforms: { ...wind, uHeight: { value: height }, uAmount: { value: amount } },
    vertexShader: SWAY,
  }) as unknown as THREE.MeshStandardMaterial
}
/** The same motion for the shadow pass, so shadows sway and vanish with their trees. */
function swayingDepth(height: number, amount: number) {
  return new CSM({
    baseMaterial: THREE.MeshDepthMaterial,
    depthPacking: THREE.RGBADepthPacking,
    uniforms: { ...wind, uHeight: { value: height }, uAmount: { value: amount } },
    vertexShader: SWAY,
  }) as unknown as THREE.MeshDepthMaterial
}

interface Kind {
  name: ModelName
  height: number
  sway: number
}
const PINES: Kind[] = [
  { name: 'tree_pine', height: 7.2, sway: 0.22 },
  { name: 'tree_pine_tall', height: 8.4, sway: 0.28 },
  { name: 'tree_dark', height: 6.4, sway: 0.2 },
]
const ROUNDS: Kind[] = [
  { name: 'tree_oak', height: 5.8, sway: 0.2 },
  { name: 'tree_fat', height: 5.2, sway: 0.16 },
  { name: 'tree_oak', height: 6.6, sway: 0.22 },
  { name: 'tree_autumn', height: 6.0, sway: 0.2 },
]
const SMALL: Kind[] = [
  { name: 'bush', height: 0.9, sway: 0.05 },
  { name: 'bush_large', height: 1.2, sway: 0.06 },
  { name: 'flower_red', height: 0.55, sway: 0.05 },
  { name: 'mushroom_red', height: 0.4, sway: 0 },
  { name: 'stump', height: 0.6, sway: 0 },
  { name: 'log', height: 0.7, sway: 0 },
  { name: 'rock_large', height: 1.1, sway: 0 },
  { name: 'rock_small', height: 0.7, sway: 0 },
  { name: 'rock_tall', height: 2.6, sway: 0 },
]

interface Item {
  x: number
  y: number
  z: number
  s: number
  r: number
  tint: THREE.Color
}

function build() {
  const rnd = mulberry32(12345)
  const lists = new Map<Kind, Item[]>()
  const push = (k: Kind, it: Item) => {
    const l = lists.get(k) ?? []
    l.push(it)
    lists.set(k, l)
  }
  const tint = () => new THREE.Color().setHSL(0, 0, 1).multiply(new THREE.Color(0.8 + rnd() * 0.3, 0.86 + rnd() * 0.2, 0.74 + rnd() * 0.3))
  const item = (x: number, y: number, z: number, s: number): Item => ({ x, y, z, s, r: rnd() * 6.28, tint: tint() })

  const wild = (x: number, z: number) => {
    if (trackDistance(x, z) < 7.5) return false
    if (inRect(x, z, CITY, 1)) return false
    if (inRect(x, z, { x0: -68, x1: -32, z0: 80, z1: 101 })) return false
    if (Math.hypot(x - FARM.x, z - FARM.z) < 13 || Math.hypot(x - WINDMILL.x, z - WINDMILL.z) < 7) return false
    return true
  }

  // wild trees everywhere outside town
  for (let i = 0; i < 6200; i++) {
    const x = (rnd() - 0.5) * 400
    const z = (rnd() - 0.5) * 400
    const h = groundHeight(x, z)
    if (h < 0.45 || h > 21 || !wild(x, z)) continue
    const slope = Math.abs(groundHeight(x + 1.5, z) - groundHeight(x - 1.5, z)) + Math.abs(groundHeight(x, z + 1.5) - groundHeight(x, z - 1.5))
    if (slope > 3.4) continue
    const n = fbm(x * 0.018, z * 0.018 + 50, 3)
    let p = smoothstep(-0.25, 0.3, n) * 0.85 + 0.05
    if (h > 4 && h < 18) p += 0.3
    if (rnd() > p) continue
    const pine = h > 4.5 || noise2(x * 0.03 + 9, z * 0.03) > 0.05
    const r = rnd()
    const kind = pine ? PINES[r < 0.5 ? 0 : r < 0.8 ? 1 : 2] : ROUNDS[r < 0.45 ? 0 : r < 0.75 ? 1 : r < 0.94 ? 2 : 3]
    push(kind, item(x, h - 0.12, z, 0.8 + rnd() * 0.55))
  }

  // planted trees in town
  const plant = (x: number, z: number, s = 1) => push(ROUNDS[rnd() < 0.6 ? 0 : 1], item(x, 0, z, s * (0.85 + rnd() * 0.25)))
  for (let x = 8; x <= 92; x += 7) if (Math.abs(x - 50) > 5) plant(x, 13)
  for (let x = 37; x <= 63; x += 6.5) plant(x, 31.5, 0.85)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.28 + 0.2
    const r = 16.5 + rnd() * 3
    const x = POND.x + Math.cos(a) * r
    const z = POND.z + Math.sin(a) * r
    if (z > 79.5 && z < 105 && Math.abs(x - POND.x) > 3) plant(x, z, 1.1)
  }
  for (const [x, z] of [[27, 57], [73, 57], [26, 66.5], [74, 66.5], [28, 82], [72, 82], [30, 102], [70, 102], [-10, 86], [20, 91], [80, 91], [111, 100], [-12, 70], [112, 70], [5, 104], [95, 104]]) plant(x, z)
  for (let x = 2; x <= 98; x += 12) plant(x, -74.5, 0.9)

  // undergrowth in the meadows and woods: bushes, flowers, mushrooms, stumps and logs
  for (let i = 0; i < 5200; i++) {
    const x = (rnd() - 0.5) * 400
    const z = (rnd() - 0.5) * 400
    const h = groundHeight(x, z)
    if (h < 0.5 || h > 14 || !wild(x, z) || trackDistance(x, z) < 5) continue
    const r = rnd()
    const k = r < 0.4 ? 0 : r < 0.62 ? 1 : r < 0.86 ? 2 : r < 0.92 ? 3 : r < 0.97 ? 4 : 5
    push(SMALL[k], item(x, h - 0.04, z, 0.8 + rnd() * 0.7))
  }
  // flower beds beside the line through town make the ride prettier
  for (let x = -24; x <= 124; x += 1.7) {
    if (x > 18 && x < 82) continue
    for (const side of [-1, 1]) {
      if (rnd() < 0.45) continue
      const z = 40 + side * (4.6 + rnd() * 1.6)
      if (Math.abs(x) < 6 || Math.abs(x - 100) < 6) continue
      push(SMALL[rnd() < 0.7 ? 2 : 0], item(x, groundHeight(x, z) - 0.02, z, 0.9 + rnd() * 0.6))
    }
  }

  // rocks on the slopes and shores
  for (let i = 0; i < 2600; i++) {
    const x = (rnd() - 0.5) * 400
    const z = (rnd() - 0.5) * 400
    const h = groundHeight(x, z)
    const ok = (h > 9 && rnd() < 0.5) || (h > -0.4 && h < 0.3 && !inRect(x, z, CITY) && rnd() < 0.5)
    if (!ok || trackDistance(x, z) < 6) continue
    const r = rnd()
    push(SMALL[r < 0.45 ? 6 : r < 0.85 ? 7 : 8], item(x, h - 0.15, z, 0.7 + rnd() * rnd() * 1.6))
  }

  const group = new THREE.Group()
  const leafMats: { mat: THREE.MeshStandardMaterial; base: THREE.Color }[] = []
  for (const [kind, items] of lists) {
    const m = model(kind.name, { height: kind.height })
    const mats = new Map<Part, THREE.Material>()
    for (const p of m.parts) {
      const leafy = /leaf|grass/.test(p.material.name)
      const mat = kind.sway ? swaying(p.material, kind.height, kind.sway * kind.height) : p.material.clone()
      mat.flatShading = true
      mats.set(p, mat)
      if (leafy || /dirt|stone/.test(p.material.name)) leafMats.push({ mat: mat as THREE.MeshStandardMaterial, base: p.material.color.clone() })
    }
    const g = instances(
      m,
      items.map((it, i) => matrixAt(it.x, it.y, it.z, it.r, it.s, it.s * (0.9 + (i % 5) * 0.05))),
      { material: (p) => mats.get(p)! },
    )
    // per-tree colour variation on the foliage only
    g.children.forEach((c, pi) => {
      const im = c as THREE.InstancedMesh
      if (!/leaf|grass/.test(m.parts[pi].material.name)) return
      items.forEach((it, i) => im.setColorAt(i, it.tint))
      im.instanceColor!.needsUpdate = true
    })
    if (kind.sway && kind.height > 2) {
      const depth = swayingDepth(kind.height, kind.sway * kind.height)
      g.children.forEach((c) => ((c as THREE.Mesh).customDepthMaterial = depth))
    }
    // undergrowth is too small to be worth a shadow pass
    if (kind.height < 1.3 && !kind.name.startsWith('rock')) g.children.forEach((c) => (c.castShadow = false))
    group.add(g)
  }
  return { group, leafMats }
}

const _white = new THREE.Color('#f4f7fb')

export function Trees() {
  const { group, leafMats } = useMemo(build, [])
  useFrame(({ camera }) => {
    wind.uTime.value = env.elapsed
    wind.uEye.value.copy(camera.position)
    wind.uFocus.value.copy(env.focus)
    wind.uClear.value = useStore.getState().camera === 'orbit' ? 0 : 1
    const w = env.wind.length()
    wind.uStrength.value = 0.15 + w * 0.12 + env.storm * 0.6
    if (w > 0.001) wind.uWind.value.set(env.wind.x / w, env.wind.z / w)
    // dusting of snow
    for (const l of leafMats) l.mat.color.copy(l.base).lerp(_white, env.snowCover * 0.82)
  })
  return <primitive object={group} />
}
