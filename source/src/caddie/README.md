# Caddie (Hamish) and audio

Owner: CADDIE & AUDIO. Files: `caddie.js`, `hole-notes.js`, `portrait.js` here, plus `src/audio/audio.js`.
Dev page: `npx vite --port 5173`, then open `http://localhost:5173/dev/caddie-audio.html`.

## Caddie

```js
import { createCaddie, CADDIE_NAME } from './caddie/caddie.js';
const caddie = createCaddie({ rng });           // rng optional, () => [0,1)
const { text, mood } = caddie.shotReaction({ result, club, lieAfter, distanceToPinYds, strokeNumber, par });
```
Every method returns `{ text, mood }`. `text` is at most 140 characters, so it fits one phone speech bubble.
`mood` is one of `neutral | happy | delighted | thinking | wince | laughing`. Pass it to `getPortrait(mood)`.
Lines come from large pools and avoid repeats. Each pool remembers its recent picks, and a global memory
holds the last 40 sentences.

| method | notes |
|---|---|
| `holeIntro({ hole, teeSet, wind, weather, playerName, holeYards })` | `text` = header + a hole note. Also returns **`lines`**: `[text, another note, wind read]` for a multi-bubble intro. If `hole.teeYaw` is present, the wind read is relative to the tee shot. |
| `clubAdvice({ club, distanceYds, playsLikeYds, lie, wind, elevationDeltaM, hazardsAhead })` | Optional extras: `relativeAngle` (wind.dir minus shot yaw; without it there is no aim-off or wind reason), `mode` (`'relaxed'` scales aim-off by 0.4 to match physics), `isTeeShot`, `playerName`. `hazardsAhead`: an array of SURF strings, or `{ type: SURF, distanceYds }`. Hazards beyond the shot's range are ignored. The reason it gives (wind or elevation) always agrees with the plays-like number. |
| `windRead({ wind, relativeAngle })` | `relativeAngle` 0 = straight downwind. A positive angle means the wind blows toward the right, which reads as "off the left", so aim left. Without an angle it describes the compass direction. |
| `greenRead({ breakDir, breakAmount, uphill, distanceM })` | **`breakDir` = the way the ball will curl.** So `'left'` gives "borrow N cups on the right". The cup count scales with `breakAmount` and length. Distances are in feet. |
| `shotReaction({ result, club, lieAfter, distanceToPinYds, strokeNumber, par })` | Optional: **`puttNumber`** (1 = first putt on the hole; a miss on putt 2 or later gets the gentle three-putt lines), `playerName`, `startSurface`. It picks from ace, holed out from off the green, long putt holed, putt made, tap-in, putt missed, sea, beach, out of bounds, gorse, pot bunker, deep rough or dune, mishit (total under 45% of `club.carryYds`, not wedges), rough, path, close to pin (3.5 yds or less), fringe, green (says "birdie chance" only when it's true), great drive (255+ yds or 25+ past carry), fairway drive, fairway. |
| `holeOutReaction({ strokes, par, playerName })` | Covers ace, albatross, eagle, birdie, par, bogey, double, and worse. All gentle. |
| `roundSummary({ totalStrokes, par, stats })` | `stats` fields are all optional: `{ putts, fairwaysHit, fairwaysPossible, gir, birdies, penalties, holes, playerName }`. |

Also exported: `windWords(relativeAngle)`, `windFromCompass(dir)`, `clubName(club)`, `MOODS`.
`club` can be a BAG entry or an id string (`'DR'`, `'7I'` or `'7i'`, `'PW'`, `'PT'`, ...).

## Personality (2026-11-29)
All of this is optional context. Without it, every call behaves as before.
- **Course-aware hole lines.**
  - `holeIntro` takes `courseId` (`'gullane-1'` by default, or `'gullane-2'`).
  - `clubAdvice`, `greenRead` and `shotReaction` take `holeNumber` and `courseId`, and about 1 call in 4 adds a hole-specific line (tee strategy, approach, green, yarn).
  - Hole lines aren't repeated within a round.
  - "Usual wind" lines (prevailing south-westerly vs the hole's bearing) are only used when today's wind really is roughly from the south-west.
- **Round awareness.** `holeIntro` takes `roundHoleIndex`, `roundLength` and `recent`. Hamish adds one personality line where it fits, in this order of priority:
  1. a round milestone: first tee, the turn, the last three holes, the last hole;
  2. streak encouragement;
  3. a running joke;
  4. weather banter (dreich, blustery...).
- **Streaks.** `holeOutReaction({ ..., recent })` takes the previous holes' scores to par, oldest first. Without it, Hamish remembers this round's hole-outs per `playerName`.
- **Running jokes**, each used sparingly, each step once per round, a few holes apart:
  - his cheese and pickle "piece", with the gulls eyeing it;
  - his wee dog Bramble;
  - the gulls;
  - his slowly softening opinion of the 4-hybrid.
- **Colin.** When `playerName` is Colin, some greetings, first-tee lines, celebrations, personal bests and summaries are Colin-specific. Any name works.
- **New methods:** `personalBest({ kind, value, playerName, previous, holeNumber })`, `greeting({ playerName, timeOfDay, lastRound })`, `firstTimeTip(event)`, `resetRound()`.
- **Pools** live in `personality.js`.

## Hole notes
- `holeNotesFor(courseId, holeNumber, category?)` reads the notes. Categories: `tee`, `wind`, `colour`, `approach`, `green`, `story`.
- Gullane No. 1 has 119 lines (5–8 per hole). Gullane No. 2 has 63 lines (3–4 per hole). Every line is 88 characters or fewer.
- Wind lines come from the tee-to-green bearing in the course data against Gullane's prevailing south-westerly.
- Facts are true or framed as yarns.
- Legacy `getHoleNotes(n)`, `getHoleNote(n, rng)` and `GULLANE1_NOTES` still work. They return the tee lines.

## Tutorial (`tutorial.js`)
- `TUTORIAL_STEPS` is an ordered array of `{ id, mood, text, action, hint? }`.
  - `action` (what the game waits for): `tap | aim | club | swing | putt | map | camera | scorecard`.
  - `hint` (the control to highlight): `aim | clubs | swing | wind | lie | puttLine | map | camera | scorecard | mode`.
- `FIRST_TIME_TIPS` is keyed by event: `teeShot, fairway, rough, deepRough, bunker, gorse, penalty, green, putt, threePutt, wind, birdie, map`.
  - Use `caddie.firstTimeTip(event)` to get each tip once per caddie instance.

## Portrait
- `caddiePortraitSVG(mood)` returns a standalone SVG string with a 120×120 viewBox. Pattern ids are unique per call, so it is safe to inline several.
- `getPortrait(mood)` returns an `<img src>`: either a PNG override or a cached SVG data URL.
- `setPortraitImages({ neutral: 'art/caddie-neutral.png', ... })` sets the PNG overrides.
- `tryLoadPortraitPNGs('./art/')` probes for `caddie-<mood>.png` and uses each one that loads. It is silent when a file is missing.

## Spoken voice (`voice.js`, `voice-script.js`)
- `voice.say(text)` speaks a caddie line and returns how many milliseconds he needs (0 = nothing will be heard). The HUD calls it for every bubble
  and keeps the bubble up until he has finished. A new line waits for him to finish the phrase he is on and drops the rest.
- Turned off by Settings > "Hamish speaks", and by Sound. The rest of the audio dips while he talks (`audio.duck`).
- Every phrase is recorded in advance in `voice/hamish.voice` (see `tools/voice/README.md`). **If you change, add or remove a line that Hamish says,
  its phrase has no recording and he skips it** until it is recorded. The bubble still shows it.
- `node src/caddie/voice.test.js` runs hundreds of thousands of random lines and fails if one of them isn't on the recording list.

## Lore (`lore.js`)
- `LINKS_LORE` (loading tips) and `PAUSE_LINES` (pause menu) are text only, picked from the drafts in `/grok-bank/`.
- Used from the drafts: loading lore, pause lines, score quips. Not used: the hole intros (made-up hole names and wrong facts), clubhouse and
  shop chatter (the game has neither), and any history that couldn't be confirmed.

## Audio (`src/audio/audio.js`)
```js
import { audio } from './audio/audio.js';
button.addEventListener('pointerdown', () => audio.init());   // first gesture (iOS unlock); safe to call again
audio.setAmbience({ windSpeed: 6, nearSea: 0.7, weather: 'overcast' });
audio.play('strike_driver', { power: 0.95 });   // opts: power 0..1, volume 0..1, pan -1..1
audio.play('strike', { club });                 // convenience: picks driver/iron/wedge/putt sound from the club id
```
- All sounds are procedural: noise buffers are made once per context, and there is no ScriptProcessor.
- The ambience scheduler runs on a 1-second timer. It handles wind gusts, sea swells, gulls and skylarks.
- The context is suspended while muted or while the tab is hidden, to save CPU.
- `init()` creates the context, plays a silent buffer, and installs one-time gesture listeners that resume a suspended context.
- Without WebAudio every call is a no-op and nothing throws. `init()` returns `false` in that case.
- `play()` calls made before `init()` are ignored.
- Sound names: `swing, strike_driver, strike_iron, strike_wedge, strike_putt, mishit, land_fairway, land_green, bunker, splash, cup, flag_hit, applause_soft, ui_click, ui_tick`.
- Offline and test helpers: `synth(name, ctx, dest, t, opts)`, `renderSound(name, opts)`, `renderAmbience(params, seconds)`, `bufferStats(buf)`, the `Ambience` class, `gullCall`, `skylark`, `strikeSoundFor(club)`.
- Suggested timing:
  - `swing` about 0.25 s before the strike.
  - `land_*`, `bunker` and `splash` on the matching `result.events`.
  - `cup` on `holed`.
  - `applause_soft` after birdies or better, or on the 18th green.
  - Pass `power` scaled by landing speed so short chips land softly.
