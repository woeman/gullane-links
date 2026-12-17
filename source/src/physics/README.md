# Ball physics (`src/physics/`)

| File | What |
|---|---|
| `clubs.js` | `BAG` (14 clubs), `suggestClub`, `playsLike`, plus helpers `clubById`, `lieEffect`, `lieDistanceFactor`, `LIE_CARRY` |
| `ball.js` | `simulateShot`, `simulatePutt`, `previewPutt`, `puttPowerFor`, `previewShotLanding`, plus `powerToSpeedFactor`, `effectiveAccuracy`, `BALL_R`, `CUP_R`, `DEFAULT_MAX_PUTT_M` |
| `surf.js` | a local copy of the `SURF` string constants, so physics runs in Node without `src/world/` (the strings are the contract) |
| `test-world.js` | `makeTestWorld({ slope, heightFn, surfaces, defaultSurface, green, pin })`: an analytic world with the contract query API |
| `physics.test.js` | `node src/physics/physics.test.js` from the app root prints the tables below and runs 50 checks. It exits non-zero on failure |
| `tune.js` | `node src/physics/tune.js` recalibrates ball speeds to target carries and regenerates the `LIE_CARRY` table |

## The bag: why these 14

The contract names 14 clubs: Dr, 3W, 5W, 4H, 5i–9i, PW, GW (52°), SW (56°), LW (60°) and the putter. That is already
the legal 14, so nothing had to be dropped. **There is no 3 or 4 iron.** A 12-handicapper hits a 4-hybrid higher and
straighter than a long iron, and the 5-wood covers the 190–200 yd gap. Both are the usual choice for this player.
I kept the **lob wedge** because links golf asks for touch around the greens: pot-bunker faces, and high pitches
over humps where the ball must stop quickly. The gap wedge keeps the steps between full wedge shots even
(118 / 102 / 86 / 68).

Each club has `loft`, `launchDeg`, `spinRpm` (amateur Trackman-ish numbers), `ballSpeedMps` and `kind`. `ballSpeedMps` is
calibrated so the model's carry matches `carryYds`. `totalYds` is the measured still-air total on a firm links fairway.

| Club | Loft | Launch | Spin rpm | Ball speed | Carry | Total (firm links) | Apex | Descent |
|---|---|---|---|---|---|---|---|---|
| Driver | 10.5 | 13.0 | 2800 | 58.4 m/s (131 mph) | 230 | 262 | 36 yd | 40° |
| 3 Wood | 15 | 11.5 | 3600 | 54.4 (122) | 210 | 238 | 33 | 41° |
| 5 Wood | 18 | 12.5 | 4200 | 52.2 (117) | 196 | 219 | 34 | 42° |
| 4 Hybrid | 22 | 13.5 | 4600 | 50.1 (112) | 184 | 204 | 33 | 43° |
| 5 Iron | 26 | 13.5 | 5100 | 48.0 (107) | 172 | 192 | 29 | 42° |
| 6 Iron | 29.5 | 15.0 | 5700 | 46.6 (104) | 162 | 179 | 29 | 42° |
| 7 Iron | 33 | 16.8 | 6400 | 45.1 (101) | 152 | 166 | 28 | 43° |
| 8 Iron | 37 | 18.8 | 7100 | 43.4 (97) | 141 | 152 | 27 | 44° |
| 9 Iron | 41 | 21.0 | 7800 | 41.5 (93) | 130 | 138 | 26 | 45° |
| PW | 45 | 24.0 | 8400 | 39.4 (88) | 118 | 123 | 25 | 46° |
| GW | 52 | 27.5 | 9000 | 36.2 (81) | 102 | 105 | 23 | 47° |
| SW | 56 | 30.5 | 9300 | 32.6 (73) | 86 | 88 | 20 | 47° |
| LW | 60 | 34.0 | 9500 | 28.3 (63) | 68 | 69 | 17 | 48° |

## Test table (yards, carry/total, pro, pure strike, full power, flat firm fairway)

