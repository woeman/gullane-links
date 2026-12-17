# Gullane Links — Practical Unity 6 Port Plan (iPhone & Android)

A pragmatic blueprint for rebuilding **Gullane Links** as a native mobile-first app in **Unity 6 (URP 3D)** while keeping the lightweight HTML/Three.js build on GitHub Pages for instant zero-install browser play.

> **Why keep both?** GitHub Pages does not serve `Content-Encoding: br`/`gzip` headers for Unity WebGL (forcing slower Decompression Fallback or 15–40 MB uncompressed downloads), and Unity WebGL hits memory and thermal limits on iOS Safari. Keep the 2.19 MB single-file HTML build on GitHub Pages, and use Unity 6 for the native **iOS (TestFlight / App Store)** and **Android** experience.

---

## 1. What Carries Over Directly (Already Exported & Ready)

Everything that makes Gullane Links authentic is already decoupled from Three.js and has been exported to `GullaneLinksUnity-Prep/Assets/_Project/Data/`:

| Asset / Subsystem | Web Source | Unity 6 Destination | Port Effort |
|---|---|---|---|
| **Gullane Elevation DEM** (`701 × 551`, 4 m grid, `-4.0 m` to `+63.2 m`) | `source/src/courses/gullane-height.js` | `Data/Courses/gullane-height-blurred.f32.bytes` + `GullaneHeightField.cs` (Catmull-Rom bicubic sampler) | **Zero rewrite** (done) |
| **Gullane No. 1 & No. 2 Routing** (18 holes each, tees, pars, SI, CR/SR ratings, coastline, village, clubhouse, hole tweaks) | `gullane1.js`, `gullane2.js`, `terrain-base.js`, `course-world.js` | `Data/Courses/gullane-1.json`, `gullane-2.json` | **Direct JSON import** (done) |
| **Ball Aerodynamics, Bounce & Putting Math** (240 Hz RK2 Magnus/drag, log wind profile, Penner turf craters, Stimp ~10 roll, cup capture, 14 calibrated clubs, `LIE_CARRY`) | `source/src/physics/ball.js`, `clubs.js`, `surf.js` | `Data/Physics/clubs.json`, `physics-constants.json`, `GolfSurface.cs` → port `BallSimulator.cs` verbatim | **1–2 days** (direct C# port; keep all 50 unit tests!) |
| **Hamish the Caddie** (119 No. 1 notes, 63 No. 2 notes, 70 core pools, streak & joke arcs, Colin-specific lines, 16 tutorial steps, 13 first-time tips) | `source/src/caddie/*` | `Data/Caddie/*.json` → port `CaddieBrain.cs` anti-repeat & streak state machine | **1 day** |
| **Round Rules, Handicap & Saves** (1–4 player pass-and-play, Relaxed vs Pro, WHS handicap, PBs) | `round.js`, `profile.js`, `weather.js` | Pure C# models serialized to `Application.persistentDataPath` (+ optional iCloud / Unity Cloud Save) | **1 day** |

> **Critical Physics Rule:** Do **not** replace `ball.js` with Unity PhysX `Rigidbody` simulation. Keeping the deterministic 240 Hz custom C# solver preserves exact links run-out, Relaxed/Pro balance, instant aim previews, and zero-overhead **Shot of the Round** replays. Use Unity's `Physics.Raycast` *only* for optional building/dry-stone-dyke/tree collisions.

---

## 2. What Gets Rebuilt Native in Unity 6 (Where Mobile Gets 10× Better)

| Subsystem | Current Web Limitation | Unity 6 URP Mobile Rebuild |
|---|---|---|
| **Terrain & Course Baker** | Runtime generation takes ~2 s on launch; phones locked to `low` quality (no shadows, 1 m soft bunker lips, 20-tri blocky gorse). | **Editor Pre-Bake Tool** runs layout + bunker carving + multi-scale cavity AO + 1 m splatmap once in the Editor and saves static chunk LOD meshes & textures → **near-instant load** and **real shadows + smooth revetted bunkers on iPhone at 60 fps**. |
| **Painterly Look & Shaders** | Double tonemapping bug in `post.js`/`environment.js` kills sun flare; static flag shadow; un-shadowed props under cloud shadows. | **URP 3D + Shader Graph**: single URP `Volume` ACES/split-tone/bloom pass (no double grade), procedural skybox + cloud shadows synced across terrain *and* grass/gorse/golfer, GPU-instanced wind-swaying fescue with smooth distance fade and backlit rim glow, animated flag shadow caster, true **recessed 3D cup** so putts visibly drop in. |
| **Cameras & Juice** | Rigid custom camera rig; no hit-stop; 240 ms putting anim desync; no replay system. | **Cinemachine 3** virtual cameras (Behind-Ball, Drone Flyover, Flight Follow, Low Cup Drama Cam, Shot-of-the-Round Replay Cam) + 45 ms pure-strike hit-stop, subtle FOV punch, time-dilated putt drama (`0.4×`), and soft-textured URP particle bursts (sand, turf + divot, sea splash, birdie confetti). |
| **Golfer Character** | Flat-shaded capsule mannequin with 1-DOF arm pendulum. | Low-poly painterly rigged humanoid + `Animator` blend tree (idle breathing, backswing `0..1.05`, impact, follow-through, putting pendulum, birdie fist-pump) with swappable club meshes. |
| **Audio & Haptics** | Procedural WebAudio only; identical applause for birdie & ace; iOS Safari lacks vibration API. | **Unity `AudioMixer`** (`Master / SFX / Ambience / UI`) with real layered golf foley (driver titanium crack, forged iron thump, bunker splash, velocity-scaled bounces, lip-out rattle, hollow cup drop, gulls, Firth surf) + **native iOS Core Haptics** (`CHHapticEngine`) for tactile strikes and cup drops. |
| **Minimalist UI & 5 Themes** | Cluttered 7-element title screen, 4-tier portrait HUD, landscape overlaps, 40+ hardcoded CSS colors. | **UI Toolkit** (`.uxml` + `.uss`) with a whisper-quiet minimalist title screen (artwork or live Hole 7 vista + single **Play** pill + quiet `Lesson · Themes · Settings`) and **5 hot-swappable `ThemeProfileSO` themes** that restyle `:root` USS tokens, `Painter2D` swing gauges, and URP lighting in one tap. |

---

## 3. Recommended Unity 6 Setup & Mobile Settings

1. **Editor & Template:** Latest **Unity 6** (6000.x), **Universal 3D (URP)** template.
2. **Required Modules (Unity Hub):**
   - **iOS Build Support** (plus **Xcode** on macOS for TestFlight / iPhone USB deployment).
   - **Android Build Support** (OpenJDK + SDK/NDK) if targeting Android phones too.
   - *(Optional)* **WebGL Build Support** only if you later want desktop web parity.
3. **Core Packages (UPM):**
   - `com.unity.render-pipelines.universal` (URP)
   - `com.unity.cinemachine` (Cinemachine 3 camera rig & replays)
   - `com.unity.inputsystem` (unified touch drag-and-flick + safe-area gestures)
   - `com.unity.pipeline` (lets the Unity CLI drive the open Editor live)
4. **Mobile Player & Quality Settings:**
   - **Graphics API:** Metal (iOS), Vulkan with OpenGLES3 fallback (Android).
   - **Target Frame Rate:** `Application.targetFrameRate = 60` (`QualitySettings.vSyncCount = 0`).
   - **Color Space:** Linear.
   - **URP Mobile Asset:** 1 directional shadow light (2048px soft shadows, 2 cascades, ~75 m distance following ball/camera), MSAA 2× (or 4× on iPhone Pro), HDR enabled with a single ACES Volume pass, Render Scale `0.85–1.0` dynamic step-down if frame time exceeds 18 ms.
   - **Orientation:** Support Portrait **and** Landscape (`Auto Rotation`), wrapped in a custom `SafeAreaContainer` reading `Screen.safeArea` so nothing hides behind the Dynamic Island or iPhone home bar.

---

## 4. Five User-Selectable Themes Architecture

All five themes share one `ThemeProfileSO` (`ScriptableObject`) contract:
1. **East Lothian Watercolour** — Cold-press cream paper, washed cobalt sky, deep pine `Play` pill, warm afternoon sun.
2. **Golden Hour Gouache** — Low 5 pm amber sun over the Firth of Forth, backlit fescue, frosted-glass `Play` pill.
3. **Vintage Scottish Poster** — 1930s LNER coastal lithograph palette, navy serif/geometric display type, terracotta `Play Golf` pill.
4. **Morning Haar** — Serene silvery coastal mist, lone coral flag, matte charcoal-slate minimalist pill.
5. **Highland Botanical & Linen** — Tactile oatmeal linen, forest ink & brushed gold accents, hand-drawn thistle/gorse vibe.

**How swapping works live:** `ThemeManager` swaps a single tiny token-only `.uss` `StyleSheet` on the UI Toolkit root element (`:root { --surface-hud: ...; --accent-primary: ...; }`), notifies `Painter2D` gauges/minimap, and cross-fades the URP `Volume` + sun/sky colors over 1.2 s — zero scene reload, zero GC spike.

---

## 5. Phased Milestone Roadmap (Fastest Path to Colin Playing on iPhone)

1. **Milestone 1 — Project & Data Foundation (Days 1–2):** Create Unity 6 URP project, drop in `Assets/_Project/`, verify `GullaneHeightField` + `BallSimulator.cs` pass all 50 physics tests in Unity Test Framework.
2. **Milestone 2 — Playable Hole 1 + Minimalist Title & 5 Themes (Days 3–5):** Editor-bake Gullane No. 1 terrain/greens/bunkers + true 3D cup, hook up UI Toolkit minimalist title screen with live 5-theme picker, one-thumb drag-and-flick swing + Core Haptics, and Cinemachine behind-ball/flight cams.
3. **Milestone 3 — Visuals, Juice & Audio (Days 6–8):** URP painterly shaders (sky, cloud shadows, sea glitter, wind fescue, waving flag shadow), hit-stop + slow-mo putt drama + cup drop, layered golf foley + gulls/wind AudioMixer, Shot-of-the-Round replay.
4. **Milestone 4 — Hamish, Gullane No. 2 & TestFlight (Days 9–10):** Wire full Hamish caddie brain + Colin lines + short Lesson with Hamish, bake Gullane No. 2 + Practice Range + Putting Green, build to iPhone via Xcode & TestFlight, profile at locked 60 fps.

---

## 6. Known Bugs in the Current Web Build Worth Fixing Before/During Port

1. **Double wind-exposure scaling:** `session.js:401` and `ball.js:153` both apply `windExposureAt()`, squaring the factor and causing aim-ring mismatch.
2. **Putting cup drop & animation desync:** `visuals.js:51` clamps `ball.y >= ground + BALL_R` so holed putts sit on top of the grass, and putt launch fires 240 ms before `golfer.js` finishes downswing.
3. **Double tone-mapping in `post.js` + `environment.js`:** Sky/sea/hills tonemap before HDR post-processing, clamping sun luminance `<= 1.0` and disabling sun glow/ghosts.
4. **Left-handed aim arrow inversion:** `style.css:166` reverses `.hud-bottom`, placing the Left aim button on the right.
5. **Unwired caddie/physics hooks:** `result.lipOut`, `bounce`, `tree` (gorse), `personalBest({ kind: 'hole' })`, and `roundSummary` `birdies` count are computed/supported but never hooked up.
