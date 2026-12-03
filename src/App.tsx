import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, PerformanceMonitor } from '@react-three/drei'
import { Bloom, DepthOfField, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { Atmosphere } from './components/Atmosphere'
import { Terrain } from './components/Terrain'
import { Water } from './components/Water'
import { Track } from './components/Track'
import { Train } from './components/Train'
import { Puffs } from './components/Puffs'
import { Sparks } from './components/Sparks'
import { Station } from './components/Station'
import { CAMP, City } from './components/City'
import { Trees } from './components/Trees'
import { Traffic } from './components/Traffic'
import { People } from './components/People'
import { Animals } from './components/Animals'
import { Ships } from './components/Ships'
import { Weather } from './components/Weather'
import { CameraRig } from './components/CameraRig'
import { Hud } from './components/Hud'
import { useStore } from './store'
import { env, hero, train } from './world/env'
import { loadAssets } from './world/assets'
import { tunnels } from './world/layout'
import { audioFrame } from './audio'

// handy for poking at the scene from the browser console
Object.assign(window, { scene: { env, train, hero, tunnels, CAMP, store: useStore } })

/** Keeps the lens focused on whatever the camera is following; the scenery beyond softens a little. */
function Focus() {
  const ref = useRef<DepthOfFieldEffect>(null)
  useFrame(({ camera }) => {
    const fx = ref.current
    if (!fx) return
    const d = camera.position.distanceTo(env.focus)
    fx.target = env.focus
    // the whole train stays sharp: the in-focus band grows with distance
    fx.cocMaterial.worldFocusRange = 22 + d * 1.6
    fx.bokehScale = env.blur * 2.6
  })
  return <DepthOfField ref={ref} bokehScale={0} resolutionScale={0.5} />
}

function Effects() {
  const quality = useStore((s) => s.quality)
  const blur = useStore((s) => s.focusBlur)
  if (quality === 'low') {
    return (
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1.15} luminanceSmoothing={0.2} intensity={0.5} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    )
  }
  return (
    <EffectComposer multisampling={0}>
      <N8AO halfRes aoRadius={2.4} intensity={2.4} distanceFalloff={1} quality="medium" />
      {blur ? <Focus /> : <></>}
      <Bloom mipmapBlur luminanceThreshold={1.1} luminanceSmoothing={0.25} intensity={0.6} />
      <Vignette offset={0.22} darkness={0.5} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
    </EffectComposer>
  )
}

/** Image-based light from a CC0 HDRI: gives the paint, brass and glass something to reflect. */
function Reflections() {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    import('@pmndrs/assets/hdri/city.exr').then((m) => live && setUrl(m.default))
    return () => {
      live = false
    }
  }, [])
  if (!url) return null
  return (
    <Suspense fallback={null}>
      <Environment files={url} />
    </Suspense>
  )
}

function Sound() {
  useFrame(({ camera }, dt) => audioFrame(Math.min(dt, 0.1), camera.position.x, camera.position.y, camera.position.z))
  return null
}

export default function App() {
  const quality = useStore((s) => s.quality)
  const auto = useStore((s) => s.autoQuality)
  // sharp on capable screens; the monitor below backs this off first, then the effects
  const [sharp, setSharp] = useState(true)
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    loadAssets((done, total) => live && setProgress(done / total))
      .then(() => live && setReady(true))
      .catch((e) => console.error('Could not load the models', e))
    return () => {
      live = false
    }
  }, [])
  if (!ready) {
    return (
      <div className="loading">
        <div className="loading-title">Maple Junction</div>
        <div className="loading-bar">
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <div className="loading-note">Laying track…</div>
      </div>
    )
  }
  return (
    <>
      <Canvas
        shadows="percentage"
        dpr={quality === 'high' && sharp ? [1, 2] : 1}
        camera={{ fov: 42, near: 0.5, far: 4500, position: [-4, 40, 124] }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        onCreated={(state) => Object.assign((window as any).scene, { three: state })}
      >
        {auto && (
          <PerformanceMonitor
            bounds={() => [30, 200]}
            flipflops={0}
            onDecline={() => (sharp ? setSharp(false) : useStore.getState().set({ quality: 'low', autoQuality: false }))}
          />
        )}
        <Atmosphere />
        <Reflections />
        <Terrain />
        <Water />
        <Track />
        <Train />
        <Puffs />
        <Sparks />
        <Station />
        <City />
        <Trees />
        <Traffic />
        <People />
        <Animals />
        <Ships />
        <Weather />
        <CameraRig />
        <Sound />
        <Effects />
      </Canvas>
      <Hud />
    </>
  )
}
