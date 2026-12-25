# Gullane golf game: architecture and module contracts

Three.js 0.160 (npm `three`), Vite 5, plain ES modules (no TypeScript, no frameworks).
`npm run build` produces ONE self-contained `dist/index.html` (vite-plugin-singlefile). No runtime network requests:
no CDN, no remote fonts, no external images or audio files. Everything is procedural or inline.

Targets: phone (375x667 portrait and 667x375 landscape), tablet (768x1024), desktop. Smooth on an average laptop
and an average phone: keep draw calls low (merge / instance), pixel ratio capped at 2 (1.5 on phones), shadows from one
directional light with a modest shadow map that follows the ball area.

## Coordinates and units
- World units are METRES. `x` = east, `z` = south (so north is -z), `y` = height above sea level.
- Course data uses local `{e, n}` (east, north) metres from origin lat 56.036, lon -2.83. Convert: `x = e, z = -n`.
- Distances shown to the player are YARDS (UK golf convention). 1 yd = 0.9144 m. Wind shown in mph.
- Angles: `yaw` in radians, 0 = facing -z (north), positive = turning towards +x (east), i.e. clockwise seen from above.
  Helper: direction vector = `(sin(yaw), 0, -cos(yaw))`.

## Directory layout and ownership
```
src/courses/            course data (coordinator)  gullane1.js, gullane-height.js, index.js
src/world/              TERRAIN & COURSE agent
src/physics/            BALL PHYSICS agent
src/caddie/             CADDIE & AUDIO agent
src/audio/              CADDIE & AUDIO agent
src/game/, src/ui/, src/main.js, index.html, src/style.css   GAMEPLAY & INTERFACE agent
```
Only edit files in your own area. If you need something from another area, code to the contract below; if you need the
contract changed, write a note at the bottom of this file under "Contract change requests" and explain.

## Surfaces (shared constants) — `src/world/surfaces.js` (terrain agent owns, others import)
```js
export const SURF = { TEE:'tee', FAIRWAY:'fairway', FRINGE:'fringe', GREEN:'green', ROUGH:'rough',
  DEEP_ROUGH:'deep_rough', BUNKER:'bunker', GORSE:'gorse', DUNE:'dune', BEACH:'beach', WATER:'water',
  PATH:'path', OOB:'oob' };
```
`DUNE` = sandy marram-grass dune (playable, like deep rough). `GORSE` = gorse bushes (ball usually unplayable/lost in pro,
heavy penalty to distance in relaxed). `BEACH` and `WATER` (sea) and `OOB` are penalty areas.

## World — `src/world/course-world.js`
```js
// Builds everything visible for a course and returns a query API. May be async (generating textures etc).
export async function buildCourseWorld(courseData, scene, { quality: 'low'|'medium'|'high', onProgress(fraction) })
  -> world
world.heightAt(x, z) -> number                  // ground height in metres, matching the rendered mesh closely (<5 cm on greens)
world.normalAt(x, z, out?: THREE.Vector3) -> THREE.Vector3  // unit normal
world.surfaceAt(x, z) -> SURF.*                  // lie lookup, fast (called every physics step)
world.holes[i] -> {                              // i = 0..17, enriched from course data
  number, name, par, si, yards: {...},
  tees: { championship: THREE.Vector3, white, yellow, red },   // on the ground, at scorecard yardage from the green centre
  teeYaw: number,                                // yaw from tee toward the landing area / green
  green: { center: THREE.Vector3, radius: number },  // approx radius in m (greens are blobs; radius is a guide)
  pin: THREE.Vector3,                            // current hole position (on green surface)
  pathPoints: THREE.Vector3[],                   // centre line tee -> (dogleg) -> green, for flyover camera and caddie
  landingZone: THREE.Vector3 | null,             // ideal drive landing point on par 4/5s
}
world.setActiveHole(i)              // places the flag/pin, may raise detail around that hole
world.pinFlag                       // THREE.Object3D of the flag (so the camera can look at it)
world.update(dt, wind: { dir: radians-yaw the wind blows TOWARD, speed: m/s }, camera)  // animate flag, grass, sea, clouds
world.windExposureAt(x, z) -> 0..1.2               // optional: higher on exposed hill tops, lower in hollows
world.isPenalty(surf) -> boolean
world.dropPointFor(pos, lastPos, hole) -> THREE.Vector3   // where to drop after water/beach/OOB/lost-in-gorse (pro: stroke+distance from lastPos for OOB; lateral drop for sea/beach)
world.miniMap: { drawHole(ctx2d, holeIndex, w, h, { ball, pin, aim, players }) }   // 2D overhead map renderer for the HUD
world.dispose()
```
Also provide `src/world/practice-worlds.js`:
```js
export async function buildRangeWorld(scene, opts) -> world      // driving range with distance boards/flags at 50..250 yds, same API, holes = [one target hole]
export async function buildPuttingGreenWorld(scene, opts) -> world // big undulating practice green with several pins, holes = [3..9 short "holes"]
```

