// Shared materials. Emissive ones are driven every frame from env.lamps.
import * as THREE from 'three'
import { mulberry32 } from './noise'

export const matFlat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 })
export const matFlatDouble = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.85,
  side: THREE.DoubleSide,
})
/** Window glass that lights up at night. */
export const matGlow = new THREE.MeshStandardMaterial({
  color: '#30455c',
  roughness: 0.25,
  metalness: 0.2,
  emissive: '#ffc470',
  emissiveIntensity: 0,
})
export const matLamp = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd596', emissiveIntensity: 0 })
export const matHeadlight = new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff1c4', emissiveIntensity: 0.2 })
export const matTail = new THREE.MeshStandardMaterial({ color: '#a01818', emissive: '#ff2a1a', emissiveIntensity: 0.2 })
export const matBlink = new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff2010', emissiveIntensity: 0 })
export const matSignalGo = new THREE.MeshStandardMaterial({ color: '#103a18', emissive: '#35ff6a', emissiveIntensity: 0 })
export const matSignalStop = new THREE.MeshStandardMaterial({ color: '#3a1010', emissive: '#ff3525', emissiveIntensity: 0 })
export const matTunnel = new THREE.MeshStandardMaterial({ color: '#2b2724', roughness: 1, side: THREE.DoubleSide, emissive: '#3a2a18', emissiveIntensity: 0.35 })

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

/** Soft round blob used for pools of lamp light on the ground. */
function makePoolTexture() {
  const [c, g] = canvas(128, 128)
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, 'rgba(255,214,150,1)')
  grd.addColorStop(0.35, 'rgba(255,196,120,0.45)')
  grd.addColorStop(1, 'rgba(255,180,100,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
export const matPool = new THREE.MeshBasicMaterial({
  map: makePoolTexture(),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
  fog: false,
})

/** 8x8 grid of windows, tiled over building facades. Returns [colour map, emissive map]. */
export const WIN_GRID = 8
function makeWindowTextures() {
  const S = 512
  const cell = S / WIN_GRID
  const rnd = mulberry32(7)
  const [c1, g1] = canvas(S, S)
  const [c2, g2] = canvas(S, S)
  g1.fillStyle = '#ffffff'
  g1.fillRect(0, 0, S, S)
  g2.fillStyle = '#000000'
  g2.fillRect(0, 0, S, S)
  const lit = ['#ffd27a', '#ffe2a6', '#ffc35c', '#fff0cf', '#bcd6ff']
  for (let r = 0; r < WIN_GRID; r++) {
    for (let col = 0; col < WIN_GRID; col++) {
      const x = col * cell + cell * 0.2
      const y = r * cell + cell * 0.18
      const w = cell * 0.6
      const h = cell * 0.56
      g1.fillStyle = '#dfe3e6'
      g1.fillRect(x - 3, y - 3, w + 6, h + 8)
      g1.fillStyle = rnd() < 0.5 ? '#41566b' : '#4b6379'
      g1.fillRect(x, y, w, h)
      g1.fillStyle = 'rgba(255,255,255,0.14)'
      g1.fillRect(x, y, w, h * 0.35)
      if (rnd() < 0.55) {
        g2.fillStyle = lit[Math.floor(rnd() * lit.length)]
        g2.globalAlpha = 0.55 + rnd() * 0.45
        g2.fillRect(x, y, w, h)
        g2.globalAlpha = 1
      }
    }
  }
  const out = [c1, c2].map((c) => {
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  })
  return out as [THREE.CanvasTexture, THREE.CanvasTexture]
}
const [winMap, winEmissive] = makeWindowTextures()
export const matBuilding = new THREE.MeshStandardMaterial({
  map: winMap,
  emissiveMap: winEmissive,
  emissive: '#ffffff',
  emissiveIntensity: 0,
  vertexColors: true,
  roughness: 0.8,
})

export function makeSignTexture(text: string, bg = '#1f4d43', fg = '#f6ecd2') {
  const [c, g] = canvas(512, 96)
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 96)
  g.strokeStyle = fg
  g.lineWidth = 5
  g.strokeRect(7, 7, 498, 82)
  g.fillStyle = fg
  g.font = '600 50px Georgia, serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 256, 51)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export function makeClockTexture() {
  const [c, g] = canvas(128, 128)
  g.fillStyle = '#f7f1df'
  g.beginPath()
  g.arc(64, 64, 62, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#2a2a2a'
  g.lineWidth = 6
  g.stroke()
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    g.lineWidth = i % 3 === 0 ? 6 : 3
    g.beginPath()
    g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46)
    g.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
