// Gullane No. 1, Gullane Golf Club, East Lothian, Scotland.
//
// Sources:
//  - Hole routing (tee and green end points of each hole's centre line, and hole names):
//    OpenStreetMap golf=hole ways 875640878..875640985 (© OpenStreetMap contributors, ODbL).
//  - Greens, fairways, bunkers and tees: mapped outlines in ./gullane-shapes.js (same source and licence).
//  - Pars, stroke indices (men's), names and yardages: the club's scorecard, https://gullane.intelligentgolf.co.uk/course_no_1
//  - Elevation: ./gullane-height.js (Scottish Government laser survey, Open Government Licence v3.0).
//
// Coordinates are LOCAL METRES from origin lat 56.036, lon -2.83: e = east, n = north.
// In the 3D world: x = e, z = -n, y = height above sea level.
// tee/green below are the OSM centre-line ends, kept as the starting point for tools/course-data; the world uses `shapes`.

import { GULLANE_HEIGHT } from './gullane-height.js';
import { GULLANE_1_SHAPES } from './gullane-shapes.js';

export const GULLANE_NO1 = {
  id: 'gullane-1',
  name: 'Gullane No. 1',
  club: 'Gullane Golf Club',
  location: 'Gullane, East Lothian, Scotland',
  origin: { lat: 56.036, lon: -2.83 },
  par: 71,
  heightmap: GULLANE_HEIGHT,
  seaLevel: 0,
  clubhouse: { e: -300, n: -280 }, // near the 1st tee / 18th green in Gullane village
  teeSets: ['championship', 'white', 'yellow', 'red'],
  ratings: { championship: { rating: 73.9, slope: 127, par: 71 }, white: { rating: 72.6, slope: 126, par: 71 }, yellow: { rating: 70.4, slope: 122, par: 71 }, red: { rating: 75.0, slope: 131, par: 74 } },
  holes: [
    { number: 1,  name: 'The First',      par: 4, si: 14, yards: { championship: 302, white: 302, yellow: 287, red: 280 }, tee: { e: -396,  n: -259 }, green: { e: -606,  n: -397 } },
    { number: 2,  name: 'Windygate',      par: 4, si: 4,  yards: { championship: 412, white: 390, yellow: 345, red: 340 }, tee: { e: -591,  n: -425 }, green: { e: -877,  n: -491 } },
    { number: 3,  name: 'Racecourse',     par: 5, si: 8,  yards: { championship: 523, white: 496, yellow: 479, red: 471 }, tee: { e: -873,  n: -524 }, green: { e: -1301, n: -469 } },
    { number: 4,  name: 'Island',         par: 3, si: 18, yards: { championship: 164, white: 144, yellow: 134, red: 127 }, tee: { e: -1314, n: -426 }, green: { e: -1366, n: -327 } },
    { number: 5,  name: "Murray's Hill",  par: 4, si: 1,  yards: { championship: 450, white: 450, yellow: 436, red: 420 }, tee: { e: -1331, n: -314 }, green: { e: -985,  n: -398 } },
    { number: 6,  name: 'Roundel',        par: 4, si: 16, yards: { championship: 337, white: 324, yellow: 299, red: 289 }, tee: { e: -950,  n: -408 }, green: { e: -970,  n: -155 } },
    { number: 7,  name: "Queen's Head",   par: 4, si: 10,  yards: { championship: 398, white: 398, yellow: 398, red: 392 }, tee: { e: -986,  n: -119 }, green: { e: -1292, n: -284 } },
    { number: 8,  name: "King's Chair",   par: 4, si: 6, yards: { championship: 471, white: 414, yellow: 398, red: 351 }, tee: { e: -1369, n: -269 }, green: { e: -1186, n: 32 } },
    { number: 9,  name: 'Corbie',         par: 3, si: 12, yards: { championship: 194, white: 175, yellow: 141, red: 134 }, tee: { e: -1203, n: 72 },   green: { e: -1352, n: 84 } },
    { number: 10, name: 'Thucket Knowe',  par: 4, si: 2,  yards: { championship: 466, white: 466, yellow: 434, red: 398 }, tee: { e: -1395, n: 78 },   green: { e: -1419, n: -303 } },
    { number: 11, name: "Maggie's Loup",  par: 4, si: 7,  yards: { championship: 471, white: 471, yellow: 427, red: 420 }, tee: { e: -1485, n: -274 }, green: { e: -1530, n: 87 } },
    { number: 12, name: 'The Valley',     par: 5, si: 11, yards: { championship: 480, white: 480, yellow: 423, red: 413 }, tee: { e: -1562, n: 97 },   green: { e: -1840, n: -129 } },
    { number: 13, name: 'Hole Across',    par: 3, si: 15, yards: { championship: 178, white: 170, yellow: 160, red: 135 }, tee: { e: -1894, n: -137 }, green: { e: -1763, n: -194 } },
    { number: 14, name: 'The Shelter',    par: 4, si: 3,  yards: { championship: 478, white: 435, yellow: 409, red: 406 }, tee: { e: -1719, n: -229 }, green: { e: -1408, n: -418 } },
    { number: 15, name: 'Pumphouse',      par: 5, si: 9,  yards: { championship: 580, white: 537, yellow: 487, red: 466 }, tee: { e: -1365, n: -489 }, green: { e: -996,  n: -662 } },
    { number: 16, name: 'Traprain',       par: 3, si: 13, yards: { championship: 194, white: 186, yellow: 177, red: 166 }, tee: { e: -918,  n: -618 }, green: { e: -814,  n: -735 } },
    { number: 17, name: 'Hilltop',        par: 4, si: 5,  yards: { championship: 390, white: 390, yellow: 390, red: 379 }, tee: { e: -800,  n: -683 }, green: { e: -490,  n: -539 } },
    { number: 18, name: 'Kirklands',      par: 4, si: 17, yards: { championship: 385, white: 355, yellow: 338, red: 316 }, tee: { e: -585,  n: -538 }, green: { e: -380,  n: -294 } },
  ].map((h) => ({ ...h, shapes: GULLANE_1_SHAPES.find((s) => s.number === h.number) })),
};
