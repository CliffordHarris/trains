// Cameras. Nearly all of them ride with the train: you can still drag and zoom, and the view
// keeps its place relative to the engine as it winds round the line.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { RAIL_Y, groundHeight, track, tunnelFactor } from '../world/layout'
import { env, hero, train } from '../world/env'
import { clamp, damp, mix, smoothstep } from '../world/noise'
import { useStore, type CameraMode } from '../store'

type Shot = Exclude<CameraMode, 'orbit' | 'tour'>
const TOUR: Shot[] = ['follow', 'wheels', 'trackside', 'front', 'aerial', 'side', 'cab', 'hero']

/** Views that orbit a point on the train. Offsets are in the train's frame: forward, up, right. */
interface Preset {
  /** focus point: metres behind the middle of the locomotive, and its height */
  back: number
  y: number
  offset: [number, number, number]
  /** in a tunnel, watch from ahead of the engine instead of from behind the train */
  ahead?: boolean
  blur: number
}
const PRESETS: Partial<Record<Shot, Preset>> = {
  follow: { back: 8, y: 2.2, offset: [-23, 8.5, -15], blur: 0.75 },
  side: { back: 13, y: 2.2, offset: [3, 3.6, -28], blur: 0.8 },
  front: { back: -1, y: 2.4, offset: [19, 4.4, -8.5], ahead: true, blur: 0.9 },
  wheels: { back: -0.6, y: 1.15, offset: [3.6, 0.5, -6.2], ahead: true, blur: 1 },
  aerial: { back: 14, y: 0.5, offset: [-10, 64, -6], blur: 0 },
}

const _pos = new THREE.Vector3()
const _look = new THREE.Vector3()
const _a = new THREE.Vector3()
const _t = new THREE.Vector3()

/** Heading (about Y) of the line at s, as a unit forward vector in _t. */
function forwardAt(s: number) {
  track.tan(s, _t)
  return _t
}

