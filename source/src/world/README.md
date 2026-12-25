# src/world: terrain and course

Builds the 3D Gullane No. 1 links (and the practice range and putting green) entirely in code, and answers the
physics and gameplay queries listed in `ARCHITECTURE.md`. There are no assets and no network requests.

## Files
| file | what it does |
|---|---|
| `surfaces.js` | `SURF` constants (as in the contract) and `isPenaltySurface` |
| `course-world.js` | `buildCourseWorld(courseData, scene, opts)`, per-hole shaping tweaks, `configureRenderer()` helper |
| `practice-worlds.js` | `buildRangeWorld`, `buildPuttingGreenWorld` (same engine, synthetic land) |
| `world-assembly.js` | shared assembly: terrain data, meshes, atmosphere, props, and the public world API |
| `terrain-base.js` | DEM decoding (Catmull-Rom on a lightly blurred 4 m grid), coastline field, beach and dune profile, far land |
| `course-layout.js` | tee sets, path, fairway width profile, green shape and contours, pot bunkers, pins |
| `features.js` | analytic SDF/height functions for greens, tee boxes, pot bunkers and the path projection |
| `terrain-core.js` | 1 m surface raster, protected-corridor distance field, "calm" field, height function, grids, queries |
| `terrain-mesh.js` | chunked coarse mesh, fine patches, far mesh, the stylised terrain shader (Lambert + onBeforeCompile) |
| `environment.js` | lights; sky dome (per-channel scattering gradient, Mie halo and disc, horizon cloud banks, cirrus, domain-warped self-shadowed cumulus, overcast deck); sea (swell, chop, shore rollers that roll in, breaking foam and lace, swash, wet-sand film, depth colour, glitter path); far hills on five bearings; `createAtmosphere()` drives all of it plus fog and the shadow box from the weather + time-of-day blend |
| `scenery.js` | shoreline rocks/skerries, the lighthouse islet offshore with yachts and a coaster, gull flocks, wildflower geometry and colours |
| `post.js` | optional post chain for medium/high: MSAA HalfFloat render, bloom (high only), one final pass (grade, split tone, sun glow and faint ghosts, vignette, ACES, sRGB, dither) |
| `props.js` | flag (waving cloth) and cup, tee markers, hole signs (canvas atlas), benches, ball washers, litter bins, yardage posts, gorse (cluster bushes, speckled-bloom shader), fescue/marram tufts (two-ring LOD); delegates buildings to `buildings.js` |
| `buildings.js` | clubhouse, village houses and cottages, the kirk and its yard, village trees, dry-stone dykes (village edge, clubhouse lawn, field dykes on the farmland grid); one procedural masonry/harl/slate/pantile/wood material |
| `minimap.js` | `world.miniMap.drawHole`, plus `project` / `unproject` helpers |
| `weather.js` | weather presets (sunny, overcast, blustery), time-of-day presets (morning, afternoon, evening) and the smooth blend used by `world.setWeather` / `world.setTimeOfDay` |
| `noise.js` | seeded RNG, Perlin and fbm |

Dev page: `npx vite --port 5171`, then open `http://localhost:5171/dev/world-dev.html?hole=7&q=high&view=golfer`.
Other parameters: `world=range|putting`, `tee=white`, `view=orbit|green`, and `manual=1`, which skips the render loop so
headless runs can call `window.__setView(i, mode, opts)` and `window.__render(n)`. `dev/world-sanity.js` is a page
snippet that runs the per-hole checks (`page.evaluate(fs.readFileSync(...))`).

## How it works
1. **Layout** (`course-layout.js`). Each tee set is placed at its scorecard yardage from the green centre, along the
   green-to-tee direction. When a back tee would land on another hole (closer than 40 m to a green, 26 m to a centre
   line, or 60 m to the sea), the extension behind the OSM tee is rotated in steps of up to 55 degrees. This gives a gentle
   dogleg at the OSM tee point, and `pathPoints` includes the bend. Lengths are measured along that path. Fairways run from
   a carry of about 25% of the hole length (at least 30 m past the forward tee) to the green. They are 31–38 m wide in the
   landing zone and narrow to about 25 m at the green. The centre line sways and each edge wanders on its own. Holes listed
   in `HOLE_TWEAKS` get a waist or a rough gap with cross bunkers. Bunkers (3–12 per hole) are placed greenside, at the
   220–260 yd drive zone from the back tee, as cross bunkers, as par-5 lay-up bunkers, and sometimes as a pot short of the
   green.
