# Game & interface (src/game, src/ui, src/main.js, index.html, src/style.css)

## Files
| File | What it does |
| --- | --- |
| `src/main.js` | Boot (loading screen, dependency loading), title / setup / settings / profile routing, render loop, audio unlock on first gesture. |
| `src/game/deps.js` | **Adapter** to the other engineers' modules. Uses `import.meta.glob` so a missing file never breaks the build; each export falls back to `src/game/stubs/` when the real module is missing, fails to load, or lacks the export. Force stubs with `?stubs=world,physics,caddie,audio` (or `?stubs=all`), or permanently via `FORCE_STUB`. `safeCall(name, ...)` calls a real function and falls back to the stub if it throws. |
| `src/game/stubs/*` | Contract stand-ins: a world built from the real Gullane heightmap with a procedural layout, a kinematic ball model, a few caddie lines, SVG portrait, silent audio. |
| `src/game/engine.js` | WebGLRenderer (ACES, sRGB, start pixel ratio and limits per quality and device), resize + orientation, environment (sky dome with moving clouds, sun with shadow following the ball, hemisphere light, fog) driven by weather. If the world brings its own lights/sky (`name === 'sky'`), ours are hidden and only weather tweaks are applied. |
| `src/game/weather.js` | Sunny 2–4 m/s, overcast 4–7, blustery 8–13 with gusts and direction wobble. Lighting hints per weather. Small wind change between holes. |
| `src/game/session.js` | One round / practice session: the shot state machine `loading → flyover → pass → aim → flight → result → (next turn | holeDone) → roundEnd`, penalties, pick-up caps, stats, practice range & putting green, pause / scorecard / map modals, autosave. |
| `src/game/round.js` | Round model, honours on the tee, furthest-from-the-hole order, caps (Relaxed par+3, Pro 10), summary for storage. |
| `src/game/swing.js` | Swing input. Drag: pull down = power (ticks + haptics, 100% mark, up to 105% overswing), flick up through the start point = strike; sideways drift on the flick = accuracy (Relaxed: 8° sweet spot, Pro: 3°, measured against your own pull line); slow flick costs a little power; releasing without a flick, or dragging back to the start, cancels. Meter: tap, tap for power, tap in the green zone. Horizontal drags aim in both styles. |
| `src/game/swing-math.js` | The arithmetic of the drag swing (where the flick began, power, direction, aim speed) with no DOM, tested by `swing-math.test.js`. |
| `src/game/perf-governor.js` | Moves the pixel ratio up and down to stay near 60 fps. No DOM, tested by `perf-governor.test.js`. |
| `src/game/camera-rig.js` | Behind-ball (6 m back, 1.65 m up, pitched so the horizon sits ~40% from the top, ~45% on portrait; the ball-visibility rule wins on hilltop tees; putting lower). Low drone tee flyover along `pathPoints` (30-45 m up, looking 60-120 m ahead, sideways drift, pull back, descend into the golfer view). Ball-flight follow that stays with the golfer through the finish, then chases and settles on the landing; reaction portrait; overhead. Damped, kept above ground, line of sight kept clear. |
| `src/game/visuals.js` | Ball (scaled with distance so it stays visible) + shadow, aim guide with landing ring, relaxed putt line, pro slope arrows. |
| `src/game/effects.js` | Fading additive ribbon behind the ball in flight (0.6 at the ball to 0 after 1.5 s; not on putts) and pooled impact particles: sand burst, turf flecks + divot on iron strikes, sea splash ring, morning dew on greens. Preallocated, no per-frame allocation. |
| `src/game/storage.js` | `gullane.` localStorage wrapper, try/catch everywhere with in-memory fallback. Settings, rounds (max 200), last setup, in-progress round. |
| `src/game/profile.js` | Per-name PBs (best 18/9, per hole, longest drive), averages, simplified WHS handicap (needs 3 rounds). |
| `src/game/debug.js` | `window.__golf` (`state`, `autoShot({power, accuracy})`, `skip()`, `setTimeScale(n)`, `start(cfg)`, `deps`) and `?dev=1` FPS counter. |
| `src/game/golfer.js` | The golfer: rig, IK arms and legs, playback. `place(ball, yaw, left, putting, { club, heightAt })`, `setBack(p)`, `strike(power, onImpact, { miss })`, `react(name)`, `portrait(...)` for the reaction camera. Both feet follow the ground. Hidden when the camera is within 1.1 m. |
| `src/game/golfer-swing.js` | The swing as pure numbers: backswing by pull, then keys on a clock with impact at 0 (hips, chest, arms, wrists), chips that finish low, putting. Tests: `node src/game/golfer-swing.test.js`. |
| `src/game/golfer-reactions.js` | Key frames for `joy`, `cheer`, `cap`, `nod`, `dismay`, `groan`, `coaxLead/Trail`, and `pickReaction`, which decides when a finished shot cuts to the golfer. |
| `src/game/golfer-parts.js` | Sculpted parts and materials: body, head, face with moods, hands, and a club per kind (driver, wood, hybrid, iron, wedge, putter). View it all at `/dev/golfer-dev.html`. |
| `src/game/tutorial.js` | "Lesson with Hamish": range then putting green, driven by the caddie's `TUTORIAL_STEPS`. Highlights the control for each step (pulse ring; the card moves aside if it would cover it), waits for the action through `session.on(fn)` events (`aim`, `club`, `swing`, `shotDone`, `map`, `camera`, `scorecard`), praises, moves on. Skip at any time. Completion is stored as `gullane.tutorialDone`. Offered once on first launch (`gullane.lessonOffered`), and from the title and setup screens. |
| `src/ui/*` | DOM helpers + inline SVG icons, HUD, scorecard (circles/squares, paper texture), menus/modals/pass-and-play. |
| `src/ui/art.js` | All procedural menu art (inline SVG + CSS animation): parallax golden-hour title scene, dawn loading scene, per-screen headers (setup tee box, settings green with pin, profile clubhouse with smoke, round-end sunset), mode / difficulty / weather card art, tee markers, crest (crossed clubs + thistle, generic, not any real club's), confetti. Animations pause when the tab is hidden and are disabled under `prefers-reduced-motion`. |
| `src/ui/art-slots.js` | Optional WebP or PNG overrides (see below). |

## Art slots
Drop a picture into `public/art/<slot>.webp` or `.png` and it replaces the procedural art for that slot.
The file list is read by Vite at dev/build time (`import.meta.glob` in `src/ui/art-slots.js`), so missing files are never fetched
and never log a 404; in a production build the pictures present are inlined, so prefer WebP (quality 90 is about a tenth of the PNG's size). A PNG wins if both exist. Restart the dev server after adding a file.

| Slot | Replaces |
| --- | --- |
| `title` | Title screen scene (laid over the SVG) |
| `loading` | Loading screen scene |
| `menu-setup`, `menu-settings`, `menu-profile` | Header illustration of those screens |
| `mode-full18`, `mode-front9`, `mode-back9`, `mode-quick3`, `mode-range`, `mode-putting` | Mode card art (160x90 aspect) |
| `weather-sunny`, `weather-overcast`, `weather-blustery` | Weather card art (160x90 aspect) |
| `round-end` | Round-end header illustration |
| `caddie-neutral`, `caddie-happy`, `caddie-delighted`, `caddie-thinking`, `caddie-wince`, `caddie-laughing` | Hamish's portrait per mood (passed to the caddie module's `setPortraitImages`) |

## Courses, players, first round
- The course picker lists `src/courses/index.js`. No. 2 has a "New" badge. Tees come from `course.teeSets`, each with its total yardage. Handicap differentials use `course.ratings[teeSet]`. Bests, averages and recent rounds in the profile are per course; the handicap index uses rounds on every course. The scorecard header shows the course, tees and CR/SR.
- Player 1 defaults to "Colin" on first run. The title screen shows Hamish's `caddie.greeting({ playerName, lastRound })`, with a local fallback line.
- During a player's first real round (no saved rounds), `caddie.firstTimeTip(event)` lines are queued after Hamish's reaction: teeShot, fairway, rough, deepRough, bunker, gorse, penalty, green, putt, threePutt, wind, birdie. `gullane.firstRoundDone` is set at the end of that round.
- A real world that throws while building shows a "The course would not load" screen with Try again / Main menu. It no longer silently swaps in the stub course. In dev, `?stubfallback=1` restores the old fallback.

## Time of day
Setup offers Morning / Afternoon / Golden evening (default afternoon; evening is badged "Best light"). The choice is saved
in `lastSetup` and the round snapshot, passed to the world as `buildCourseWorld(..., { timeOfDay })` and re-applied
with `world.setTimeOfDay(name, { instant: true })`. Practice areas use the last setup choice. When the world animates
its own weather, `toneMappingExposure` stays at 1.0 (the post chain grades from there).

## Swing input notes
- Pull length for 100% is 28% of the screen height (96 to 210 px), capped to the room below the thumb (at least 48 px), so landscape phones can always reach full power. The pull rests on 100% for another 6% of that length before overswing starts.
- Power is what the gauge showed when the thumb set off. `flickStart` looks back through the touch points for that moment. (The old rule only noticed the flick once it was fast and lost about 10% of the power on the way.)
- Every touch point counts, including those the browser bundles between frames (`getCoalescedEvents`), and the strike is worked out at the exact height of the start point.
- Direction: anything between straight up and back along your own pull is straight, up to 16° of slant in Relaxed and 7° in Pro, because a thumb swings in an arc. A few pixels of fingertip wobble are ignored.
- Strike: a flick (350 px/s for a full swing, down to 170 px/s for a short putt), or pushing slowly back up past the start point by 10 px. A flick that leaves the glass after 40% of the way counts too. Releasing near the start ring cancels ("Release to cancel" is shown). A touch the system takes away (a call, a notification) puts the club back down.
- A second finger or the side of the hand is ignored during a swing.
- Meter: the needle is read at the time of the tap itself, less 35 ms on touch screens for the delay between picture and finger.
- Aiming: slow drags turn the view at 0.4x, quick ones at up to 1.2x.
- Feedback: a tick sound and haptic every 10%, a stronger haptic and click at 100%, a red OVERSWING label past 100%, a double-pulse haptic and a short camera dolly on a pure strike (|accuracy| < 0.06, power > 0.55). iPhones have no haptics in the browser.

## Performance
- 'auto' quality: low on touch devices or small screens, medium on desktop. After a slow session the world starts on low (`gullane.perfHint`). Changing the quality setting rebuilds the renderer at the next round.
- Dynamic resolution (`perf-governor.js`): two slow spells of 0.75 s (under 50 fps) step the pixel ratio down by 15%, five seconds at full speed step it up, and a step up that turns out too slow is taken back and tried less often. If less than half the pixels is no faster (battery saver caps phones at 30 fps), the sharpness is restored. Never during a swing. The ratio reached is stored per quality (`gullane.pixelRatio.<quality>`). At the lowest ratio, medium and high also drop post-processing and shadows.
- Phones above 100 Hz draw every other refresh. Behind the pause menu, map and scorecard the game draws 10 frames a second. The loop does nothing while the tab is hidden.
- `Session.warmUp` builds all shaders behind the loading screen, so nothing stalls at the first strike.
- `.lite-hud` (low quality) turns off the blur behind the HUD panels. The swing canvas is only touched while a gauge is showing.
- Settings > Show speed displays frame rate, quality and pixel ratio.
- The camera rig, flight playback and tracer reuse vectors. The tracer geometry is rebuilt every third trail point.

## Testing
`node src/game/swing-math.test.js` and `node src/game/perf-governor.test.js` (from the app root).

`npx vite --port 5172` and then the Playwright scripts in `/tmp/claude-0/gameplay/`:
- `smoke.cjs` and `practice.cjs`
- `playtest.cjs`: full rounds with a human-like input model (pt-driver.js); env PROFILES, ROUNDS, COURSE, HOLESMODE; `analyze.py` turns the JSON into a per-hole table
- `tutorial.cjs`, `swingfeel.cjs` and `ballvis.cjs`
- `p-cam.js` and `p-tees.js` via `probe.cjs`

`window.__golf.setNoRender(true)` skips rendering for fast headless runs.
The dev server reloads whenever another engineer saves a file, so for tests a second server without HMR is handy:
`npx vite --config /tmp/claude-0/gameplay/vite.test.config.mjs` (port 5173, `hmr: false`).
