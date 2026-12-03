// Time of day + weather: drives sun/moon, sky dome, stars, fog, clouds and all "lamp" materials.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../world/env'
import { useStore, WEATHERS, type Weather } from '../store'
import { clamp, damp, mulberry32, smoothstep } from '../world/noise'
import { matBuilding, matGlow, matHeadlight, matLamp, matPool, matTail } from '../world/materials'
import { Batch } from '../world/builders'

const TARGETS: Record<Weather, { overcast: number; clouds: number; rain: number; snow: number; fog: number; storm: number }> = {
  sunny: { overcast: 0, clouds: 0.22, rain: 0, snow: 0, fog: 0, storm: 0 },
  cloudy: { overcast: 0.5, clouds: 0.75, rain: 0, snow: 0, fog: 0, storm: 0 },
  rain: { overcast: 0.85, clouds: 1, rain: 0.65, snow: 0, fog: 0.08, storm: 0 },
  storm: { overcast: 1, clouds: 1, rain: 1, snow: 0, fog: 0.1, storm: 1 },
  snow: { overcast: 0.7, clouds: 0.9, rain: 0, snow: 1, fog: 0.12, storm: 0 },
  fog: { overcast: 0.55, clouds: 0.5, rain: 0, snow: 0, fog: 1, storm: 0 },
}

