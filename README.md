# Gullane Links

A 3D browser golf game set on Gullane No. 1 and No. 2 (East Lothian, Scotland), with Hamish the caddie.

**Play it:** https://woeman.github.io/gullane-links/

Works on phone, tablet and desktop. No install needed.

## What's in this repo

| Path | What it is |
| --- | --- |
| `index.html` | The whole game, built into one file. This is what GitHub Pages serves. |
| `source/` | The source code (Vite + three.js). Edit this, then rebuild `index.html`. |
| `.nojekyll` | Tells GitHub Pages to serve files as they are. |

## Rebuilding the game

You need Node.js 18 or newer.

```sh
cd source
npm ci
npm run build          # writes source/dist/index.html
cp dist/index.html ../index.html
```

Then commit `index.html` and push to `main`. GitHub Pages updates within a minute or two.

To try changes locally: `cd source && npm run dev`, then open the address it prints.

## Adding art

Drop WebP or PNG pictures into `source/public/art/` (file names are listed in `source/src/game/README.md`) and rebuild. They are inlined into the single file.

## Notes

- `source/ARCHITECTURE.md` explains how the code is split (world, physics, caddie and audio, game and UI).
- Course outlines come from OpenStreetMap (via Overture Maps) and ground heights from the Scottish Government lidar survey; scorecard figures from public sources. The licences need the credits at the bottom of Settings, so keep them.
- Hamish's voice is pre-recorded in `source/voice/hamish.voice`. If you change any of his lines, run `node src/caddie/voice.test.js` and see `source/tools/voice/README.md`.
