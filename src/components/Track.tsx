import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { STOP_S, TRACK_LEN, bridges, groundHeight, track, tunnels } from '../world/layout'
import { Batch, StaticSet, frameAt, sweep } from '../world/builders'
import { matFlat, matSignalGo, matSignalStop, matTunnel } from '../world/materials'
import { train } from '../world/env'

/** Arch cross-section shared by the tunnel lining and the portals. */
const ARCH_W = 2.75
const ARCH_WALL = 2.2

function archStrips(grow: number): [number, number, number, number][] {
  const w = ARCH_W + grow
  const pts: [number, number][] = [[-w, -0.1], [-w, ARCH_WALL]]
  for (let i = 1; i < 10; i++) {
    const a = Math.PI - (i / 10) * Math.PI
    pts.push([Math.cos(a) * w, ARCH_WALL + Math.sin(a) * w])
  }
  pts.push([w, ARCH_WALL], [w, -0.1], [-w, -0.1])
  const out: [number, number, number, number][] = []
  for (let i = 0; i < pts.length - 1; i++) out.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]])
  return out
}

function portalGeo() {
  const s = new THREE.Shape()
  const W = 6.0
  const H = 7.0
  s.moveTo(-W, -1.5)
  s.lineTo(-W, H)
  s.lineTo(W, H)
  s.lineTo(W, -1.5)
  s.lineTo(ARCH_W, -1.5)
  s.lineTo(ARCH_W, ARCH_WALL)
  s.absarc(0, ARCH_WALL, ARCH_W, 0, Math.PI, false)
  s.lineTo(-ARCH_W, -1.5)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 6, bevelEnabled: false, curveSegments: 10 })
  g.translate(0, 0, -3)
  return g
}

