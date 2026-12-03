import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * CC0 models (Kenney, Quaternius) served from /models. Everything is loaded once before the
 * scene mounts, so the scene components can stay synchronous.
 */
export const MODEL_NAMES = [
  'tree_oak', 'tree_fat', 'tree_pine', 'tree_pine_tall', 'tree_dark', 'tree_autumn', 'bush', 'bush_large',
  'rock_large', 'rock_small', 'rock_tall', 'stump', 'log', 'flower_red', 'mushroom_red', 'pumpkin',
  'building_a', 'building_b', 'building_c', 'building_d', 'building_e', 'building_f', 'building_g', 'building_h',
  'skyscraper_a', 'skyscraper_b', 'skyscraper_c',
  'sedan', 'sedan_sports', 'hatchback_sports', 'suv', 'suv_luxury', 'taxi', 'police_car', 'van', 'delivery_van',
  'truck', 'truck_flat', 'delivery_flat', 'firetruck', 'ambulance', 'garbage_truck', 'tractor',
  'mini_female_a', 'mini_female_b', 'mini_female_c', 'mini_female_d', 'mini_female_e', 'mini_female_f',
  'mini_male_a', 'mini_male_b', 'mini_male_c', 'mini_male_d', 'mini_male_e', 'mini_male_f',
  'deer', 'stag', 'fox', 'shiba', 'cat',
  'barrel', 'barrels', 'crate', 'fence', 'tent', 'campfire',
] as const
export type ModelName = (typeof MODEL_NAMES)[number]

const gltfs = new Map<string, GLTF>()