2. **Surface raster** (`terrain-core.js`). Features are painted onto a 1 m `Uint8` grid over the course box
   (1920 x 1248 m) in priority order: bunker > green > fringe > tee > fairway > first cut. A 2 m chamfer distance from the
   "protected" corridors (fairway, green, tee and line of play) then classifies everything else: beach and sea from the
   coast field, the village east of `villageE`, OOB more than about 165 m from any corridor, marram dunes within about
   160 m of the shore, and otherwise gorse, fescue (deep rough) or rough.
3. **Height** `F(x,z)` = DEM base + rumples. The rumples are low and gentle on mown ground and larger in the wild,
   with big marram dunes near the shore and occasional hollows. Tee boxes are then flattened (raised 0.45 m, 3.2 m
   bevel). Greens are blended to a plane, at most 2.1% slope, with 2–3 gentle Gaussian contours and about a 10 m apron
   blend. Pot bunkers are dug last: 1.0–1.5 m deep, with a steep revetted face on the green side, a gentle entry at the
   back and a turf collar. The "calm" field (blurred mown fraction) chooses between the gentle and the wild rumples.
4. **Grids and meshes**. A coarse grid (2/3/4 m for high/medium/low) covers the course box. Greens (with their
   greenside bunkers), other bunkers and tees get fine patches (0.5–1.5 m) aligned to a common lattice. Coarse vertices
   whose neighbourhood lies inside a patch are lowered by 2.5 m, and patches render with polygonOffset, so the fine
   surface is always the one you see. A 48 m far mesh and skirts fill the rest. `heightAt` interpolates exactly the same
   grids with the same triangle split as the meshes. Green mismatch is 0.0 cm (measured against the analytic `F`).
5. **Shading**. The surface raster is uploaded as an RGBA texture (mow level, sand, wildness, stripe direction). The
   fragment shader colours fairway stripes, green bands, fringe, first cut, rough, fescue, dune, gorse ground, bunker sand
   with revetted turf bands on steep faces, and dry and wet beach. Lookups are jittered so the 1 m texels read as ragged
   grass edges. Close-up grain is added within 90 m of the camera. Far land uses farmland patchwork.

## Tuning
- Colours: `PALETTE` in `terrain-mesh.js`. Sky and fog colours: `ATMOS` in `environment.js`. Lights: `makeLights`.
- Fairway widths and carry: the `w` profile in `course-layout.js`, pass 2.
- Bunkers: `placeBunkers` (counts, sizes `mk()`, depth). Bunker profile: `bunkerEval` in `features.js`.
- Green contour strength: the `bumps` amplitude in the layout (0.10–0.22 m). The slope cap is `maxSlope` (0.021).
- Rough classes and gorse amount: `baseClass` in `course-world.js` (gorse threshold `g > 0.3`, deep rough `dp > 34`).
- Coastline, village line, clubhouse spot and out-of-bounds distance: `COURSE_ENV` in `terrain-base.js`.
- Quality: `QUALITY_STEPS` in `world-assembly.js`. Gorse and tuft counts are in `props.js`.

## Weather
`world.setWeather('sunny'|'overcast'|'blustery', { instant? })` blends over about 2 s; `world.weather` returns the current
kind. An object with `.kind` also works, and so does gameplay's `LIGHTING` entry (the kind is inferred from `cloudCover` and
`cloudSpeed`). `buildCourseWorld(..., { weather })` sets it at build time. Each frame `world.update` drives the sky (cloud
cover, drift speed, the overcast deck, sun disc), the sun and hemisphere intensity and colour, the fog, the background, the sea
(chop, foam and white horses, water colour), cloud shadows on the ground, and the flag and grass motion. Presets are in
`weather.js`. Because the world rewrites its light intensities every frame, outside scaling of them has no effect.