function build() {
  const b = new Batch()

  // ballast bed, rails and sleepers all the way round
  const ballast = sweep(track, 0, TRACK_LEN, 1, [
    [-3.0, -0.35, -2.0, 0.16],
    [-2.0, 0.16, 2.0, 0.16],
    [2.0, 0.16, 3.0, -0.35],
  ])
  b.add(ballast, '#8f8779')
  for (const cx of [-0.78, 0.78]) {
    const rail = sweep(track, 0, TRACK_LEN, 0.75, [
      [cx - 0.07, 0.17, cx - 0.07, 0.34],
      [cx - 0.07, 0.34, cx + 0.07, 0.34],
      [cx + 0.07, 0.34, cx + 0.07, 0.17],
    ])
    b.add(rail, '#5b6068')
  }
  const nSleepers = Math.round(TRACK_LEN / 0.95)
  for (let i = 0; i < nSleepers; i++) {
    const f = frameAt(track, (i / nSleepers) * TRACK_LEN)
    b.box(0.3, 0.1, 2.4, f.p.x, 0.2, f.p.z, '#5d4632', f.yaw)
  }

  // tunnels: stone portals at both ends
  for (const t of tunnels) {
    for (const s of [t.s0, t.s1]) {
      const f = frameAt(track, s)
      b.add(portalGeo(), '#a19b90', [f.p.x, 0, f.p.z], [0, Math.atan2(f.t.x, f.t.z), 0])
      // capstone
      b.box(6.5, 0.45, 12.6, f.p.x, 7.2, f.p.z, '#8a847a', f.yaw)
    }
  }

  // bridges: deck, piers and a simple truss
  for (const br of bridges) {
    const s0 = br.s0 - 3
    const s1 = br.s1 + 3
    b.add(
      sweep(track, s0, s1, 1, [
        [-3.2, -0.05, 3.2, -0.05],
        [3.2, -0.05, 3.2, -0.45],
        [3.2, -0.45, -3.2, -0.45],
        [-3.2, -0.45, -3.2, -0.05],
      ]),
      '#4c4f55',
    )
    const red = '#a8442f'
    for (const side of [-1, 1]) {
      for (const y of [0.15, 3.3]) {
        const x = side * 3.0
        b.add(
          sweep(track, s0, s1, 1, [
            [x - 0.14, y - 0.14, x - 0.14, y + 0.14],
            [x - 0.14, y + 0.14, x + 0.14, y + 0.14],
            [x + 0.14, y + 0.14, x + 0.14, y - 0.14],
            [x + 0.14, y - 0.14, x - 0.14, y - 0.14],
          ]),
          red,
        )
      }
    }
    const bay = 3.2
    const nb = Math.round((s1 - s0) / bay)
    for (let i = 0; i <= nb; i++) {
      const s = s0 + ((s1 - s0) * i) / nb
      const f = frameAt(track, s)
      for (const side of [-1, 1]) {
        const x = f.p.x + f.r.x * 3.0 * side
        const z = f.p.z + f.r.z * 3.0 * side
        b.box(0.22, 3.2, 0.22, x, 1.7, z, red, f.yaw)
        if (i < nb) {
          const g = frameAt(track, s + (s1 - s0) / nb / 2)
          const len = Math.hypot((s1 - s0) / nb, 3.1)
          const tilt = Math.atan2(3.1, (s1 - s0) / nb) * (i % 2 === 0 ? 1 : -1)
          b.box(len, 0.16, 0.16, g.p.x + g.r.x * 3.0 * side, 1.72, g.p.z + g.r.z * 3.0 * side, red, 0, [0, g.yaw, tilt])
        }
      }
      // cross beams overhead
      if (i % 2 === 0) b.box(0.2, 0.2, 6.0, f.p.x, 3.3, f.p.z, red, f.yaw)
      // stone piers
      if (i % 3 === 1) {
        const gh = groundHeight(f.p.x, f.p.z)
        if (gh < -0.4) b.box(1.6, -gh, 6.6, f.p.x, (gh - 0.9) / 2, f.p.z, '#9a9489', f.yaw)
      }
    }
    for (const s of [s0, s1]) {
      const f = frameAt(track, s)
      b.box(2.4, 2.6, 8, f.p.x, -1.42, f.p.z, '#9a9489', f.yaw)
    }
  }

  // signals before the station and level-crossing furniture is in Traffic
  const set = new StaticSet()
  const sig = frameAt(track, STOP_S + 12)
  const sx = sig.p.x - sig.r.x * 2.6
  const sz = sig.p.z - sig.r.z * 2.6
  b.cyl(0.09, 0.11, 4.6, sx, 2.3, sz, '#3a3d42', 8)
  b.box(0.35, 1.1, 0.5, sx, 4.4, sz, '#1f2125')

  const solid = b.mesh(matFlat)

  // tunnel lining
  const tube = new Batch()
  for (const t of tunnels) tube.add(sweep(track, t.s0 - 2.9, t.s1 + 2.9, 1.5, archStrips(0.06)), '#000')
  const tubeMesh = new THREE.Mesh(tube.build(), matTunnel)
  tubeMesh.receiveShadow = true
  // dim lamps along the tunnel wall (always on)
  const lamps = new Batch()
  for (const t of tunnels) {
    for (let s = t.s0 + 6; s < t.s1 - 3; s += 11) {
      const f = frameAt(track, s)
      lamps.box(0.5, 0.16, 0.12, f.p.x - f.r.x * 2.68, 3.0, f.p.z - f.r.z * 2.68, '#fff', f.yaw)
    }
  }
  const lampMesh = new THREE.Mesh(lamps.build(), new THREE.MeshStandardMaterial({ color: '#ffe2a8', emissive: '#ffb14a', emissiveIntensity: 3 }))

  const go = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matSignalGo)
  go.position.set(sx - 0.2, 4.1, sz)
  const stop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matSignalStop)
  stop.position.set(sx - 0.2, 4.7, sz)

  const group = new THREE.Group()
  group.add(solid, tubeMesh, lampMesh, go, stop, set.toGroup())
  return group
}

export function Track() {
  const group = useMemo(build, [])
  useFrame(() => {
    const dwell = train.phase === 'dwell'
    matSignalGo.emissiveIntensity = dwell ? 0 : 3
    matSignalStop.emissiveIntensity = dwell ? 3 : 0
  })
  return <primitive object={group} />
}
