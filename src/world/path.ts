import * as THREE from 'three'

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()

/** A polyline resampled at uniform spacing, addressable by distance. */
export class PolyPath {
  pts: THREE.Vector3[] = []
  len: number
  step: number
  n: number
  closed: boolean

  constructor(raw: THREE.Vector3[], closed = true, step = 0.5) {
    this.closed = closed
    const src = closed ? [...raw, raw[0]] : raw
    const cum = [0]
    for (let i = 1; i < src.length; i++) cum.push(cum[i - 1] + src[i].distanceTo(src[i - 1]))
    const total = cum[cum.length - 1]
    const n = Math.max(2, Math.round(total / step))
    this.len = total
    this.n = n
    this.step = total / n
    let j = 0
    for (let i = 0; i <= n; i++) {
      const d = Math.min(total, i * this.step)
      while (j < cum.length - 2 && cum[j + 1] < d) j++
      const f = (d - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j])
      this.pts.push(src[j].clone().lerp(src[j + 1], f))
    }
  }

  wrap(s: number) {
    if (this.closed) return ((s % this.len) + this.len) % this.len
    return Math.min(this.len, Math.max(0, s))
  }

  at(s: number, out: THREE.Vector3) {
    const f = this.wrap(s) / this.step
    let i = Math.floor(f)
    if (i >= this.n) i = this.n - 1
    return out.lerpVectors(this.pts[i], this.pts[i + 1], f - i)
  }

  tan(s: number, out: THREE.Vector3) {
    this.at(s + 0.75, _a)
    this.at(s - 0.75, _b)
    return out.subVectors(_a, _b).normalize()
  }

  nearestS(x: number, z: number) {
    let best = 0
    let bd = Infinity
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[i]
      const d = (p.x - x) ** 2 + (p.z - z) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
    return best * this.step
  }
}

/** Dense outline of a rounded rectangle in the XZ plane. */
export function roundedRect(x0: number, z0: number, x1: number, z1: number, r: number) {
  const out: THREE.Vector3[] = []
  const corners: [number, number, number][] = [
    [x1 - r, z0 + r, -Math.PI / 2],
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, Math.PI / 2],
    [x0 + r, z0 + r, Math.PI],
  ]
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2)
      out.push(new THREE.Vector3(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r))
    }
  }
  return out
}