## Level of detail
- **Coarse terrain:** each 240 m chunk is a `THREE.LOD` at full, half and quarter resolution. The switch distances are low
  0/170/420 m, medium 0/240/600 m and high 0/320/820 m. Every level has an edge skirt, so there are no cracks.
- **Fine patches:** each hole's patches switch to about 1.5 m spacing beyond 130, 190 or 260 m (low, medium, high).
- **Gorse:** bushes within 110 m (medium) or 160 m (high) of the camera use the 80-triangle mesh; the rest use 20 triangles.
  Low uses 20 triangles everywhere. The split is re-sorted every 12 m of camera movement.
- **What it means for physics:** `heightAt` always returns the full-resolution surface. Far LOD levels can differ from it
  by a few tens of centimetres, but only at a distance, never around the camera.

## Look ("stark landscape" pass)
- **Light:** low south-westerly sun (about 20 degrees), warm key light, cool sky fill. The terrain shader adds backlit rim glow
  on unmown grass and aerial haze (`haze`/`hazeAmt` per weather). On medium and high the terrain casts shadows too, so dunes
  and rumples throw long shadows near the camera.
- **Ground:** the terrain shader has these details, all generated in the shader:
  - micro-relief normals on swales, ripples, tussocks and sand ripples
  - straw mottling, heather, marram blowouts and travelling wind sheen
  - mowing stripes that change with view direction
  - dry patches, divots and close-up turf grain
  - darker bunker lips, layered revetted sod faces, and wet sand near the waterline
  - drifting cloud shadows
- **Second pass (foreground, palette, relief):**
  - **Close-range turf (0–45 m):** blade grain at three scales, crisp blade speckle (faded before it aliases), hue jitter,
    clover patches, micro-hollows, sheen along the cut and blade-scale normals. Greens are finer and smoother. Tees get
    divots and sandy divot-mix patches. Short tufts sit along the fairway edges on medium/high.
  - **Dry-links palette:** olive/khaki fairways, golden-tan fescue, bleached straw, grey-green marram, dark gorse; only
    the greens are rich green. The `ground`/`groundSat` weather keys tint the land: overcast is greyer, blustery cooler.
  - **Relief:**
    - Fairway humps are about 1.5x larger. The rumple term alone stays at or under 8% slope; greens are unchanged.
    - The rough is about 1.6x bolder, and dunes have sharp ridged crests up to about 6.5 m above the base land.
  - **Light:** sun at about 30 degrees, above the default behind-ball frame. Less sky fill, and extra falloff on slopes
    facing away from the sun, so humps read on low too.
- **Vegetation:**
  - Near-camera fescue/marram tufts on every quality: low 1.1k, medium 4.8k, high 9k. Gusts travel downwind through them,
    and the blades brighten as a gust bends them.
  - Wildflowers in drifts: trefoil, daisy, harebell, heather, and thrift/ragwort on dunes. Low 260, medium 1.4k, high 2.8k.
  - Gorse has denser bloom.
- **Coast:**
  - instanced rocks and skerries clustered along the shoreline (low 140, medium 520, high 950)
  - a generic lighthouse islet about 2 km out (`COURSE_ENV.islet`)
  - three layers of hills across the Firth
  - gulls cross the sky every 75 s
- **Sky:** high cirrus streaks and self-shadowed cumulus with sun-lit rims. Each weather preset sets its own
  `cirrus`/`cumulus` amounts.
- **Post (medium/high):** call `world.render(renderer, camera)` (or `(renderer, scene, camera)`) instead of `renderer.render`.
  - It renders into an MSAA HalfFloat target. Medium uses 2x samples when the pixel ratio is above 1.5.
  - High adds a half-resolution bloom.
  - Then comes a grade (log contrast, saturation, split tone, vignette) driven by the weather, then the usual ACES tone
    mapping and sRGB output.
  - On low, or if anything throws, it is a plain `renderer.render`.
  - It resizes itself from `renderer.getSize()` and the pixel ratio.
  - If you read `renderer.info` with post on, set `renderer.info.autoReset = false` and reset it before each frame.