export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera } = useThree()
  const mode = useStore((s) => s.camera)
  const state = useMemo(
    () => ({
      look: new THREE.Vector3(48, 2, 40),
      tour: 0,
      tourT: 0,
      last: null as Shot | null,
      /** camera offset in the train frame (forward, up, right) */
      local: new THREE.Vector3(-23, 8.5, -15),
      goal: new THREE.Vector3(),
      blend: 0,
      fwd: new THREE.Vector3(1, 0, 0),
      target: new THREE.Vector3(),
      inTunnel: false,
      // trackside tripod
      spot: new THREE.Vector3(),
      spotS: -1,
      spotFor: 0,
    }),
    [],
  )

  useEffect(() => {
    camera.position.set(-4, 40, 124)
    camera.lookAt(state.look)
  }, [camera, state])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const c = controls.current
    if (mode === 'tour') {
      state.tourT += dt
      if (state.tourT > 12) {
        state.tourT = 0
        state.tour++
      }
    } else state.tourT = 0
    const shot: Shot | null = mode === 'orbit' ? null : mode === 'tour' ? TOUR[state.tour % TOUR.length] : mode
    const cut = state.last !== shot
    const preset = shot ? PRESETS[shot] : undefined
    if (c) c.enabled = shot === null || (!!preset && !state.inTunnel)

    // ---- free camera -----------------------------------------------------
    if (shot === null) {
      state.last = null
      if (c) {
        env.focus.copy(c.target)
        env.focusRadius = clamp(camera.position.distanceTo(c.target) * 0.95, 70, 230)
      }
      env.blur += (0 - env.blur) * damp(4, dt)
      return
    }

    // ---- views that ride with the train -----------------------------------
    if (preset) {
      const sF = train.s - preset.back
      const k = tunnelFactor(sF)
      const tunnelNow = k > 0.5
      if (cut) {
        state.goal.set(...preset.offset)
        // arriving from a fixed camera: start at the preset; between riding views: glide
        if (state.last && PRESETS[state.last]) state.blend = 1.4
        else state.local.copy(state.goal)
      } else if (!state.inTunnel && !tunnelNow && state.blend <= 0 && c) {
        // pick up whatever the user did with the mouse since the last frame
        _a.subVectors(camera.position, state.target)
        const f = state.fwd
        state.local.set(_a.x * f.x + _a.z * f.z, _a.y, -_a.x * f.z + _a.z * f.x)
      }
      if (state.blend > 0) {
        state.blend -= dt
        state.local.lerp(state.goal, damp(4.5, dt))
      }
      // the frame the offset is expressed in turns smoothly with the line
      const f = forwardAt(sF - 6)
      if (cut) state.fwd.copy(f)
      else state.fwd.lerp(f, damp(2.2, dt)).setY(0).normalize()
      track.at(sF, state.target)
      state.target.y = preset.y

      if (tunnelNow) {
        // no room to orbit in here: sit on the track ahead of the engine or behind the last car
        const sCam = preset.ahead ? train.s + 17 : train.s - 43
        track.at(sCam, _pos)
        _pos.y = preset.ahead ? 2.1 : 3.3
        track.at(preset.ahead ? train.s + 2 : train.s - 18, _look)
        _look.y = 2.3
        camera.position.copy(_pos)
        state.look.copy(_look)
      } else {
        const l = state.local
        const fw = state.fwd
        _pos.set(state.target.x + fw.x * l.x - fw.z * l.z, state.target.y + l.y, state.target.z + fw.z * l.x + fw.x * l.z)
        // never dip into a hillside
        const floor = groundHeight(_pos.x, _pos.z) + 1.2
        if (_pos.y < floor) _pos.y = floor
        camera.position.copy(_pos)
        state.look.copy(state.target)
      }
      state.inTunnel = tunnelNow
      state.last = shot
      camera.lookAt(state.look)
      if (c) c.target.copy(state.look)
      const d = camera.position.distanceTo(state.look)
      env.focus.copy(state.look)
      env.focusRadius = clamp(d * 1.5, 26, 230)
      env.blur += ((tunnelNow ? 0 : preset.blur) - env.blur) * damp(4, dt)
      return
    }

    // ---- fixed and special views ------------------------------------------
    let blur = 0
    if (shot === 'cab') {
      // leaning out of the cab window, looking along the boiler
      track.at(train.s - 2.4, _pos)
      const f = forwardAt(train.s - 2.4)
      _pos.x += -f.z * 1.62
      _pos.z += f.x * 1.62
      _pos.y = RAIL_Y + 3.05
      track.at(train.s + 30, _look)
      _look.y = 2.6
    } else if (shot === 'trackside') {
      // a tripod beside the line: hold it while the train passes, then set up further on
      const passed = state.spotS >= 0 ? ((train.s - state.spotS + track.len * 1.5) % track.len) - track.len / 2 : 999
      state.spotFor -= dt
      if (cut || passed > 46 || passed < -130 || (state.spotFor <= 0 && train.v < 0.2 && Math.abs(passed) > 30)) {
        for (let ahead = 62; ahead < 260; ahead += 12) {
          const s = train.s + ahead
          if (tunnelFactor(s) > 0 || tunnelFactor(s - 30) > 0.5) continue
          track.at(s, _a)
          const f = forwardAt(s)
          let ok = false
          for (const side of ahead % 24 === 2 ? [-1, 1] : [1, -1]) {
            const x = _a.x - f.z * 11 * side
            const z = _a.z + f.x * 11 * side
            const g = groundHeight(x, z)
            if (g < 0.2 || g > 4.5) continue
            // keep clear of the platform and station building
            if (x > 16 && x < 84 && z > 36 && z < 60) continue
            state.spot.set(x, g + 1.9, z)
            ok = true
            break
          }
          if (!ok) continue
          state.spotS = track.wrap(s)
          state.spotFor = 12
          break
        }
      }
      _pos.copy(state.spot)
      // follow the engine in, then let the train run past
      track.at(train.s - clamp(passed, 0, 22), _look)
      _look.y = 2.2
      // only pull focus once the train is close; until then the whole view stays sharp
      blur = 0.7 * (1 - smoothstep(30, 90, camera.position.distanceTo(_look)))
    } else {
      // the traveller
      if (hero.riding) {
        // alongside the open car, low enough to see under its canopy
        const k = tunnelFactor(train.seatS - 6)
        const sCam = train.seatS - mix(6.5, 10, k)
        track.at(sCam, _pos)
        const f = forwardAt(sCam)
        const side = mix(-5.5, 0, k)
        _pos.x += -f.z * side
        _pos.z += f.x * side
        _pos.y = mix(3.1, 3.3, k)
      } else {
        // on the platform look along it (the station building is right behind); in the plaza stand back to the south
        const k = smoothstep(46.5, 50.5, hero.pos.z)
        _pos.set(hero.pos.x + mix(-7.5, -3, k), hero.pos.y + mix(3.5, 4.6, k), mix(44.9, hero.pos.z + 9, k))
      }
      _look.copy(hero.pos)
      _look.y += 1.3
      blur = 0.6
    }
    state.last = shot
    const fixed = shot === 'trackside' || shot === 'cab'
    camera.position.lerp(_pos, cut || fixed ? 1 : damp(3.5, dt))
    state.look.lerp(_look, cut ? 1 : damp(6, dt))
    camera.lookAt(state.look)
    if (c) c.target.copy(state.look)
    env.focus.copy(state.look)
    env.focusRadius = clamp(camera.position.distanceTo(state.look) * 1.6, 30, 110)
    env.blur += (blur - env.blur) * damp(4, dt)
  })

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={mode === 'orbit'}
      maxPolarAngle={Math.PI / 2 - 0.02}
      minDistance={4}
      maxDistance={430}
      target={[48, 2, 40]}
    />
  )
}