```
club | still c/t      | head 5m/s c/t  | tail 5m/s c/t  | cross 5m/s c/t drift | rough c/t      | bunker c/t     | relaxed: head c/t  rough c/t  bunker c/t
DR   | 230.0/ 261.5 | 209.7/ 219.9 | 243.4/ 302.9 | 230.5/ 262.5   22.3R | 186.0/ 240.0 |  18.4/  56.7 |  222.7/ 244.2  212.7/ 253.0  123.8/ 188.0
3W   | 210.0/ 238.2 | 190.8/ 198.3 | 220.5/ 276.4 | 210.5/ 239.1   20.7R | 173.6/ 220.9 |  13.6/  48.1 |  203.4/ 221.8  196.4/ 232.5  111.1/ 170.6
5W   | 196.0/ 219.1 | 176.7/ 180.8 | 206.0/ 254.1 | 196.4/ 219.9   19.4R | 166.9/ 207.1 |  13.8/  45.1 |  189.4/ 203.4  184.9/ 215.2  107.3/ 157.9
4H   | 184.0/ 204.1 | 165.7/ 168.6 | 192.6/ 238.0 | 184.4/ 204.8   17.9R | 165.9/ 206.0 |  28.4/  68.7 |  177.8/ 190.1  178.0/ 206.5  116.5/ 161.0
5i   | 172.0/ 191.9 | 156.1/ 158.7 | 177.9/ 222.7 | 172.4/ 192.5   16.5R | 154.3/ 198.5 |  33.7/  78.4 |  166.9/ 178.9  167.0/ 196.4  112.9/ 155.2
6i   | 162.0/ 179.1 | 146.8/ 147.9 | 167.6/ 208.1 | 162.4/ 179.7   15.5R | 149.3/ 187.4 |  34.0/  75.0 |  157.1/ 166.8  157.8/ 183.2  107.0/ 144.9
7i   | 152.0/ 166.0 | 137.5/ 137.6 | 157.5/ 193.0 | 152.4/ 166.6   14.5R | 142.2/ 174.6 |  69.2/ 111.6 |  147.3/ 154.6  148.4/ 169.0  119.7/ 149.0
8i   | 141.0/ 152.2 | 127.7/ 127.5 | 146.4/ 176.8 | 141.4/ 152.8   13.4R | 132.8/ 160.8 |  65.9/ 102.9 |  136.7/ 141.9  137.9/ 155.4  111.3/ 135.3
9i   | 130.0/ 138.3 | 117.6/ 116.7 | 135.3/ 160.6 | 130.4/ 138.9   12.2R | 123.0/ 146.0 |  62.3/  93.8 |  126.0/ 129.1  127.3/ 141.7  102.9/ 122.7
PW   | 118.0/ 123.3 | 106.5/ 104.5 | 123.4/ 142.3 | 118.3/ 123.9   11.0R | 111.9/ 131.1 |  88.1/ 106.0 |  114.2/ 115.3  115.7/ 126.6  105.7/ 116.4
GW   | 102.0/ 104.9 |  92.2/  89.1 | 106.8/ 120.6 | 102.3/ 105.3    9.3R |  96.5/ 111.9 |  75.9/  89.2 |   98.8/  98.8   99.9/ 107.7   91.1/  98.4
SW   |  86.0/  87.6 |  78.5/  75.1 |  89.8/ 100.2 |  86.3/  88.0    7.5R |  80.6/  93.6 |  69.5/  77.0 |   83.5/  83.6   83.9/  89.9   78.8/  83.0
LW   |  68.0/  68.6 |  62.8/  59.2 |  70.7/  77.6 |  68.3/  68.9    5.6R |  62.9/  73.0 |  54.1/  59.0 |   66.3/  65.8   65.9/  70.1   61.9/  64.1
```
The bunker column shows a full swing landing on the fairway. A ball that *lands in* a bunker stops dead (0.0 yd roll).

Lateral yards at rest, + = right. Pro has seeded dispersion and relaxed has none:
```
acc:   -1.0          -0.5          -0.2          0.0          +0.2         +0.5         +1.0
DR  -104.6/-46.2  -62.8/-25.7  -31.2/-10.9  14.6/0.0  28.1/10.9  59.1/25.7  94.9/46.2   (pro/relaxed)
7i   -56.8/-20.8  -35.2/-11.5  -16.3/ -4.9  -2.0/0.0   7.0/ 4.9  16.6/11.5  43.5/20.8
PW   -29.4/-12.6  -16.9/ -6.9   -8.0/ -2.9  -4.6/0.0   3.4/ 2.9  12.1/ 6.9  29.6/12.6
```
Power curve (carry): `DR 0.2:36 0.4:84 0.6:140 0.8:190 1.0:230 1.05:237`, `SW 0.2:17 0.4:34 0.6:52 0.8:70 1.0:86`.
Carry is close to linear in power.

Roll after landing on a receptive green (pro): 7i +7.8 yd, PW +0.6, SW −1.2 (spins back), LW −2.5. In relaxed mode the
ball checks but never zips back far (SW −0.6). A flier from the rough releases (PW +13).

Timing in Node: driver shot 0.38 ms, 7i over bumpy ground 0.37 ms, 25 m putt 0.29 ms, `puttPowerFor` 0.9 ms. Each of
those is a full simulation, and the budget is 5 ms.