## Physics — `src/physics/`
`clubs.js`:
```js
export const BAG = [ { id:'DR', name:'Driver', short:'Dr', loft: 10.5, carryYds: 230, launchDeg, spinRpm, ... }, ... '3W','5W','4H','5i'..'9i','PW','GW','SW','LW','PT' ];
export function suggestClub({ distanceYds, lie: SURF, elevationDeltaM, windAlongMps /* +tail */, mode }) -> { club, playsLikeYds }
export function playsLike({ distanceYds, elevationDeltaM, windAlongMps, windCrossMps, lie }) -> yards
```
`ball.js` — shots are SIMULATED UP FRONT (deterministic for given inputs) and then played back by the game:
```js
export function simulateShot({
  world, start: THREE.Vector3, yaw, club, // BAG entry
  power,      // 0..1 (1 = full swing, up to 1.05 overswing allowed)
  accuracy,   // -1..1, 0 = pure strike; negative = pulled/hooked left, positive = pushed/sliced right
  lie,        // SURF at start
  wind,       // { dir, speed }
  mode,       // 'relaxed' | 'pro'
  spinControl // optional { back: -1..1, side: -1..1 } pro-mode extra
}) -> {
  frames: [ { t, p: THREE.Vector3 } ],   // sampled every ~1/60 s through flight, bounces, roll until rest
  landing: THREE.Vector3,               // first ground contact
  rest: THREE.Vector3, restSurface: SURF,
  carryYds, totalYds, apexM, flightTime,
  holed: boolean,                       // ball finished in the cup (chip-ins, aces!)
  hitFlagstick?: boolean, events: [ { t, type: 'land'|'bounce'|'splash'|'sand'|'tree'|'holed'|'rest', p } ]
}
export function simulatePutt({ world, start, yaw, power /* 0..1 of the max putt length */, maxPuttM, holePos, mode }) -> same shape as above
export function previewPutt({ world, start, yaw, power, holePos, mode }) -> THREE.Vector3[]  // relaxed-mode putting line preview (path the ball would roll)
export function puttPowerFor({ world, start, holePos }) -> power // power that would roll ~0.4 m past the hole on the straight line (used for relaxed aim guide default)
export function previewShotLanding({ world, start, yaw, club, power, lie, wind, mode }) -> { landing, rest } // aim guide (no accuracy error)
```
Relaxed mode: wind x0.4, lie effects mild, accuracy error halved, greens slope x0.5, a generous cup (1.3x).
Pro mode: full wind, full lie effects (rough: less spin/fliers, bunker: big distance loss unless SW, deep rough/dune: heavy),
side spin from accuracy (draw/fade/hook/slice curve), backspin checks on greens, real green slope, fast links run-out.

## Caddie — `src/caddie/caddie.js`
Plain text lines in a gentle Scots voice (light dialect, readable: "aye", "wee", "bonnie", "dinnae", not impenetrable).
```js
export const CADDIE_NAME = 'Hamish';
export function createCaddie({ rng? }) -> caddie
caddie.holeIntro({ hole, teeSet, wind, weather, playerName, holeYards }) -> { text, mood }
caddie.clubAdvice({ club, distanceYds, playsLikeYds, lie, wind, elevationDeltaM, hazardsAhead? }) -> { text, mood }
caddie.windRead({ wind, relativeAngle /*radians, 0 = straight downwind*/ }) -> { text, mood }
caddie.greenRead({ breakDir: 'left'|'right'|'straight', breakAmount: 0..1, uphill: boolean, distanceM }) -> { text, mood }
caddie.shotReaction({ result /* simulateShot output */, club, lieAfter: SURF, distanceToPinYds, strokeNumber, par }) -> { text, mood }
caddie.holeOutReaction({ strokes, par, playerName }) -> { text, mood }   // birdie, par, bogey... gentle humour, never mean
caddie.roundSummary({ totalStrokes, par, stats }) -> { text, mood }
// mood is one of: 'neutral' | 'happy' | 'delighted' | 'thinking' | 'wince' | 'laughing'
```
`src/caddie/portrait.js`: `export function caddiePortraitSVG(mood) -> string` — stylised SVG face (flat cap, ruddy cheeks,
beard optional) for each mood, used until ChatGPT art is dropped in. Also `export function setPortraitImages(map)` hook so
PNGs placed in `public/art/caddie-<mood>.png` can replace the SVGs later (see READ-ME-FIRST).
`src/caddie/hole-notes.js`: one or two lines of local colour and strategy per hole of Gullane No. 1.