## Numbers (headless Chromium with SwiftShader software GL, so GPU frame times are not meaningful)
- **Generation:** high about 2.0 s, medium about 2.3 s, low about 1.9 s. Practice range 0.45 s, putting green 0.3 s.
- **Queries:** `heightAt` and `surfaceAt` each take about 20–25 ns per call.
- **Triangles drawn in the behind-the-ball view** (holes 1, 7, 18, 18 approach, 12, 5):

  | Quality | Triangles drawn | Draw calls |
  |---|---|---|
  | Low | 0.19–0.34 M | 29–72 |
  | Medium | 0.63–0.85 M | 48–89 |
  | High | 1.0–1.67 M | 62–104 |

  Before the "stark landscape" pass these were 0.18–0.30, 0.34–0.51 and 0.50–0.90 M. On medium, about 1.7x of that is near
  grass and flowers plus terrain shadow casting. Before the LOD work they were about 0.5, 1.6 and 2.8 M.
- **Sanity snippet** (all 18 holes, every quality level): every tee set is on `tee`, the pin is on `green`, and every length
  matches the scorecard to within 0.5 yd. Average green slope is 1.3–3.1%, height steps are at most 1.5 cm per 25 cm, and the
  mesh matches the analytic height to within 0.1 cm.

## 7th tee (Queen's Head)
In `HOLE_TWEAKS`, hole 7 has `openView` and `teeRaise: 1.0`. The tee box is raised 1 m. The layout lowers the crest in front
of the tee along the line of sight to the green, by up to 7.5 m with soft sides (30 m flat, 50 m falloff). The hole now runs
downhill all the way, 63 m down to 41 m, so the fairway shows below the tee and the Firth fills the horizon to the north-west.

## Known limits
- The DEM is smooth (about 25 m source). Hills are real, but the micro-contour is procedural. The north of the DEM
  holds no-data blocks, so the coastline is a hand-drawn polyline in `COURSE_ENV`, not the 1 m contour.
- The hole routing uses only the OSM end points. A few championship tees (holes 10 and 12) sit out in the dunes, with
  a corridor of rough cut through to them.
- Pot bunker faces are steep but not vertical (about 60 degrees), so that a heightfield can represent them. On low
  quality the green patches are 1 m, which gives greenside bunker faces a slightly soft edge.
- The putting green world's `tees` are start positions on the green, so their surface is `green`, not `tee`.
- `isPenalty(SURF.GORSE)` is false. The gameplay layer decides between "lost" and "play it". `dropPointFor` handles
  gorse, sea, beach and OOB.

## Courses
- **Gullane No. 1 and No. 2** share `terrain-base.js` land (`COURSE_ENV`).
- No. 2 uses a larger inner area, reaching n -1200 and e -2160.
- On No. 2 the village stops at n -340, so No. 2's 1st tee and 18th green are clear.
- On No. 2, No. 1's hole lines count as club land: unmown rough strips, not out of bounds (`COURSE_STYLE.neighbour` in
  `course-world.js`).
- No. 2's Park-style bunkering is sparser: `bunkerDensity` 0.65 gives 2–6 pot bunkers per hole. The thinning uses its own
  RNG, so No. 1 is unchanged.
- Tee sets come from the course: `world.teeSets`. Each hole has `backTee`, the longest set.
- Dev page: `?course=gullane-2`.

## Launch corridors
- In front of every tee, for each set and along that set's `teeYaws` aim, `heightF` lowers the ground so it rises at most
  8% over the first 35 m; after that the limit relaxes. It only ever lowers ground, and blends out over 12 m sideways.
- A tee box standing in another tee's line, such as forward tees stacked up a slope, is lowered to that line.
- The sanity snippet checks the ground ahead of every tee and flags any rise above 12% within 40 m.

## Art direction pass (sky, sea, light, vegetation, buildings)
The style note is `src/world/ART-DIRECTION.md`. What it added:
- **Time of day.** `world.setTimeOfDay('morning'|'afternoon'|'evening', { instant })` moves the sun and re-tints the sky,
  light, fog, sea, clouds and grade. It blends over about 2 s; `world.timeOfDay` returns the current name and
  `buildCourseWorld(..., { timeOfDay })` sets it at build time. Afternoon (the default) is a south-westerly sun at
  26 degrees. Evening is a 7.5 degree sun in the west-north-west over the Firth, with a long glitter path. Morning is cool
  and silvery, with the sun low in the east-south-east. It works with every weather.