## Model

**Flight.** The integrator is Heun (RK2) at a fixed dt of 1/240 s. Output frames are taken every 4th step (60 fps).
- Drag `a = K·CD·|v_rel|·v_rel` with `K = ½ρA/m` (ρ 1.225, d 42.67 mm, m 45.93 g). `CD = 0.215 + 0.22·S`, where
  `S = rω/|v_rel|` is the spin factor (CD is about 0.24 for a driver).
- Magnus lift `a = K·CL·|v_rel|²` along `axis × v_rel`. `CL = LIFT_K·(1.99S − 3.25S²)` (Bearman–Harvey style fit, capped
  at S = 0.3) with `LIFT_K = 1.35`. The scale was tuned so that apex and descent angles match amateur launch-monitor data.
- Spin decays as `exp(−t/25 s)`. The spin axis is fixed in space. Pure backspin uses the shot's right vector, and
  accuracy tilts the axis (the tilt is what makes the curve).
- Wind is relative airspeed. The wind vector is `speed·(sin dir, 0, −cos dir)` (dir is where it blows TO) times a log
  profile `ln((h+z0)/z0)/ln((10+z0)/z0)`. The profile uses z0 = 3 cm and clamps to [0.3, 1.0], so the displayed wind is
  the 10 m wind and a high shot meets more of it than a low one. `world.windExposureAt(start)` multiplies it when the
  world provides one. Relaxed mode scales wind by 0.4.

**Accuracy** (−1..1, + = push/slice right):
- Pro: start-line offset `acc·3.5°` (woods and hybrids 4.5°) plus spin-axis tilt `acc·22°` (woods 28°).
- Pro also adds seeded Gaussian dispersion, so the same inputs always give the same result: speed σ 1.2%, launch σ 0.6°,
  spin σ 6%, tilt σ 2°, start line σ 0.8°.
- Relaxed: `a' = h − 0.35·h·|h|` with `h = a/2`, so 1.0 becomes 0.41. There is no dispersion.
- `spinControl` (pro only): `back` scales spin by up to ±35%, and `side` adds ±10° of axis tilt for a deliberate
  fade (+) or draw (−).

**Power.** `speedFactor = 0.18 + 0.82·p^0.78` up to p = 1, and +2.5% at 1.05. A partial swing launches up to 2° lower and
carries a little less spin.

**Lie** (`lieEffect` in clubs.js) multiplies speed and spin and shifts launch. Pro takes the full effect, relaxed 45% of it.
| lie | pro effect | resulting carry vs clean |
|---|---|---|
| rough / oob | speed 0.88–0.91, spin 0.6–0.8 (fliers) | irons −5–8%, woods −15–19% |
| deep rough / dune | speed 0.58–0.76, spin 0.6, launch −1.5° | wedges −32%, irons −36–42%, woods ~−70% |
| bunker / beach | SW/LW 0.85, PW/GW 0.8, 7–9i 0.65, 5–6i 0.5, hybrid 0.45, woods 0.35 | SW −19%, 7i −54%, woods ~−93% |
| fairway | driver off the deck: speed 0.96, launch −2° | −5% for the driver only |
| gorse | 0.3 | relaxed only (pro: lost) |

`LIE_CARRY` in clubs.js is the measured carry ratio per club and lie. `suggestClub` uses it.

**Bounce.** This is Penner-style. The soft-turf crater tilts the effective normal back by
`θc = crater·15.4°·(v/18.6)·(impactAngle/44.4°)`. In that tilted frame:
- Restitution: `e = e0·(1 − 0.55·min(1, vn/20))`.
- Friction acts along the contact slip (velocity plus spin contact velocity) and is limited to `μ(1+e)vn`, or to what
  brings the contact to rolling (`2/7·slip`). Spin is updated as `Δ(ωR) = 2.5·Δv`.
- On greens a high-spin ball "bites" harder: the spin is scaled by up to 1.4 above 6000 rpm at landing. That is what
  makes wedges check or spin back while a 7i still releases.
- Spin-back speed is capped at 4 m/s in pro and 0.1 m/s in relaxed.
- When the normal speed out is below 0.9 m/s the ball switches to rolling.

**Rolling.**
- Gravity along the surface is `5/7·(G − (G·n)n)` for a rolling sphere. Greens and fringe scale it by 0.5 in relaxed.
- Rolling resistance is `roll·g·n_y`, plus a speed-proportional grass drag `drag·v` that makes fast run-out die off.
  Drag applies only to balls arriving from the air: pure putts feel stimp only.