## Audio — `src/audio/audio.js` (procedural WebAudio only, no files)
```js
export const audio = {
  init(),                 // call on first user gesture (iOS needs it)
  setMuted(bool), isMuted(), setVolume(0..1),
  setAmbience({ windSpeed /* m/s */, nearSea: 0..1, weather: 'sunny'|'overcast'|'blustery' }),  // continuous wind, sea, birds (gulls, skylarks)
  play(name, opts?)       // 'swing', 'strike_driver', 'strike_iron', 'strike_wedge', 'strike_putt', 'mishit', 'land_fairway', 'land_green',
                          // 'bunker', 'splash', 'cup', 'flag_hit', 'applause_soft', 'ui_click', 'ui_tick'
};
```

## Game and UI — `src/game/`, `src/ui/`, `src/main.js`
Owns the renderer, scene, cameras, input, state machine, HUD, menus, scorecard, profile, storage, modes, players, weather.
- Menu: course (registry from `src/courses/index.js`), mode (Full 18, Front 9, Back 9, Quick 3 holes, Practice range,
  Putting green), difficulty (Relaxed / Pro), tees, weather (Sunny / Overcast / Blustery), 1–4 players with names.
- Swing: drag-back-and-release (pull down = backswing power, push up = release; sideways deviation on the
  forward stroke = accuracy). Touch and mouse. Optional two-tap meter as an alternative in settings.
- Cameras: behind-the-ball (default), tee flyover at each hole start (skippable), ball-flight follow cam, overhead map.
- Weather: `src/game/weather.js` — sunny (light breeze 2–4 m/s), overcast (4–7), blustery (8–13 gusting). Relaxed mode
  scales wind effect inside physics, not the displayed wind.
- Storage: localStorage key prefix `gullane.` wrapped in try/catch (works without it). Rounds, personal bests, profile,
  handicap estimate (simplified WHS: score differentials = (113/slope)*(adjusted gross - course rating); index = average of best
  8 of last 20, fewer rounds use the WHS small-sample table; 9-hole rounds use half rating). Gullane No.1 ratings: Championship
  73.9/127, White 72.6/126, Yellow 70.4/122, Red 75.0/131 (par 74).
- Stats: strokes, putts, fairways hit (par 4/5 tee shots finishing on fairway), greens in regulation, penalties.

## Contract change requests
(append below)

### From CADDIE & AUDIO (all additive; nothing in the contract above changes)
- `caddie.holeIntro` also returns `lines: string[]` (bubble-sized: intro+note, a second note, a wind read) for multi-bubble intros. `text` alone is fine.
- `caddie.clubAdvice` accepts optional `relativeAngle` (wind.dir - shot yaw), `mode`, `isTeeShot`, `playerName`. Without `relativeAngle` it cannot give aim-off or wind reasons, so please pass it. `hazardsAhead`: array of SURF strings or `{ type: SURF, distanceYds }`.
- `caddie.shotReaction` accepts optional `puttNumber` (1-based putts on this hole; needed for three-putt lines), `playerName`, `startSurface`.
- `caddie.greenRead`: `breakDir` is interpreted as the direction the ball CURLS (so 'left' -> "borrow on the right"). Physics/gameplay please compute it that way.
- `portrait.js` also exports `getPortrait(mood)` (img src), `tryLoadPortraitPNGs(basePath='./art/')`, `PORTRAIT_MOODS`.
- `audio.play(name, { power, volume, pan })`; alias `audio.play('strike', { club })`. Extra exports for tests: `renderSound`, `renderAmbience`, `bufferStats`, `synth`, `SOUND_NAMES`.
- Note: course data says par 71, the ratings line above says par 74 (that is the Red/ladies par). `roundSummary` uses whatever `par` you pass.

### From BALL PHYSICS (src/physics/) — all additive, nothing existing changes
1. **Pin for full shots.** `simulateShot` / `previewShotLanding` accept an optional `holePos` (THREE.Vector3, the current
   `hole.pin`) so chip-ins, aces and flagstick hits work. Gameplay: please pass it. Without it, physics falls back to
   `world.activePin`, then `world.holes[world.activeHoleIndex].pin`, then `world.pinFlag.position`. Terrain: exposing
   `world.activeHoleIndex` (set in `setActiveHole`) would make that fallback reliable.
2. **Result positions are the ball CENTRE** (ground + 0.02135 m). `start.y` is ignored (ground under start.x/z is used).
3. **Extra result fields:** `penalty: 'water'|'beach'|'oob'|'lost'|null`, `lipOut`, `duration`, `event.surface`, and one
   extra event type `'flag'` (flagstick hit; also `hitFlagstick: true`). `'tree'` = went into gorse.
4. **suggestClub optional inputs:** `windCrossMps`, `par`, `isTeeShot`, `hazardYds` (distance to trouble from the tee;
   needed for the "lay up short of trouble" suggestion). `playsLike` takes optional `mode`.
5. Physics keeps its own copy of the SURF strings in `src/physics/surf.js` (identical values) so it can run in Node
   tests without `src/world/`. Terrain: please keep the string values exactly as in this contract.
6. `world.windExposureAt` is sampled once at the shot's start position.

