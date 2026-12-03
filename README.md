# Little Railway — Maple Junction

A train diorama built with Vite, React, three.js and React Three Fiber. The camera rides
with No. 7, a steam engine that loops around an island: out of Maple Junction station,
through the city, over two level crossings, through two mountain tunnels and across a
truss bridge.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open the address Vite prints (http://localhost:5173 by default).
`npm run build` makes a production build in `dist/`, `npm run preview` serves it.

## The train

The train is the one thing in the scene still modelled in code, so that its parts can work:

- spoked driving wheels with coupling rods, connecting rods, crossheads and piston rods that move with the wheels
- exhaust that beats four times per wheel turn, drain-cock steam when pulling away, steam from the whistle and safety valves
- glowing cinders from the chimney when the engine works hard (best after dark), and sparks off the driving wheels when it brakes for the station
- a headlamp with a visible beam (automatic at dusk and in tunnels, or always on), buffer lamps, firebox glow, lit coach windows and lanterns at night
- coach doors that slide open on the platform side during the station stop
- a whistle that sounds by itself before tunnels and level crossings and on departure
- a driver in the cab, and the traveller in the open car at the back
- optional sound: exhaust, rail joints, whistle, crossing bells and rain, all synthesised in the browser (no audio files)

The dashboard (top right) shows speed, what the train is doing, the next landmark and a
strip map of the line.

## Controls

Drag to look around the train, scroll to zoom. Every riding view keeps its place relative to
the engine as the line curves; trees that would block the view sink out of the way.

| Key | Camera | View |
| --- | --- | --- |
| 1 | Follow | behind and above the train |
| 2 | Side | tracking shot alongside |
| 3 | Front | ahead of the engine, looking back at it |
| 4 | Wheels | close on the driving wheels and rods |
| 5 | Above | straight down |
| 6 | Trackside | a tripod beside the line; the train runs past, then it moves on |
| 7 | Driver | leaning out of the cab |
| 8 | Traveller | follows the main character |
| 9 | Tour | cycles through the views |
| 0 | Free | orbit and pan anywhere |

Other keys: **Space** whistle · **Up / Down** regulator (speed) · **L** headlamp · **M** sound.

The panel at the bottom also sets time of day, weather, focus blur and detail level. If the
frame rate sags the scene lowers its own resolution, then its effects.

URL parameters set the starting state, for example `/?time=21&weather=rain&cam=wheels`:

- `time` — hour of day, 0 to 24
- `weather` — `sunny`, `cloudy`, `rain`, `storm`, `snow` or `fog`
- `cam` — `follow`, `side`, `front`, `wheels`, `aerial`, `trackside`, `cab`, `hero`, `tour` or `orbit`
- `q=low` or `q=high` — fix the detail level (and turn off the automatic adjustment)
- `blur=0` — no focus blur

## What else is in the scene

- **Station**: platform with canopy, clock tower (the hands show scene time), plaza, fountain and kiosk.
- **City**: office blocks, shops and houses whose rooms light up at night, street lamps, a park, a farm, a campsite with a lit fire and a windmill.
- **Traffic**: cars, vans, a fire engine and friends on two road loops; barriers close when the train approaches.
- **People**: walkers, people waiting on the platform, strollers by the pond. Umbrellas come out in the rain.
- **Main character**: the traveller with the yellow marker waits on the platform, boards the open car, rides a lap, gets off and strolls round the plaza before the next train.
- **Geography**: mountains, two tunnels, a lake with a river to the sea, a pond, forests that sway in the wind.
- **Animals**: deer, foxes, dogs and a cat; cows and sheep on the farm; ducks on the pond; flocks of birds.
- **Boats**: sailboats and a ferry on the lake, a rowboat with an angler, ships out at sea.
- **Time of day**: a full day lasts five minutes by default; sun, moon, stars, sky colour and lamps follow it.
- **Weather**: sunny, cloudy, rain, storm (with lightning), snow (it settles) and fog. "Auto" changes it every so often.

## Libraries

| Library | Used for |
| --- | --- |
| `three`, `@react-three/fiber` | rendering |
| `@react-three/drei` | orbit controls, HDRI environment, frame-rate monitor |
| `@react-three/postprocessing`, `postprocessing` | ambient occlusion (N8AO), depth of field focused on the train, bloom, vignette, filmic tone mapping, SMAA |
| `three.quarks` | particle effects: chimney cinders, brake sparks, the campfire's flames and smoke |
| `three-custom-shader-material` | wind sway and view-clearing on trees, lit rooms in building windows |
| `@pmndrs/assets` | the HDRI the paint, brass and glass reflect |
| `zustand` | the settings the control panel changes |

## Models and credits

All third-party art is CC0 (public domain); credit is not required but gladly given.

- **Kenney** (https://kenney.nl) — City Kit (Commercial), Car Kit, Nature Kit, Mini Characters: buildings, vehicles, trees, plants, rocks, props and people.
- **Quaternius** (https://quaternius.com) — animated deer, stag, fox, dog and cat.
- The model files in `public/models` (67 GLBs, 3.6 MB) are the meshopt-compressed copies from the npm package `@netforge/asset-library-files`; the CC0 text is in `public/models/CC0-1.0.txt`.
- **Poly Haven** (https://polyhaven.com) — the HDRI, via `@pmndrs/assets`.

Still built in code: the train (see above), station, track, bridge, tunnels, terrain and water,
the barn, silo, windmill and jetty, street furniture, boats, and the cows, sheep, ducks and birds.

## How it is put together

- `src/world/layout.ts` — the map: terrain heights, track path, tunnels, bridge, streets, station.
- `src/world/assets.ts` — loads the GLB kits and turns them into instanced, re-lit meshes or animated rigs.
- `src/world/builders.ts` — the `Batch` helper that merges many coloured shapes into one draw call, and the remaining code-built models.
- `src/world/env.ts` — per-frame shared state (time, weather, train and traveller), kept outside React so nothing re-renders each frame.
- `src/store.ts` — the settings the control panel changes.
- `src/audio.ts` — the synthesised sound.
- `src/components/` — one file per part of the scene (Atmosphere, Terrain, Track, Train, Station, City, Traffic, People, Animals, Ships, Trees, Weather, CameraRig, Hud).
- `scripts/check-layout.ts` — prints a text map of the layout: `npx tsx scripts/check-layout.ts`.
