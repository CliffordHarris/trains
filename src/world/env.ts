// Shared, mutable per-frame state (kept out of React so nothing re-renders at 60fps).
import * as THREE from 'three'
import { startTime } from '../store'

export const env = {
  /** Hours, 0..24 */
  time: startTime,
  elapsed: 0,
  sunDir: new THREE.Vector3(0, 1, 0),
  moonDir: new THREE.Vector3(0, -1, 0),
  day: 1,
  night: 0,
  golden: 0,
  /** 0..1 – street lamps, windows and headlights */
  lamps: 0,
  // Smoothed weather amounts, all 0..1
  overcast: 0,
  clouds: 0.2,
  rain: 0,
  snow: 0,
  fog: 0,
  storm: 0,
  /** Lightning flash, decays quickly */
  flash: 0,
  /** Snow lying on the ground */
  snowCover: 0,
  wind: new THREE.Vector3(1.2, 0, 0.5),
  skyTop: new THREE.Color(),
  skyHorizon: new THREE.Color(),
  /** Point the shadow map and rain volume are centred on */
  focus: new THREE.Vector3(50, 0, 40),
  focusRadius: 110,
  /** 0..1 – how strongly to blur what is nearer or further than the focus point */
  blur: 0,
}

export const train = {
  /** Distance of the loco centre along the track */
  s: 0,
  v: 0,
  phase: 'run' as 'run' | 'dwell',
  dwell: 0,
  /** Seat on the open car where the main character rides */
  seat: new THREE.Vector3(),
  seatHeading: 0,
  seatS: 0,
  chimney: new THREE.Vector3(),
  pos: new THREE.Vector3(),
  heading: 0,
  /** Seconds of whistle still to blow; set it to sound the whistle */
  whistle: 0,
  /** Counts exhaust beats, four per turn of the driving wheels */
  chuffs: 0,
  /** How hard the engine is working, 0..1 (drives smoke and sound) */
  effort: 0,
  /** Coach doors, 0 = shut .. 1 = open */
  doors: 0,
  /** Distance to the platform stop, metres along the line */
  toStop: 0,
  laps: 0,
  /** total distance run */
  odo: 0,
  /** 0..1 – inside a tunnel */
  tunnel: 0,
  status: 'Running',
}

export const hero = {
  pos: new THREE.Vector3(41, 0.95, 44),
  heading: 0,
  riding: false,
}

/** Rotation about Y that points a +X-forward model along (dx, dz). */
export const headingOf = (dx: number, dz: number) => Math.atan2(-dz, dx)