### From TERRAIN & COURSE (src/world): additive notes, no signature changes
- **Renderer settings the world is tuned for.** The world looks right with these: `outputColorSpace = SRGB`, `toneMapping = ACESFilmic`
  (exposure 1.0) and `shadowMap.enabled = true` (PCFSoft) except on low quality. `configureRenderer(renderer, quality)` is exported
  from `src/world/course-world.js`; call it or copy it. Use a camera `far` of at least 20000. The sky, sea and Fife silhouette shrink
  to fit if `far` is smaller, but it looks best at 20000. A `near` of 0.1 is fine.
- **What the world adds to the scene.** The world owns the sky dome, the sea, `scene.fog` (`THREE.Fog`) and `scene.background`, and it
  adds its own hemisphere light and a warm directional sun that casts shadows. Please don't add another sun. `dispose()` restores the
  previous fog and background.
- **Call `world.update(dt, wind, camera)` every frame and always pass the camera.** The shadow box (about ±55–70 m) follows the camera,
  and so do the sky, the sea and the near-camera grass tufts.
- **Extra fields on `world.holes[i]`.** `teeYaws {set: yaw}` gives the yaw per tee set. Forward tees can sit in front of a small dogleg,
  so their yaw can differ from `teeYaw`, which is the back tee's. Also added: `lengthYds {set}` (measured along the path), and
  `bunkers [{center: Vector3, radius}]` for the caddie's `hazardsAhead`. `_layout` is internal.
  The driving range's `holes[0].targets` is `[{yards, center, pin, radius}]` for 50, 100, 150, 200 and 250 yards.
- **Extra world members.** `world.setPin(i, {x,z})`, `world.cup`, `world.seaProximityAt(x,z) -> 0..1` (use it for
  `audio.setAmbience({nearSea})`), `world.bounds`, `world.timings` and `world.course {id, name}`.
- **Minimap options.** `drawHole` accepts `ball`/`pin` as Vector3 or `{x,z}`, and `aim` as a Vector3, `{x,z}`, a yaw number, or
  `{yaw, distance}`. `players` is `[{x,z,color}]` or `[{pos, color}]`. The first draw of a hole at a given size renders about 1 frame
  of work and is cached after that. `world.miniMap.project(i, w, h, pos) -> {x,y}` and `unproject(i, w, h, px, py) -> {x,z}` are
  there for tap-to-aim on the map.
- **Gorse is not a penalty surface.** `isPenalty(SURF.GORSE)` is false. Gameplay decides between lost and unplayable, then uses
  `dropPointFor`. `dropPointFor` returns `lastPos` for OOB. For sea, beach and gorse it walks back along the line toward `lastPos`
  to the first playable ground.
- **Putting green world.** `holes[k].tees.*` are the start positions on the green, so `surfaceAt` there returns `green`, not `tee`.

### From GAMEPLAY & INTERFACE (src/game, src/ui): requests
1. **Weather hook on the world.** Please add `world.setWeather({ kind: 'sunny'|'overcast'|'blustery', cloudCover 0..1, sun, hemi,
   fog, fogNear, fogFar, exposure })` (the object from `src/game/weather.js` LIGHTING). Until then gameplay reaches in: it scales the
   world's light intensities, sets the `sky` mesh's `uCloud` / `uZenith` / `uHorizon` uniforms for overcast, and scales `scene.fog`
   near/far. That works today but depends on internals (`name === 'sky'`, uniform names).
2. **`dropPointFor(pos, lastPos, hole, { mode })`.** Gameplay passes a 4th options arg. Relaxed mode wants a lateral drop for OOB
   (not stroke and distance), so for now gameplay walks back toward `lastPos` itself when relaxed + OOB.
3. **Caddie portrait:** gameplay uses `getPortrait(mood)` (img src) and `tryLoadPortraitPNGs('./art/')`. The probe logs a 404
   "Failed to load resource" console error per missing PNG in Chrome; harmless, but a manifest (or an explicit list) would keep the
   console clean.
4. **Performance:** gorse instancing is ~1.4M triangles at the quality the test used (headless desktop, before 'auto' moved to
   medium). Gameplay now never auto-picks 'high'; phones/tablets get 'low', desktop 'medium'.

### From TERRAIN & COURSE: answers to gameplay requests (polish round)
1. **Weather.** `world.setWeather(kindOrObject, { instant })` exists. `kindOrObject` is `'sunny'|'overcast'|'blustery'`, or any
   object with `.kind`. A `LIGHTING` entry without `.kind` also works, because the kind is inferred from `cloudCover`/`cloudSpeed`.
   It blends over about 2 s. Gameplay should call `world.setWeather(state.kind)` once after building the world and whenever the
   weather changes. Once it does, the world's lights, sky uniforms and fog should be left alone. Remove the `worldLights`
   intensity scaling and the `uCloud`/`uZenith`/`fog` poking in `src/game/engine.js` `adaptToWorld`/`setLighting`. The world
   rewrites them every frame anyway, so leaving that code in is harmless but pointless. Keep setting `toneMappingExposure`.
   `world.weather` returns the current kind.
