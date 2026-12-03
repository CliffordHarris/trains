import { create } from 'zustand'

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog'
export type CameraMode = 'follow' | 'side' | 'front' | 'wheels' | 'aerial' | 'trackside' | 'cab' | 'hero' | 'orbit' | 'tour'
export const WEATHERS: Weather[] = ['sunny', 'cloudy', 'rain', 'storm', 'snow', 'fog']

interface Settings {
  weather: Weather
  autoWeather: boolean
  timeRunning: boolean
  /** Real seconds for one full day. */
  daySeconds: number
  camera: CameraMode
  trainSpeed: number
  /** call at Maple Junction each lap */
  stops: boolean
  /** headlight: follow the daylight, or always on */
  lights: 'auto' | 'on'
  sound: boolean
  /** soften everything away from the train (depth of field) */
  focusBlur: boolean
  quality: 'high' | 'low'
  /** step the detail down by itself if the frame rate sags (off once you choose, or with ?q=) */
  autoQuality: boolean
  set: (p: Partial<Omit<Settings, 'set'>>) => void
}

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')

export const useStore = create<Settings>((set) => ({
  weather: (params.get('weather') as Weather) || 'sunny',
  autoWeather: !params.has('weather'),
  timeRunning: !params.has('time'),
  daySeconds: 300,
  camera: (params.get('cam') as CameraMode) || 'follow',
  trainSpeed: 1,
  stops: true,
  lights: 'auto',
  sound: false,
  focusBlur: params.get('blur') !== '0',
  quality: params.get('q') === 'low' ? 'low' : 'high',
  autoQuality: !params.has('q'),
  set: (p) => set(p),
}))

export const startTime = params.has('time') ? Number(params.get('time')) : 8.5
