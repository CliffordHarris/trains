import { track, TRACK_LEN, tunnels, bridges, naturalHeight, groundHeight, STOP_S, CROSS_TRACK_S, CROSS_ROAD_S, loopA, loopB, WATER_Y } from '../src/world/layout'
console.log('track len', TRACK_LEN.toFixed(1), 'n', track.n)
const fmt = (s: number) => { const p = track.pts[Math.round(s / track.step) % track.n]; return `${s.toFixed(0)} (${p.x.toFixed(0)},${p.z.toFixed(0)})` }
console.log('tunnels', tunnels.map(t => fmt(t.s0) + ' -> ' + fmt(t.s1)))
console.log('bridges', bridges.map(t => fmt(t.s0) + ' -> ' + fmt(t.s1)))
console.log('stop', STOP_S, 'cross', CROSS_TRACK_S, CROSS_ROAD_S, 'loops', loopA.len, loopB.len)
// ascii map
let out = ''
for (let z = -200; z <= 200; z += 6) {
  let row = ''
  for (let x = -200; x <= 200; x += 3) {
    const h = groundHeight(x, z)
    let c = h < WATER_Y ? '~' : h < 0.3 ? '.' : h < 4 ? ',' : h < 12 ? 'o' : h < 24 ? 'O' : '#'
    let near = false
    for (let i = 0; i < track.n; i += 2) { const p = track.pts[i]; if (Math.abs(p.x - x) < 1.6 && Math.abs(p.z - z) < 3.1) { near = true; break } }
    if (near) c = '='
    row += c
  }
  out += row + '\n'
}
console.log(out)
// min curve radius
let minR = 1e9
for (let i = 0; i < track.n; i++) {
  const a = track.pts[i], b = track.pts[(i + 8) % track.n], c = track.pts[(i + 16) % track.n]
  const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(a.x - c.x, a.z - c.z)
  const area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2
  if (area > 1e-6) minR = Math.min(minR, (ab * bc * ca) / (4 * area))
}
console.log('min radius', minR.toFixed(1))