const C = (hex: string) => new THREE.Color(hex)
const NIGHT_TOP = C('#060a1a')
const DAY_TOP = C('#2f7fd6')
const DUSK_TOP = C('#3b3f7d')
const NIGHT_HOR = C('#111a36')
const DAY_HOR = C('#bfdff5')
const DUSK_HOR = C('#ff9a55')
const GRAY_TOP = C('#66727f')
const GRAY_HOR = C('#aeb7be')
const SUN_HIGH = C('#fff3df')
const SUN_LOW = C('#ffa45e')
const MOON = C('#9fb6ff')
const tmp = new THREE.Color()
const tmp2 = new THREE.Color()
const _dir = new THREE.Vector3()

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const skyFrag = /* glsl */ `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uMoonDir;
uniform float uSun; uniform float uMoon;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uTop, pow(max(d.y, 0.0), 0.5));
  if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.55, clamp(-d.y * 5.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 400.0) * 0.8 + pow(sd, 22.0) * 0.16) * uSun;
  col += uSunColor * smoothstep(0.9993, 0.9996, sd) * 7.0 * uSun;
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.82, 0.88, 1.0) * (smoothstep(0.99945, 0.9996, md) * 2.6 + pow(md, 260.0) * 0.22) * uMoon;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function Atmosphere() {
  const { scene, camera } = useThree()
  const sun = useRef<THREE.DirectionalLight>(null!)
  const hemi = useRef<THREE.HemisphereLight>(null!)
  const dome = useRef<THREE.Mesh>(null!)
  const stars = useRef<THREE.Points>(null!)
  const auto = useRef({ t: 25 })
  const lightning = useRef({ next: 4, second: 0 })

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3() },
          uSunColor: { value: new THREE.Color() },
          uMoonDir: { value: new THREE.Vector3() },
          uSun: { value: 1 },
          uMoon: { value: 0 },
        },
      }),
    [],
  )

  const starGeo = useMemo(() => {
    const rnd = mulberry32(99)
    const pos: number[] = []
    for (let i = 0; i < 1800; i++) {
      const u = rnd() * 2 - 1
      const a = rnd() * Math.PI * 2
      const r = Math.sqrt(1 - u * u)
      pos.push(r * Math.cos(a) * 900, Math.abs(u) * 900, r * Math.sin(a) * 900)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    return g
  }, [])

  useEffect(() => {
    const fog = new THREE.FogExp2('#bfdff5', 0.002)
    scene.fog = fog
    return () => {
      scene.fog = null
    }
  }, [scene])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const st = useStore.getState()
    env.elapsed += dt
    if (st.timeRunning) env.time = (env.time + (dt * 24) / st.daySeconds) % 24

    // --- weather ---------------------------------------------------------
    if (st.autoWeather) {
      auto.current.t -= dt
      if (auto.current.t <= 0) {
        auto.current.t = 30 + Math.random() * 25
        // sunny is the most likely, the rest share what is left
        const r = Math.random()
        const next: Weather = r < 0.34 ? 'sunny' : WEATHERS[1 + Math.floor(Math.random() * 5)]
        st.set({ weather: next === st.weather ? 'sunny' : next })
      }
    }
    const target = TARGETS[st.weather]
    const k = damp(0.55, dt)
    env.overcast += (target.overcast - env.overcast) * k
    env.clouds += (target.clouds - env.clouds) * k
    env.rain += (target.rain - env.rain) * k
    env.snow += (target.snow - env.snow) * k
    env.fog += (target.fog - env.fog) * k
    env.storm += (target.storm - env.storm) * k
    env.snowCover = clamp(env.snowCover + (env.snow > 0.5 ? dt / 22 : -dt / 16), 0, 1)
    env.wind.set(1.2 + env.storm * 3 + env.rain * 1.2, 0, 0.5 + env.storm * 1.5)

    // lightning
    env.flash *= Math.exp(-dt * 9)
    if (env.storm > 0.6) {
      const L = lightning.current
      L.next -= dt
      if (L.second > 0) {
        L.second -= dt
        if (L.second <= 0) env.flash = 0.8
      }
      if (L.next <= 0) {
        env.flash = 1
        L.second = 0.12 + Math.random() * 0.1
        L.next = 3 + Math.random() * 7
      }
    }

    // --- sun & moon ------------------------------------------------------
    const a = ((env.time - 6) / 12) * Math.PI
    env.sunDir.set(Math.cos(a), Math.sin(a), 0.5).normalize()
    env.moonDir.set(-Math.cos(a), -Math.sin(a), 0.42).normalize()
    const sy = env.sunDir.y
    env.day = smoothstep(-0.14, 0.3, sy)
    env.night = 1 - smoothstep(-0.22, 0.05, sy)
    env.golden = Math.exp(-((sy / 0.24) ** 2))
    env.lamps = clamp(1 - smoothstep(-0.02, 0.16, sy) + 0.55 * env.storm + 0.4 * env.fog * env.day, 0, 1)

    // --- sky colours -----------------------------------------------------
    const oc = env.overcast
    const grayScale = 0.08 + 0.92 * env.day
    env.skyTop.copy(NIGHT_TOP).lerp(DAY_TOP, env.day).lerp(DUSK_TOP, env.golden * 0.55)
    env.skyHorizon.copy(NIGHT_HOR).lerp(DAY_HOR, env.day).lerp(DUSK_HOR, env.golden * 0.78)
    env.skyTop.lerp(tmp.copy(GRAY_TOP).multiplyScalar(grayScale), oc * 0.92)
    env.skyHorizon.lerp(tmp.copy(GRAY_HOR).multiplyScalar(grayScale), oc * 0.9)
    const dim = 1 - 0.4 * env.storm
    env.skyTop.multiplyScalar(dim).addScalar(env.flash * 0.5)
    env.skyHorizon.multiplyScalar(dim).addScalar(env.flash * 0.5)

    const u = skyMat.uniforms
    u.uTop.value.copy(env.skyTop)
    u.uHorizon.value.copy(env.skyHorizon)
    u.uSunDir.value.copy(env.sunDir)
    u.uMoonDir.value.copy(env.moonDir)
    tmp.copy(SUN_LOW).lerp(SUN_HIGH, smoothstep(0.02, 0.45, sy))
    u.uSunColor.value.copy(tmp)
    u.uSun.value = (1 - oc * 0.95) * smoothstep(-0.12, 0.0, sy)
    u.uMoon.value = (1 - oc * 0.9) * env.night

    dome.current.position.copy(camera.position)
    stars.current.position.copy(camera.position)
    stars.current.rotation.y = env.time * 0.05
    ;(stars.current.material as THREE.PointsMaterial).opacity = env.night * (1 - oc) * 0.9

    const fog = scene.fog as THREE.FogExp2
    fog.color.copy(env.skyHorizon)
    fog.density = 0.0015 + 0.0016 * env.rain + 0.011 * env.fog + 0.0016 * env.snow + 0.0006 * oc

    // --- lights ----------------------------------------------------------
    const L = sun.current
    const useSun = sy > -0.13
    if (useSun) {
      // keep the light just above the horizon so sunset rakes across the scene instead of lighting from below
      _dir.copy(env.sunDir)
      _dir.y = Math.max(_dir.y, 0.09)
      _dir.normalize()
      L.color.copy(tmp)
      L.intensity = 3.3 * smoothstep(-0.13, 0.1, sy) * (1 - 0.82 * oc)
    } else {
      _dir.copy(env.moonDir)
      L.color.copy(MOON)
      L.intensity = 0.9 * smoothstep(0.1, 0.3, env.moonDir.y) * (1 - 0.7 * oc)
    }
    const dir = _dir
    L.position.copy(env.focus).addScaledVector(dir, 300)
    L.target.position.copy(env.focus)
    L.target.updateMatrixWorld()
    const cam = L.shadow.camera
    const R = env.focusRadius
    if (Math.abs(cam.right - R) > 2) {
      cam.left = -R
      cam.right = R
      cam.top = R
      cam.bottom = -R
      cam.updateProjectionMatrix()
    }

    hemi.current.color.copy(tmp.copy(env.skyHorizon).lerp(env.skyTop, 0.45))
    // moonless or overcast nights still get a cool ambient floor so shapes stay readable
    hemi.current.color.lerp(tmp.set('#5c74b8'), env.night * 0.65)
    hemi.current.groundColor.copy(tmp2.set('#5d6b4a')).multiplyScalar(0.25 + 0.75 * env.day)
    hemi.current.intensity = 0.4 + 0.5 * env.day + 0.3 * env.golden + 0.3 * env.night + oc * 0.2 * env.day + env.flash * 3
    // the HDRI supplies reflections and some fill by day; at night only a glint remains
    scene.environmentIntensity = 0.05 + env.day * (0.55 - 0.2 * oc) + env.golden * 0.15

    // --- lamp materials --------------------------------------------------
    const lamps = env.lamps
    matGlow.emissiveIntensity = lamps * 1.5
    matBuilding.emissiveIntensity = lamps * 1.25
    matLamp.emissiveIntensity = lamps * 3.2
    matHeadlight.emissiveIntensity = 0.15 + lamps * 4
    matTail.emissiveIntensity = 0.2 + lamps * 2
    matPool.opacity = lamps * 0.55
  }, -3)

  return (
    <>
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.35}
        shadow-radius={2.5}
        shadow-camera-near={20}
        shadow-camera-far={700}
      />
      <hemisphereLight ref={hemi} />
      <mesh ref={dome} material={skyMat} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[1200, 32, 16]} />
      </mesh>
      <points ref={stars} geometry={starGeo} frustumCulled={false} renderOrder={-9}>
        <pointsMaterial color="#ffffff" size={1.7} sizeAttenuation={false} transparent opacity={0} depthWrite={false} fog={false} />
      </points>
      <Clouds />
    </>
  )
}

const CLOUD_COUNT = 34
function Clouds() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const { geo, items } = useMemo(() => {
    const rnd = mulberry32(21)
    const b = new Batch()
    b.ball(1, 0, 0, 0, '#fff', [1.5, 0.75, 1.1])
    b.ball(0.8, 1.3, -0.1, 0.3, '#fff', [1.2, 0.8, 1])
    b.ball(0.7, -1.3, -0.15, -0.2, '#fff', [1.3, 0.7, 1])
    b.ball(0.6, 0.3, 0.45, -0.3, '#fff', [1.2, 0.9, 1])
    b.ball(0.55, -0.5, 0.1, 0.6, '#fff', [1.2, 0.7, 1])
    const items = Array.from({ length: CLOUD_COUNT }, (_, i) => ({
      x: (rnd() - 0.5) * 760,
      z: (rnd() - 0.5) * 760,
      y: 62 + rnd() * 34,
      s: 9 + rnd() * 13,
      speed: 0.6 + rnd() * 0.8,
      rot: rnd() * Math.PI,
      // clouds with a low threshold are there even on sunny days
      threshold: i / CLOUD_COUNT,
      scale: 0,
    }))
    return { geo: b.build(), items }
  }, [])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, fog: false }), [])
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const m = ref.current
    mat.color.set('#ffffff').lerp(tmp.set('#77818c'), env.overcast * 0.85).multiplyScalar(1 - 0.35 * env.storm)
    mat.emissive.copy(env.skyHorizon).multiplyScalar(0.3 + env.flash)
    for (let i = 0; i < items.length; i++) {
      const c = items[i]
      c.x += env.wind.x * c.speed * dt * 1.6
      c.z += env.wind.z * c.speed * dt * 1.6
      if (c.x > 380) c.x -= 760
      if (c.z > 380) c.z -= 760
      const want = env.clouds * 1.05 > c.threshold ? 1 : 0
      c.scale += (want - c.scale) * damp(0.5, dt)
      const edge = 1 - smoothstep(300, 380, Math.max(Math.abs(c.x), Math.abs(c.z)))
      dummy.position.set(c.x, c.y, c.z)
      dummy.rotation.set(0, c.rot, 0)
      dummy.scale.setScalar(Math.max(0.0001, c.s * c.scale * edge * (1 + env.overcast * 0.5)))
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })

  return <instancedMesh ref={ref} args={[geo, mat, CLOUD_COUNT]} castShadow frustumCulled={false} />
}
