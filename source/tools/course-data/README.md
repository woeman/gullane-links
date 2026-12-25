# Course data: where the real Gullane comes from

These scripts write `src/courses/gullane-height.js` and `src/courses/gullane-shapes.js`. The game never downloads
anything; run them only to refresh the course.

## Sources and licences
| what | source | licence |
|---|---|---|
| Greens, fairways, bunkers, tees, club boundary, roads, buildings | OpenStreetMap, taken from the Overture Maps release 2026-12-16.0 (public S3 bucket) | ODbL 1.0. Credit "© OpenStreetMap contributors"; `gullane-shapes.js` is a derived database under the same licence |
| Ground height, gorse and buckthorn, shoreline | LiDAR for Scotland Phase 1, 1 m DTM and DSM, tile NT48, flown 2011-12 | Open Government Licence v3. Credit "Crown copyright Scottish Government, SEPA and Scottish Water (2012)" |
| Pars, yards, stroke indices, hole names | published club scorecard | facts only |

The credit line is shown at the bottom of the Settings screen. Keep it there while this data is in the game.

## Steps
Run from an empty work folder outside the repository (about 300 MB of downloads). `T` is this folder.

```
pip install numpy scipy shapely pyproj rasterio pyarrow requests pillow
B=https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/phase-1
curl -o p1.tif    $B/dtm/27700/gridded/NT48_1M_DTM_PHASE1.tif
curl -o p1dsm.tif $B/dsm/27700/gridded/NT48_1M_DSM_PHASE1.tif
python $T/fetch_overture.py theme=base/type=land_use theme=base/type=land theme=base/type=water \
  theme=base/type=infrastructure theme=base/type=land_cover theme=transportation/type=segment theme=buildings/type=building
python $T/shapes.py    # shapes.pkl: which outline belongs to which hole, and the tee for each set
python $T/heights.py   # bake.npz: bunkers filled in, mown ground smoothed, plant height
python $T/bake.py      # writes the two files in src/courses
```

`shapes.py` to `bake.py` take about 30 seconds and give byte-identical files from the same inputs.
`check.py` compares the built game with the outlines. It reads `cls-gullane-1.json` and `cls-gullane-2.json`
(`{W, H, inner, b: base64 of world._data.cls}`), saved from the dev page.

## What is not exactly real
- **Estimated tees.** No tee is mapped near the card distance for: No. 1 hole 4 championship, hole 8 red, hole 18
  championship; No. 2 hole 14 white and yellow. They are placed by distance on the line of the hole.
- **Card distances.** Mapped tees stay where they are, so some differ from the card, by up to 11 yds (No. 1 hole 5
  championship: 461 measured, 450 on the card). Most are within 6 yds.
- **Bunkers.** 122 are mapped on No. 1; the club says 124. The survey is too coarse for revetted faces, so the game digs
  each pit from its outline, with a depth taken from the survey.
- **Greens eased.** Greens with an average slope above 3.4% are flattened to that, or putts would not stop at the
  game's green speed. No. 1: 2, 5, 6, 9, 13, 15, 16. No. 2: 2, 10, 13, 14, 15, 16. The direction of slope is kept.
- **Age.** The ground was surveyed in 2011-12 and the outlines are newer, so tees or bunkers rebuilt since then sit on
  the older ground shape.
