// Rain streaks and snowflakes. Both live in a box that follows the camera and
// are animated entirely in the vertex shader.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../world/env'
import { mulberry32 } from '../world/noise'

const RAIN = 14000
const SNOW = 9000

const common = /* glsl */ `
uniform float uTime; uniform vec3 uCenter; uniform vec3 uWind;
const vec3 BOX = vec3(110.0, 60.0, 110.0);
vec3 wrapBox(vec3 p) { return uCenter + mod(p - uCenter + BOX * 0.5, BOX) - BOX * 0.5; }
`

export function Weather() {
  const rain = useRef<THREE.LineSegments>(null!)
  const snow = useRef<THREE.Points>(null!)

  const { rainGeo, rainMat, snowGeo, snowMat } = useMemo(() => {
    const rnd = mulberry32(77)
    const rp = new Float32Array(RAIN * 2 * 3)
    const re = new Float32Array(RAIN * 2)
    for (let i = 0; i < RAIN; i++) {
      const x = rnd(), y = rnd(), z = rnd()
      rp.set([x, y, z, x, y, z], i * 6)
      re[i * 2 + 1] = 1
    }
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3))
    rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(re, 1))
    const rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector3() },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color('#c9d8e6') },
      },
      vertexShader: /* glsl */ `
        attribute float aEnd; varying float vEnd;
        ${common}
        void main() {
          float speed = 38.0 + 14.0 * fract(position.x * 91.7);
          vec3 fall = vec3(uWind.x * 2.2, -speed, uWind.z * 2.2);
          vec3 p = position * BOX + fall * uTime;
          p = wrapBox(p);
          p -= normalize(fall) * aEnd * (1.1 + fract(position.z * 57.3) * 0.9);
          vEnd = aEnd;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; uniform vec3 uColor; varying float vEnd;
        void main() { gl_FragColor = vec4(uColor, uOpacity * (0.25 + 0.75 * vEnd)); }`,
    })

    const sp = new Float32Array(SNOW * 3)
    for (let i = 0; i < SNOW * 3; i++) sp[i] = rnd()
    const snowGeo = new THREE.BufferGeometry()
    snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    const snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector3() },
        uOpacity: { value: 0 },
        uScale: { value: 1 },
      },
      vertexShader: /* glsl */ `
        uniform float uScale;
        ${common}
        void main() {
          float k = fract(position.x * 37.1 + position.z * 11.3);
          vec3 p = position * BOX;
          p.y -= uTime * (2.2 + 1.6 * k);
          p.x += uWind.x * uTime * 0.8 + sin(uTime * (0.6 + k) + k * 40.0) * 1.2;
          p.z += uWind.z * uTime * 0.8 + cos(uTime * (0.5 + k) + k * 23.0) * 1.2;
          p = wrapBox(p);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * (0.16 + 0.14 * k) / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.2, d) * uOpacity);
        }`,
    })
    return { rainGeo, rainMat, snowGeo, snowMat }
  }, [])

  useFrame((state) => {
    const cam = state.camera
    // centre the volume a little ahead of the camera
    const c = rainMat.uniforms.uCenter.value as THREE.Vector3
    cam.getWorldDirection(c).multiplyScalar(32).add(cam.position)
    c.y = Math.max(c.y, 22)
    snowMat.uniforms.uCenter.value.copy(c)
    for (const m of [rainMat, snowMat]) {
      m.uniforms.uTime.value = env.elapsed % 3600
      m.uniforms.uWind.value.copy(env.wind)
    }
    rainMat.uniforms.uOpacity.value = Math.min(1, env.rain * 1.3) * (0.35 + 0.25 * env.day) + env.flash * 0.3
    rainMat.uniforms.uColor.value.copy(env.skyHorizon).lerp(_white, 0.55)
    rain.current.visible = env.rain > 0.02
    rainGeo.setDrawRange(0, Math.floor(RAIN * Math.min(1, 0.25 + env.rain)) * 2)
    snowMat.uniforms.uOpacity.value = env.snow * (0.45 + 0.5 * env.day)
    snowMat.uniforms.uScale.value = state.size.height * state.viewport.dpr * 1.2
    snow.current.visible = env.snow > 0.02
    snowGeo.setDrawRange(0, Math.floor(SNOW * env.snow))
  })

  return (
    <>
      <lineSegments ref={rain} geometry={rainGeo} material={rainMat} frustumCulled={false} renderOrder={5} />
      <points ref={snow} geometry={snowGeo} material={snowMat} frustumCulled={false} renderOrder={5} />
    </>
  )
}
const _white = new THREE.Color('#ffffff')