- Static hold: below 0.3 m/s, friction ×1.6 off the green and ×1.05 on it.
- The ball stops when its speed is below 1.5 cm/s and the slope cannot move it.
- Velocity is re-projected onto the local surface each step.
- Hard cap at 25 s of simulated time. The worst case in 600 random shots and putts on very bumpy ground was 22 s.

| surface | e | μ | roll | drag | crater |
|---|---|---|---|---|---|
| tee | .40 | .50 | .090 | .50 | .60 |
| fairway (firm links) | .45 | .50 | .085 | .35 | .80 |
| path | .55 | .30 | .060 | .10 | .10 |
| fringe | .32 | .50 | .130 | .60 | .80 |
| green (stimp ~10) | .30 | .60 | .056 | .30 (shots only) | 1.10 (+bite) |
| rough / oob | .20 | .70 | .38 | 1.5 | .90 |
| deep rough | .08 | .90 | 1.4 | 4 | 1.2 |
| dune | .10 | .85 | 1.0 | 3 | 1.2 |
| bunker / beach | .04 | .95 | 3.0 | 6 | 2.0 (stops dead) |
| gorse / water | the ball stops where it touches down |

**Cup.**
- Radius 0.054 m, ×1.3 in relaxed.
- The ball drops if its centre passes within the radius with speed under `vmax·√(1−(d/R)²)`. `vmax` is 1.6 m/s pro and
  2.1 m/s relaxed.
- A faster ball crossing the hole loses 15% speed and may lip out (a deflection that grows with offset and with how
  close it was to dropping). `result.lipOut` reports it.
- An airborne ball touching down inside the cup is holed when its horizontal speed is under 4 m/s (pro) or 6 m/s
  (relaxed), so chip-ins and aces can happen.
- The flagstick is a 2.13 m pole of radius 12.7 mm. Hitting it on the way down kills most of the horizontal speed.

**Putting.** `v0 = √(2·0.056·g·maxPuttM·power)`, so on a flat green the distance is exactly `power·maxPuttM` (25 m by
default). `puttPowerFor` bisects (about 15 cheap simulations) for the power that finishes 0.4 m past the hole along the
straight line, with slope and surface included. It works from the fringe too.

## Notes for the gameplay engineer

- **Positions** in every result (frames, landing, rest, event `p`) are the **ball centre**: ground + `BALL_R` (0.02135 m).
  `start.y` is ignored, because the ground under `start.x/z` is used. You can pass `rest` straight back as the next
  `start`. When `holed`, rest is the pin position minus 6 cm (in the cup).
- **Pin for shots:** pass `holePos` (the current `hole.pin`) to `simulateShot` and `previewShotLanding` to enable
  chip-ins, aces and flagstick hits. Without it, physics tries `world.activePin`, then
  `world.holes[world.activeHoleIndex].pin`, then `world.pinFlag.position`.
- **Swing meter mapping:**
  - `power` = backswing fraction 0..1. Let a slight overswing reach 1.05 (+2.5% speed), but add extra accuracy error
    there yourself if you want a risk.
  - `accuracy` = sideways deviation of the forward stroke normalised to −1..1. Keep **|accuracy| ≤ 0.15 for a "good"
    swing**: that is a straight-ish shot, and in pro a 0.2 driver error is already 28 yds right. ±1 should mean a
    horrible miss.
  - Physics does the relaxed halving and compression itself, so pass the raw meter value.
- **Putts:** `power` 0..1 maps linearly to 0..25 m of flat-green roll. Use `puttPowerFor` for the default meter mark,
  and `previewPutt` for the relaxed line (points every ~50 ms). `simulateShot` with the putter delegates to `simulatePutt`.
- **Extra result fields** (additive):
  - `penalty`: `'water' | 'beach' | 'oob' | 'lost' | null`. `lost` means gorse in pro. In relaxed, a ball in gorse is
    playable from a gorse lie.
  - `lipOut`: boolean.
  - `duration`: seconds until rest.
  - Each event has a `surface`.
  - There is an extra event type `'flag'` (play the `flag_hit` sound).
  - `'tree'` is emitted when the ball goes into gorse, and `'sand'` when it touches a bunker or the beach.
- **Extra `suggestClub` inputs** (all optional): `windCrossMps`, `par`, `isTeeShot` (defaults to `lie === 'tee'`) and
  `hazardYds`. With `hazardYds` on a par 4/5 tee shot it returns the longest club whose typical total stays 8 yds short
  of the hazard; otherwise it returns the driver. It suggests the driver only from the tee. From bunker, beach, deep
  rough, dune or gorse it suggests 7i or shorter, and from rough 5W or shorter. It returns the putter on the green, and
  on the fringe within 22 yds.
- `playsLike` also accepts an optional `mode` (relaxed scales wind by 0.4).