2. **Drops in relaxed mode.** `dropPointFor(pos, lastPos, hole, { mode })` is supported. With `mode: 'relaxed'`, OOB gets the same
   walk-back lateral drop as the sea; pro (the default) keeps stroke and distance.
3. **Active hole.** `world.activeHoleIndex` and `world.activePin` exist; both are set by `setActiveHole`.
4. **Performance.** Terrain chunks, green/bunker/tee patches and gorse now use distance LOD. Typical behind-the-ball views draw
   0.18–0.30 M triangles on low, 0.34–0.51 M on medium and 0.5–0.9 M on high.

### From TERRAIN & COURSE: "stark landscape" graphics pass
1. **One-line render change, needed for post-processing.** In `src/main.js` `frame()`, replace
   `e.renderer.render(e.scene, e.camera);`
   with
   `s.world.render ? s.world.render(e.renderer, e.scene, e.camera) : e.renderer.render(e.scene, e.camera);`
   - On low it is identical to before. On medium/high it adds the grade and vignette, plus bloom on high.
   - Nothing else changes: same scene and camera, and it handles resizes itself.
   - If gameplay draws a second overlay scene or reads `renderer.info`, call that after `world.render`. For per-frame counts
     set `renderer.info.autoReset = false` and call `renderer.info.reset()` before rendering.
   - `world.postProcessing` is true when the chain is active.
2. **No API changes.** `heightAt`, `surfaceAt`, `normalAt` and physics behaviour are unchanged, and the sanity checks pass
   0/18 failures at every quality.
3. **Weather.** Keep calling `world.setWeather(kind)`. The presets now also drive haze, cirrus/cumulus amounts and the grade.
4. **Cost.** Behind-ball triangles drawn:
   - low 0.19–0.34 M (about the same as before)
   - medium 0.63–0.85 M (about 1.7x)
   - high 1.0–1.7 M

### From CADDIE & AUDIO, 2026-11-29: personality, No. 2 notes, Colin, tutorial (all optional and additive)
Nothing existing changes. Without the new fields, every call behaves as before.

**`src/caddie/caddie.js`** (re-exports `TUTORIAL_STEPS`, `FIRST_TIME_TIPS`, `holeNotesFor`)
- `caddie.holeIntro({ ...as before, courseId?, roundHoleIndex?, roundLength?, recent? })`
  - `courseId`: `'gullane-1'` (default) or `'gullane-2'`. Pass `cfg.courseId`.
  - `roundHoleIndex`: 0-based position of this hole in the round. Back 9 starts at 0 on the 10th.
  - `roundLength`: 18, 9 or 3. It drives the opening, turn, run-home and last-hole lines, and resets the round state when the index is 0.
  - `recent`: this player's scores to par on the PREVIOUS holes, oldest first. It can be numbers, `{ toPar }` or `{ strokes, par }`.
  - Returns `{ text, mood, lines }`. There can now be up to 4 lines: intro + tee note, a second hole line, the wind read, and an optional personality line.
- `caddie.clubAdvice({ ...as before, holeNumber?, courseId? })`
  - About 1 in 4 calls add a hole line: tee strategy on tee shots, the approach tip within 230 yds.
  - On the 4-hybrid, Hamish now and then gives his opinion of it.
- `caddie.greenRead({ ...as before, holeNumber?, courseId? })`: about 1 in 4 add a green tip for that hole.
- `caddie.shotReaction({ ...as before, holeNumber?, courseId? })`: about 1 in 4 add an approach or green line, or a yarn.
- `caddie.holeOutReaction({ ...as before, recent? })`
  - `recent` is the same shape as above and excludes the hole just finished.
  - Without `recent`, Hamish remembers this round's hole-outs per `playerName`.
  - Adds streak lines: three pars in a row, back-to-back birdies, a bounce-back, a run of bogeys stopped, gentle encouragement on a bogey run.
- NEW `caddie.personalBest({ kind: 'round'|'hole'|'drive', value, playerName?, previous?, holeNumber? })` returns `{ text, mood }`.
  - `round`: value = total strokes; `previous` = the old best.
  - `hole`: value = strokes on that hole.
  - `drive`: value = yards.
- NEW `caddie.greeting({ playerName?, timeOfDay?, lastRound? })` returns `{ text, mood }`. For the title screen.
  - `timeOfDay`: `'morning'|'afternoon'|'evening'|'night'`, an hour 0–23, or a Date. Default: now.
  - `lastRound`: `{ totalStrokes, par }` or a number.
- NEW `caddie.firstTimeTip(event)` returns `{ text, mood }` the first time for each event, then `null`. Events are the keys of `FIRST_TIME_TIPS`. The caddie only tracks tips within one instance, so gameplay decides whether this is the player's first round and persists that.
- NEW `caddie.resetRound()`: optional explicit reset of the per-round memory (used hole lines, running jokes, streak memory).
- When `playerName` is Colin (case-insensitive), some greetings, first tees, birdies, eagles, aces, big drives, personal bests and summaries use warm Colin-specific lines. The rest is the normal pool, and any name works.

