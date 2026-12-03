import { useEffect, useState } from 'react'
import { env, train } from '../world/env'
import { CROSS_TRACK_S, STOP_S, TRACK_LEN, bridges, tunnels } from '../world/layout'
import { mod } from '../world/noise'
import { setSound } from '../audio'
import { useStore, WEATHERS, type CameraMode, type Weather } from '../store'

const WEATHER_LABEL: Record<Weather, string> = {
  sunny: 'Sunny',
  cloudy: 'Cloudy',
  rain: 'Rain',
  storm: 'Storm',
  snow: 'Snow',
  fog: 'Fog',
}
/** In keyboard order: keys 1–9 and 0 pick these. */
const CAMERAS: [CameraMode, string][] = [
  ['follow', 'Follow'],
  ['side', 'Side'],
  ['front', 'Front'],
  ['wheels', 'Wheels'],
  ['aerial', 'Above'],
  ['trackside', 'Trackside'],
  ['cab', 'Driver'],
  ['hero', 'Traveller'],
  ['tour', 'Tour'],
  ['orbit', 'Free'],
]

function clock(t: number) {
  const h = Math.floor(t)
  const m = Math.floor((t - h) * 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
function phase(t: number) {
  if (t < 5) return 'Night'
  if (t < 7.5) return 'Dawn'
  if (t < 11) return 'Morning'
  if (t < 15) return 'Midday'
  if (t < 17.5) return 'Afternoon'
  if (t < 19.5) return 'Dusk'
  return 'Night'
}

/** Position along the line as a fraction of a lap, starting from the station. */
const lap = (s: number) => mod(s - STOP_S, TRACK_LEN) / TRACK_LEN
const span = (s0: number, s1: number) => ({ left: `${lap(s0) * 100}%`, width: `${(mod(s1 - s0, TRACK_LEN) / TRACK_LEN) * 100}%` })

function nextLandmark() {
  const ahead = (s: number) => mod(s - train.s, TRACK_LEN)
  let best = { d: train.toStop, name: 'Maple Junction' }
  for (const t of tunnels) if (ahead(t.s0) < best.d) best = { d: ahead(t.s0), name: 'tunnel' }
  for (const b of bridges) if (ahead(b.s0) < best.d) best = { d: ahead(b.s0), name: 'river bridge' }
  for (const s of CROSS_TRACK_S) if (ahead(s) < best.d) best = { d: ahead(s), name: 'level crossing' }
  return best
}

export function Hud() {
  const s = useStore()
  const [, tick] = useState(0)
  const [open, setOpen] = useState(() => window.innerWidth > 760)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 150)
    return () => clearInterval(id)
  }, [])

  const whistle = () => {
    train.whistle = Math.max(train.whistle, 1.2)
  }
  const toggleSound = () => {
    const on = !useStore.getState().sound
    setSound(on)
    s.set({ sound: on })
  }

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return
      const st = useStore.getState()
      if (e.code === 'Space') {
        e.preventDefault()
        train.whistle = Math.max(train.whistle, 0.25)
      } else if (e.key >= '0' && e.key <= '9') st.set({ camera: CAMERAS[(Number(e.key) + 9) % 10][0] })
      else if (e.key === 'ArrowUp') st.set({ trainSpeed: Math.min(2, Math.round((st.trainSpeed + 0.1) * 10) / 10) })
      else if (e.key === 'ArrowDown') st.set({ trainSpeed: Math.max(0, Math.round((st.trainSpeed - 0.1) * 10) / 10) })
      else if (e.key === 'l' || e.key === 'L') st.set({ lights: st.lights === 'on' ? 'auto' : 'on' })
      else if (e.key === 'm' || e.key === 'M') {
        setSound(!st.sound)
        st.set({ sound: !st.sound })
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const time = env.time
  const kmh = Math.round(train.v * 3.6)
  const next = nextLandmark()

  return (
    <div className="hud">
      <div className="top">
        <header className="title">
          <h1>Maple Junction</h1>
          <p>Drag to look around the train · scroll to zoom · Space sounds the whistle</p>
        </header>

        <section className="dash" aria-label="Train">
          <div className="dash-main">
            <div className="speed">
              <b>{kmh}</b>
              <span>km/h</span>
            </div>
            <div className="dash-text">
              <div className="dash-name">No. 7 · Lakeside Limited</div>
              <div className="dash-status">{train.status}</div>
              <div className="dash-next">
                Next: {next.name} in {Math.round(next.d)} m · lap {train.laps + 1}
              </div>
            </div>
          </div>
          <div className="route" role="img" aria-label="Position of the train around the line">
            {tunnels.map((t, i) => (
              <i key={`t${i}`} className="seg tunnel" style={span(t.s0, t.s1)} title="Tunnel" />
            ))}
            {bridges.map((b, i) => (
              <i key={`b${i}`} className="seg bridge" style={span(b.s0, b.s1)} title="River bridge" />
            ))}
            {CROSS_TRACK_S.map((x, i) => (
              <i key={`x${i}`} className="mark" style={{ left: `${lap(x) * 100}%` }} title="Level crossing" />
            ))}
            <i className="stop" title="Maple Junction" />
            <i className="loco" style={{ left: `${lap(train.s) * 100}%` }} />
          </div>
          <div className="dash-buttons">
            <button className="chip" onPointerDown={whistle} onKeyDown={(e) => e.key === 'Enter' && whistle()}>
              Whistle
            </button>
            <button className={`chip ${s.lights === 'on' ? 'on' : ''}`} onClick={() => s.set({ lights: s.lights === 'on' ? 'auto' : 'on' })} title="Headlamp: automatic at dusk and in tunnels, or always on">
              Lamp {s.lights === 'on' ? 'on' : 'auto'}
            </button>
            <button className={`chip ${s.stops ? 'on' : ''}`} onClick={() => s.set({ stops: !s.stops })} title="Call at Maple Junction each lap, or run through">
              {s.stops ? 'Stops at station' : 'Runs through'}
            </button>
            <button className={`chip ${s.sound ? 'on' : ''}`} onClick={toggleSound}>
              Sound {s.sound ? 'on' : 'off'}
            </button>
          </div>
        </section>
      </div>

      <section className={`panel ${open ? '' : 'collapsed'}`}>
        <button className="toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Toggle controls">
          {open ? 'Hide controls' : 'Controls'}
        </button>
        {open && (
          <>
            <div className="row">
              <span className="label">Camera</span>
              {CAMERAS.map(([m, label], i) => (
                <button key={m} className={`chip ${s.camera === m ? 'on' : ''}`} onClick={() => s.set({ camera: m })} title={`Key ${(i + 1) % 10}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="row">
              <span className="label">Regulator</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={s.trainSpeed}
                aria-label="Train speed"
                onChange={(e) => s.set({ trainSpeed: Number(e.target.value) })}
              />
              <span className="value">{s.trainSpeed === 0 ? 'stopped' : `${Math.round(s.trainSpeed * 54)} km/h`}</span>
            </div>
            <div className="row">
              <span className="label">Time</span>
              <button className="chip clock" onClick={() => s.set({ timeRunning: !s.timeRunning })} title="Pause or resume the day">
                <b>{clock(time)}</b> {phase(time)} {s.timeRunning ? '❚❚' : '▶'}
              </button>
              <input
                className="time"
                type="range"
                min={0}
                max={24}
                step={0.05}
                value={time}
                aria-label="Time of day"
                onChange={(e) => {
                  env.time = Number(e.target.value) % 24
                  tick((n) => n + 1)
                }}
              />
            </div>
            <div className="row">
              <span className="label">Weather</span>
              <button className={`chip ${s.autoWeather ? 'on' : ''}`} onClick={() => s.set({ autoWeather: !s.autoWeather })}>
                Auto
              </button>
              {WEATHERS.map((w) => (
                <button key={w} className={`chip ${s.weather === w ? 'on' : ''}`} onClick={() => s.set({ weather: w, autoWeather: false })}>
                  {WEATHER_LABEL[w]}
                </button>
              ))}
            </div>
            <div className="row">
              <span className="label">Picture</span>
              <button className={`chip ${s.focusBlur ? 'on' : ''}`} onClick={() => s.set({ focusBlur: !s.focusBlur })} title="Soften the scenery in front of and behind the train">
                Focus on train
              </button>
              <button className={`chip ${s.quality === 'high' ? 'on' : ''}`} onClick={() => s.set({ quality: s.quality === 'high' ? 'low' : 'high', autoQuality: false })} title="Turn off for slower computers">
                High detail
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