- **Sky** (`environment.js`): the gradient falls off per colour channel (red first), so warm horizons blend into blue
  without going purple. It also has a Mie halo with an aureole and a small HDR disc, cumulus banks along the horizon,
  cirrus, and domain-warped cumulus with self-shadowing toward the sun, grey bases and silver edges. When the sun is low
  the clouds take its colour. Blustery tears the clouds into fast, ragged fragments; overcast is a rolled stratocumulus
  deck with lighter breaks. Low uses a cheaper cloud path (`SKY_LQ`, 4 octaves, no extra light sample).
- **Sea:** open-water swell and wind chop, plus shore-parallel rollers whose phase follows the coast distance, so the
  lines roll in toward the beach. It also has breaking crests with lacy foam behind them, a swash edge that comes and
  goes, a thin water film over wet sand, and depth colour from turquoise to teal to deep slate. Reflection and Fresnel
  use a calmer normal than the sun glitter (no marbling), the glitter widens with distance, and cloud shadows cross the
  water.
- **Light and AO:** `attachAO()` (in `terrain-mesh.js`) bakes a multi-scale cavity texture from `heightAt` (2.5, 8 and
  22 m scales; 1 m texels on high, 1.5 m on medium, 2 m on low). It takes about 70 to 240 ms. The terrain shader uses it
  to occlude sky light in hollows, bunkers and dune valleys, to brighten crests, and to colour the land: hollows stay
  greener, crests bleach to straw. Shadow-side sky light is tinted blue-violet (`shadowTint` per weather), sunlit sand
  bounces warm light into bunker shadows, wet sand has a sun specular, and morning dew glints on mown grass.
- **Land:** farmland fields (barley, stubble, pasture, with drill rows) on the out-of-bounds land, on the same
  190 x 140 m grid as the field dykes. The village ground is lawns, vegetable plots and gravel yards. The gust sheen
  through the long grass is stronger in wind.
- **Vegetation:** near-camera tufts use two rings. Within 9, 13 or 16 m (low, medium, high) the blades are curved and
  tapered, with 3 triangles each; further out each blade is one triangle. Each class has its own tint: greener first
  cut, golden fescue, silver marram. Gorse bushes are clusters of 2 or 3 spiky lumps. Their shader adds dark pockets and
  speckled yellow flowers, and the amount of bloom varies from bush to bush.
- **Buildings** (`buildings.js`): a sandstone clubhouse with crow-stepped gables, dormers, chimney stacks with pots, a
  lounge, a harled wing, a flagpole with a saltire, a lawn dyke and a starter's hut. The village has harled houses,
  terraced pantile cottages, stone villas, trees and a kirk with a pyramid-capped tower, a yard wall and gravestones.
  Dry-stone dykes run along the village edge, and field dykes cross the farmland (not on low). Everything uses one
  material: `aMat` picks rubble, ashlar, harl, slate, pantile, wood, glass or leaves, and patterns fade before they can
  alias.
- **Post (medium/high):** one final pass does the grade, split tone, vignette, sun glow and faint lens ghosts, ACES
  tone mapping, sRGB output and dither. The sun glow appears only while the sun disc is actually visible, which is
  tested by sampling the HDR frame. It respects `renderer.toneMappingExposure`. Grade and bloom come from the weather
  (`grade` key) and the time of day.

## Drawing cost
- **Ground shader cost**: it is most of the frame on phones. `makeNoiseGradientTexture` bakes the noise slopes (one fetch instead of
  four in `nGrad`), low quality compiles with `TERRAIN_LQ` (no finest blade layer), and `DRAW_ORDER` draws everything standing on the
  ground first, then patches, coarse ground, sea and sky, so hidden pixels are not shaded. Keep new opaque props at renderOrder 0.
- **Gorse** is split into 170 m cells that are culled separately; cells beyond 200 to 600 m (by quality) use a 40-triangle bush.