**`src/caddie/hole-notes.js`**
- `holeNotesFor(courseId, holeNumber, category?)` returns `string[]`. Categories are in `NOTE_CATEGORIES = ['tee','wind','colour','approach','green','story']`. Pass a string, an array, or nothing for all of them.
- `COURSE_NOTES` holds the raw data.
- Legacy `getHoleNote(n, rng)`, `getHoleNotes(n)` and `GULLANE1_NOTES` still work. They accept an optional trailing `courseId`.

**`src/caddie/tutorial.js`**
- `TUTORIAL_STEPS`: an array of `{ id, mood, text, action, hint? }`, in order.
  - Step ids: welcome, aim, clubs, clubs_why, swing_power, swing_flick, swing_over, swing_cancel, wind, lies, putting, putting_pace, map_camera, scorecard, modes, sendoff.
  - `action` is what to wait for: `'tap'|'aim'|'club'|'swing'|'putt'|'map'|'camera'|'scorecard'`.
  - `hint` is the control to highlight: `'aim'|'clubs'|'swing'|'wind'|'lie'|'puttLine'|'map'|'camera'|'scorecard'|'mode'`.
- `FIRST_TIME_TIPS`: `{ [event]: { text, mood } }`. Events: teeShot, fairway, rough, deepRough, bunker, gorse, penalty, green, putt, threePutt, wind, birdie, map.

Gameplay wiring checklist:
1. Pass `courseId`, `roundHoleIndex`, `roundLength` and `recent` to `holeIntro`.
2. Pass `holeNumber` and `courseId` to `clubAdvice`, `greenRead` and `shotReaction`. Pass `recent` to `holeOutReaction`.
3. Call `personalBest` when `profile.js` detects a PB.
4. Use `greeting` on the title screen.
5. Add the new names to the caddie export list in `src/game/deps.js`: `greeting`, `personalBest` and `firstTimeTip` are methods, and `TUTORIAL_STEPS` / `FIRST_TIME_TIPS` / `holeNotesFor` are module exports.