export async function loadAssets(onProgress?: (done: number, total: number) => void) {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  let done = 0
  await Promise.all(
    MODEL_NAMES.map(async (name) => {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`)
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const sm = m as THREE.MeshStandardMaterial
          if (sm.map) sm.map = sharedTexture(sm.map)
        }
      })
      gltfs.set(name, gltf)
      onProgress?.(++done, MODEL_NAMES.length)
    }),
  )
}

/**
 * Every model file carries its own copy of its kit's colour atlas. Uploading each copy would waste
 * tens of megabytes of video memory, so identical images are folded into one texture.
 */
const atlases = new Map<string, THREE.Texture>()
let probe: CanvasRenderingContext2D | null = null
function sharedTexture(t: THREE.Texture): THREE.Texture {
  const img = t.image as ImageBitmap | undefined
  if (!img || !img.width) return t
  if (!probe) {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    probe = c.getContext('2d', { willReadFrequently: true })
  }
  if (!probe) return t
  probe.clearRect(0, 0, 32, 32)
  probe.drawImage(img, 0, 0, 32, 32)
  const px = probe.getImageData(0, 0, 32, 32).data
  let h = 0
  for (let i = 0; i < px.length; i++) h = (h * 31 + px[i]) | 0
  const key = [img.width, img.height, h, t.flipY, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.channel, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation].join()
  const first = atlases.get(key)
  if (first) return first
  atlases.set(key, t)
  return t
}

export function gltf(name: ModelName) {
  const g = gltfs.get(name)
  if (!g) throw new Error(`model ${name} is not loaded`)
  return g
}

/* ---------- materials: the kits ship unlit or plain materials; give them all the same lit look ---------- */

/**
 * The nature and prop kits use a handful of named flat-colour materials. Their stock colours are
 * pastel; these fit the rest of the scene better.
 */
const PALETTE: Record<string, string> = {
  leafsGreen: '#5fae4a',
  leafsDark: '#2f7a4c',
  leafsFall: '#e08a3c',
  woodBark: '#7a5236',
  woodBarkDark: '#5d4030',
  woodBirch: '#e8e2d4',
  woodInner: '#e6cfa4',
  wood: '#b98a5e',
  woodDark: '#8a6242',
  grass: '#6fae4a',
  dirt: '#8f8a82',
  stone: '#a9adb2',
  colorRed: '#d1495b',
  metal: '#c9ced6',
  metalDark: '#7d848e',
  metalRed: '#c9483b',
  _defaultMat: '#f2efe6',
}

const litCache = new Map<string, THREE.MeshStandardMaterial>()

export function litMaterial(src: THREE.Material, flat: boolean): THREE.MeshStandardMaterial {
  const key = src.uuid + (flat ? 'f' : 's')
  let m = litCache.get(key)
  if (!m) {
    const s = src as THREE.MeshStandardMaterial
    m = new THREE.MeshStandardMaterial({
      color: !s.map && PALETTE[s.name] ? new THREE.Color(PALETTE[s.name]) : s.color ? s.color.clone() : new THREE.Color('#fff'),
      map: s.map ?? null,
      vertexColors: s.vertexColors,
      roughness: 0.82,
      metalness: 0,
      flatShading: flat,
      transparent: s.transparent,
      opacity: s.opacity,
      alphaTest: s.alphaTest,
      side: s.side,
    })
    m.name = s.name
    litCache.set(key, m)
  }
  return m
}

/* ---------- static use: geometry baked to world space, one piece per material ---------- */

export interface Part {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
}
export interface Model {
  parts: Part[]
  size: THREE.Vector3
  /** factor applied to the source model */
  scale: number
}
export interface Fit {
  /** scale uniformly so the model is this tall / long (x after yaw) / wide (z after yaw) */
  height?: number
  length?: number
  width?: number
  /** or a plain scale factor */
  scale?: number
  /** turn the source model about Y before fitting (radians) */
  yaw?: number
}

/** Quantised (normalised integer) attributes cannot hold baked transforms, so copy them out as floats. */
function floatAttr(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, itemSize: number) {
  const out = new Float32Array(a.count * itemSize)
  for (let i = 0; i < a.count; i++) {
    out[i * itemSize] = a.getX(i)
    if (itemSize > 1) out[i * itemSize + 1] = a.getY(i)
    if (itemSize > 2) out[i * itemSize + 2] = a.getZ(i)
  }
  return new THREE.BufferAttribute(out, itemSize)
}

const modelCache = new Map<string, Model>()

export function model(name: ModelName, fit: Fit = {}): Model {
  const key = name + JSON.stringify(fit)
  const hit = modelCache.get(key)
  if (hit) return hit

  const root = gltf(name).scene
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.geometry
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', floatAttr(src.attributes.position, 3))
    if (src.attributes.normal) g.setAttribute('normal', floatAttr(src.attributes.normal, 3))
    g.setAttribute('uv', src.attributes.uv ? floatAttr(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2))
    if (src.index) g.setIndex(src.index.clone())
    g.applyMatrix4(mesh.matrixWorld)
    if (!g.attributes.normal) g.computeVertexNormals()
    else g.normalizeNormals()
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (mats.length === 1 || !src.groups.length) {
      const list = byMat.get(mats[0]) ?? []
      list.push(g)
      byMat.set(mats[0], list)
    } else {
      // split multi-material meshes by group
      const ni = g.toNonIndexed()
      for (const grp of src.groups) {
        const sub = new THREE.BufferGeometry()
        for (const k of ['position', 'normal', 'uv'] as const) {
          const a = ni.attributes[k] as THREE.BufferAttribute
          sub.setAttribute(k, new THREE.BufferAttribute((a.array as Float32Array).slice(grp.start * a.itemSize, (grp.start + grp.count) * a.itemSize), a.itemSize))
        }
        const m = mats[grp.materialIndex ?? 0]
        const list = byMat.get(m) ?? []
        list.push(sub)
        byMat.set(m, list)
      }
    }
  })

  const parts: Part[] = []
  for (const [mat, list] of byMat) {
    const merged = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false)!
    parts.push({ geometry: merged, material: litMaterial(mat, false) })
  }

  // fit: turn, sit on the ground, centre, scale
  const box = new THREE.Box3()
  const m4 = new THREE.Matrix4()
  if (fit.yaw) for (const p of parts) p.geometry.applyMatrix4(m4.makeRotationY(fit.yaw))
  for (const p of parts) {
    p.geometry.computeBoundingBox()
    box.union(p.geometry.boundingBox!)
  }
  const size = box.getSize(new THREE.Vector3())
  let s = fit.scale ?? 1
  if (fit.height) s = fit.height / size.y
  else if (fit.length) s = fit.length / size.x
  else if (fit.width) s = fit.width / size.z
  const cx = (box.min.x + box.max.x) / 2
  const cz = (box.min.z + box.max.z) / 2
  m4.makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz))
  for (const p of parts) {
    p.geometry.applyMatrix4(m4)
    p.geometry.computeBoundingBox()
    p.geometry.computeBoundingSphere()
  }
  const out = { parts, size: size.multiplyScalar(s), scale: s }
  modelCache.set(key, out)
  return out
}

/** Many copies of one model in a handful of draw calls. */
export function instances(m: Model, matrices: THREE.Matrix4[], opts: { cast?: boolean; receive?: boolean; material?: (p: Part) => THREE.Material } = {}) {
  const group = new THREE.Group()
  if (!matrices.length) return group
  for (const p of m.parts) {
    const im = new THREE.InstancedMesh(p.geometry, opts.material ? opts.material(p) : p.material, matrices.length)
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i])
    im.instanceMatrix.needsUpdate = true
    im.castShadow = opts.cast ?? true
    im.receiveShadow = opts.receive ?? true
    im.computeBoundingSphere()
    group.add(im)
  }
  return group
}

/** A single placed copy (shares geometry with every other copy). */
export function place(m: Model, x: number, y: number, z: number, ry = 0, s = 1) {
  const group = new THREE.Group()
  for (const p of m.parts) {
    const mesh = new THREE.Mesh(p.geometry, p.material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  group.position.set(x, y, z)
  group.rotation.y = ry
  group.scale.setScalar(s)
  return group
}

const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
export function matrixAt(x: number, y: number, z: number, ry = 0, s = 1, sy = s) {
  _e.set(0, ry, 0)
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(s, sy, s))
}

/* ---------- moving things: keep the node hierarchy (wheels, bones) ---------- */

function relight(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = !(mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh
    const flat = !mesh.geometry.attributes.normal
    if (flat) mesh.geometry.computeVertexNormals()
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => litMaterial(m, false)) : litMaterial(mesh.material, false)
  })
}

export interface Rig {
  /** add this to the scene; it sits on the ground, faces +X and is `size` big */
  root: THREE.Group
  inner: THREE.Object3D
  size: THREE.Vector3
  mixer: THREE.AnimationMixer | null
  clips: Map<string, THREE.AnimationClip>
  current: THREE.AnimationAction | null
}

/** A posable copy: skinned characters and animals, or vehicles whose wheels turn. */
export function rig(name: ModelName, fit: Fit = {}): Rig {
  const g = gltf(name)
  const inner = cloneSkinned(g.scene)
  relight(inner)
  const root = new THREE.Group()
  const turn = new THREE.Group()
  turn.rotation.y = fit.yaw ?? 0
  turn.add(inner)
  root.add(turn)
  root.updateMatrixWorld(true)
  inner.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.update())
  const box = new THREE.Box3().setFromObject(turn, true)
  const size = box.getSize(new THREE.Vector3())
  let s = fit.scale ?? 1
  if (fit.height) s = fit.height / size.y
  else if (fit.length) s = fit.length / size.x
  else if (fit.width) s = fit.width / size.z
  turn.scale.setScalar(s)
  turn.position.set((-(box.min.x + box.max.x) / 2) * s, -box.min.y * s, (-(box.min.z + box.max.z) / 2) * s)
  const clips = new Map<string, THREE.AnimationClip>()
  for (const c of g.animations) {
    // Quaternius names look like "AnimalArmature|Walk"; keep the short name too
    clips.set(c.name, c)
    const short = c.name.split('|').pop()!
    if (!clips.has(short)) clips.set(short, c)
  }
  return { root, inner, size: size.multiplyScalar(s), mixer: g.animations.length ? new THREE.AnimationMixer(inner) : null, clips, current: null }
}

/** Cross-fade to a named clip (first match wins). */
export function play(r: Rig, names: string[], fade = 0.25, timeScale = 1) {
  if (!r.mixer) return
  for (const n of names) {
    const clip = r.clips.get(n)
    if (!clip) continue
    const next = r.mixer.clipAction(clip)
    next.timeScale = timeScale
    if (r.current === next) return
    next.reset().fadeIn(fade).play()
    r.current?.fadeOut(fade)
    r.current = next
    return
  }
}