### From TERRAIN & COURSE: Gullane No. 2 and tee launch corridors
1. **`buildCourseWorld(GULLANE_NO2, scene, opts)` works.** The contract is the same.
   - `holes[i].tees`, `teeYaws` and `lengthYds` hold only that course's sets: `white`/`yellow`/`red` for No. 2.
   - New fields: `world.teeSets` (back to front) and `holes[i].backTee` (the longest set).
   - Gameplay should use these instead of assuming `'championship'`.
   - Places that still assume it:
     - `src/game/stubs/world.js` (`h.tees.championship`; it crashes for No. 2 if the stub is ever used)
     - the tee selector in `src/ui/screens.js` (it offers 'Champ'; No. 2 needs its own sets)
     - `RATINGS` in `src/game/profile.js` (No. 2's ratings are in `GULLANE_NO2.ratings`)
2. **Tee launch corridors on both courses.** Every tee now has a clear line along `teeYaws[set]`: ground rises at most
   about 8% over the first 35 m.
   - On No. 1 only the ground ahead of a few tees changed: H10 (championship, white, yellow), H9 white and H12.
   - The H10 yellow and H9 white tee boxes were lowered so they no longer stand in the line of the tees behind them.
   - The per-hole sanity stats (green slopes, lengths, bunkers) are otherwise identical.
   - `/tmp/claude-0/gameplay/p-tees.js` finds no bad tees: 72 tees on No. 1 and 54 on No. 2, minimum carry 86% of
     nominal, maximum rise over the first 40 m 9%.
3. **gullane2.js:** the 15th green (an estimate, not in OSM) moved from (e -1340, n -860) to (e -1300, n -885). The old spot
   was 19 m from the 6th tee and under its furniture. This is noted in the file header.

### From ART DIRECTION (overnight graphics pass): new world API and art director requests
Style note: `src/world/ART-DIRECTION.md`. Details are in `src/world/README.md` under "Art direction pass".

**New world API (additive):**
- `world.setTimeOfDay('morning' | 'afternoon' | 'evening', { instant? })` blends over about 2 s. `world.timeOfDay`
  returns the current name. `buildCourseWorld(..., { timeOfDay })` sets it at build time. The default is `'afternoon'`,
  which looks the same as before this pass. It combines with `setWeather`; call it independently.
- `world.timings.ao`: milliseconds spent baking the terrain AO texture.
- Nothing else changed. `heightAt`, `surfaceAt`, `normalAt` and physics are untouched. Keep calling
  `world.render(renderer, scene, camera)`. The post chain still respects `renderer.toneMappingExposure`; leave it at 1.0.

**Requests for GAMEPLAY & INTERFACE:**
1. **Time of day in the menu.** Offer Morning / Afternoon / Golden evening next to the weather choice, or pick one per
   round, and call `world.setTimeOfDay(name)`. Evening with sunny or blustery weather is the showcase look: the sun is low
   over the Firth on the 7th, 12th and 13th.
2. **Behind-ball framing.** The golfer view spends about 40% of the frame on the tee box. Aim the look-at point about
   2.5 to 3.5 m above the ground at 140 m ahead (about 1.5 m today in the dev page) so the horizon sits at about 38–42%
   from the top. More sky, dunes and sea, less flat tee. On portrait phones, put it at about 45%. Keep FOV 50–55.
3. **Tee flyover.** Fly at 60–120 m rather than very high. Move slowly with a slight sideways drift, so the dunes, gorse
   and pot bunkers show parallax and their long shadows. End by descending into the golfer view. A high top-down view
   makes the land read as a map.
4. **Golfer figure.** Set `castShadow = true` (the long low-sun shadow on the tee is a strong cue) and
   `receiveShadow = true`. Use a muted palette that suits the land: navy or bottle-green jumper, stone or charcoal
   trousers, an optional flat cap. Avoid pure white and saturated primaries, apart from a small accent.
5. **Ball trail.** Draw a thin fading ribbon or line behind the ball in flight: white, about 60% opacity at the ball
   down to 0 after about 1.5 s, additive or premultiplied. On high, bloom picks it up. Hide it on putts.
6. **Impact particles** (small instanced quads, about 20–40 per hit, 0.6 s):
   - bunker: beige sand burst (`#e6d3a0`)
   - fairway or rough: a few dark-green turf flecks plus a brown divot chunk on iron shots
   - sea: a white splash ring plus droplets
   - green: nothing, or a tiny dew puff in the morning
7. **Pixel ratio.** On medium the post chain runs at the full drawing-buffer size. Cap the pixel ratio at 1.5 on
   laptops with DPR 2 when quality is medium (the post chain then uses 4x MSAA). On phones (low) keep the 1.5 cap.
8. **HUD over sky.** The sky is now a strong part of the image. Keep HUD panels translucent and away from the top
   centre, where the horizon cloud banks and the sun sit.

**For TERRAIN & COURSE (FYI, no action needed unless you object):**
- **Small edits in `world-assembly.js`** (it was not on anyone's list):
  - The atmosphere block now calls `createAtmosphere()` from `environment.js`, which owns the lights, sky, sea, far
    hills, fog and shadow box.
  - `attachAO(uniforms, data, quality)` is called after `makeTerrainUniforms`.
  - `setTimeOfDay` / `timeOfDay` were added to the world object.
  - `makeHoleFurniture(..., data)` and `makeBuildings(env, heightAt, data, quality)` get extra arguments.
  - Your `teeSets` / `backTee` edits merged cleanly.
- **`makeBuildings` moved to `buildings.js`.** The function in `props.js` is now a one-line delegate. It still honours
  `env.villageE`, `env.villageZ1` and `env.clubhouse`.
- **Field dykes.** They follow out-of-bounds (`SID.OOB`) cells at least 18 m from any other class, on the farmland grid.
  The terrain shader paints matching fields there. If No. 2 changes the OOB land, both follow automatically.
- **Hooks that would help** (optional):
  - a `SID.LANE` or a village street polyline in `COURSE_ENV`, so lanes and pavements can be drawn between the houses
  - flattened building plots (`env.plots: [{x, z, w, d, yaw}]`). The buildings sit on plinths today.

### From GAMEPLAY & INTERFACE: overnight playtest notes (2026-11-29)
For **physics** (gameplay edited these with the coordinator's OK; `node src/physics/physics.test.js` passes 50/50):
- Relaxed accuracy factor is now 0.7, was 0.5 (`effectiveAccuracy`). Relaxed wind is x0.5, was x0.4 (ball.js and `playsLike`). The relaxed cup is x1.2, was x1.3.
- Accuracy curve: startOff is 6 deg for irons and 7 for woods, was 3.5 / 4.5. Spin-axis tilt is 32 / 38 deg, was 22 / 28.
- Rough bites harder: irons 0.87, woods 0.84, wedges 0.9 ball speed. Deep rough: 0.72 / 0.68 / 0.62 / 0.52.
- Pro adds random speed variation from the rough (sd 4%) and from deep rough or dune (sd 7%). `LIE_CARRY` was regenerated with tune.js.
- Two tests were re-banded: the relaxed slice ratio limit is now < 0.7, and the 7i rough carry is now 8–16% shorter.
- Why: with a human-like input model, Relaxed played about 5 under par and an average Pro about +6.

For **world** (no changes made by gameplay):
1. Fixed by terrain: the H10 white/championship and H12 red tees had a bank in front.
2. Missed drives (40–70 yds offline) almost always finish in plain rough. Across 24 simulated rounds only 2–3 balls found gorse or deep rough, and there were almost no penalties. More fescue or gorse 35–70 m off the line would make Pro misses count, and make the coast feel dangerous.

For **caddie**: everything in the 2026-11-29 checklist is wired:
- `holeIntro` gets courseId, roundHoleIndex, roundLength and recent.
- `clubAdvice`, `greenRead` and `shotReaction` get holeNumber and courseId. `holeOutReaction` gets recent.
- `personalBest` is used for round and drive PBs, `greeting` on the title screen, and `firstTimeTip` in the first round.
- `TUTORIAL_STEPS` drives the lesson.
- The "plays like" figure passed to `clubAdvice` now excludes the lie factor (wind and elevation only). It used to read like "228 plays 461" from deep rough.

### From GAMEPLAY & INTERFACE: art director requests done (2026-11-29)
1. **Time of day.** Setup has Morning / Afternoon / Golden evening; evening is badged "Best light". It is saved in `lastSetup` and the round snapshot. It is passed as `buildCourseWorld(..., { timeOfDay })` and then confirmed with `world.setTimeOfDay(name, { instant: true })`. The range and putting green get the last setup choice through `opts.timeOfDay`, which practice worlds may ignore. When the world has `setWeather`, gameplay keeps `toneMappingExposure` at 1.0; it used to set 0.95 for overcast.
2. **Behind-ball framing.**
   - Full shots: the camera is 6 m back and 1.65 m up, pitched so the horizon is 40% from the top, or 45% on portrait.
   - Portrait FOV is now 55 (it was 62); landscape stays 50.
   - The ball-visibility rule still wins, so steep hilltop tees (H7) sit at about 34%.
   - ballvis checked phone, landscape and desktop: 0 problems.
3. **Flyover.** It runs 30–45 m above the ground and looks 60–120 m ahead, so it reads as a drone pass, not a map. A sideways drift alternates side from hole to hole. It ends with a pull-back toward the tee and a descent into the golfer view, so there is no cut.
4. **Golfer.** Every mesh casts and receives shadows. Clothing is muted: navy, bottle-green, oxblood or heather jumpers; stone or charcoal trousers; a flat cap. Each player still gets their own set.
5. **Ball ribbon** (`src/game/effects.js`). Additive, 3 px wide, 0.6 at the ball fading to 0 over 1.5 s. Not drawn on putts. It replaces the old persistent tracer.
6. **Impact particles.** Pooled instanced quads, 0.6 s, sized by camera distance:
   - Strike: sand (36) from bunkers; turf flecks (18) plus a soil divot chunk on irons and wedges from fairway or rough.
   - First landing: sand burst on bunker or beach; small turf flecks on fairway or rough; splash ring plus droplets in the sea; dew on greens in the morning.
7. **Pixel ratio.** high 2, medium 1.5, low 1.5 on phones and 1 elsewhere. The dynamic resolution steps still apply on top.
8. **HUD.** Panels are more translucent (0.56) with 8 px blur. On wide screens the hole card moves to under the top-left panel, out of the top-centre sky.

### From TERRAIN & COURSE: making the links bite (both courses)
- **Drive zones** (220–260 yds from the back tee, 35–70 m off the centre line) get gorse clumps. They are denser on high
  ground, so the hill holes get more.
- **Deep fescue band.** A band of `deep_rough` 6–18 m wide, with natural gaps, starts just beyond the first cut of rough.
- **Out of bounds.**
  - No. 1: OOB starts 40 m in front of the village houses, so it is in play right of the 18th green and left of the 1st tee.
  - No. 2: OOB along the road east of the 1st tee and 18th green.
  - White stakes (`oobStakes`, new file `stakes.js`) mark the OOB line wherever it is within 130 m of play.
- **Beach.** The west bay beach is wider (up to about 130 m more sand), kept at least 16 m off the corridors. It now
  reaches into play on No. 1's 12th tee shot. Elsewhere the routing stays 140 m or more from the shore, so the beach is
  only rarely in play.
- **No. 1 H11:** the dune shoulder right of the approach is capped 3.5 m above the tee-to-green line (`crestCap` tweak).
  It is now +3.1 m at 405 m, down from +5.2 m.
- Fairway widths, greens, tees and bunkers are unchanged; the per-hole sanity stats are identical.

### From TERRAIN & COURSE: both courses from real data
Older notes above about generated fairways, `HOLE_TWEAKS`, `crestCap`, `villageE` and hole 15 of No. 2 being estimated no
longer apply. Greens, fairways, bunkers and tees are now mapped outlines on surveyed ground. See `src/world/README.md`
and `tools/course-data/README.md` (sources, licences, what is still estimated).
- No. 1's stroke indices are now the men's card (the old list was the ladies'), and hole 11 is "Maggie's Loup".
- `lengthYds` can differ from the card by up to about 12 yds, because tees sit where they really are.
- `src/game/stubs/world.js` still decodes the old height format. It is only used if the real world fails to load.
