// Gullane No. 2, Gullane Golf Club, East Lothian, Scotland (Willie Park Jr., 1898).
//
// Sources:
//  - Hole routing: OpenStreetMap golf=hole ways 836154106..836154123 (© OpenStreetMap contributors, ODbL).
//    Hole 15 is not mapped in OSM; its tee and green are estimated between the 14th green and 16th tee.
//    The first estimate put the 15th green 19 m from the 6th tee, under that tee's furniture, so the green was moved
//    from (e -1340, n -860) to (e -1300, n -885): about 71 m from the 16th tee and 77 m from the 6th.
//  - Pars, stroke indices, yardages and ratings: published club scorecard (via GolfPass).
//  - Elevation: shared Gullane heightmap (./gullane-height.js).
// Same coordinate conventions as gullane1.js. The scorecard has no separate championship tees: White is the back tee.
// The club publishes no hole names for No. 2, so holes are named by number.

import { GULLANE_HEIGHT } from './gullane-height.js';

export const GULLANE_NO2 = {
  id: 'gullane-2',
  name: 'Gullane No. 2',
  club: 'Gullane Golf Club',
  location: 'Gullane, East Lothian, Scotland',
  origin: { lat: 56.036, lon: -2.83 },
  par: 71,
  heightmap: GULLANE_HEIGHT,
  seaLevel: 0,
  clubhouse: { e: -300, n: -280 },
  teeSets: ['white', 'yellow', 'red'],
  ratings: { white: { rating: 71.0, slope: 126, par: 71 }, yellow: { rating: 69.6, slope: 122, par: 71 }, red: { rating: 72.6, slope: 125, par: 73 } },
  holes: [
    { number: 1, name: 'The First', par: 4, si: 9, yards: { white: 366, yellow: 356, red: 349 }, tee: { e: -235, n: -412 }, green: { e: -431, n: -652 } },
    { number: 2, name: 'The Second', par: 4, si: 7, yards: { white: 334, yellow: 326, red: 320 }, tee: { e: -493, n: -671 }, green: { e: -606, n: -920 } },
    { number: 3, name: 'The Third', par: 4, si: 13, yards: { white: 237, yellow: 233, red: 226 }, tee: { e: -632, n: -890 }, green: { e: -820, n: -797 } },
    { number: 4, name: 'The Fourth', par: 4, si: 1, yards: { white: 454, yellow: 425, red: 418 }, tee: { e: -850, n: -770 }, green: { e: -1243, n: -639 } },
    { number: 5, name: 'The Fifth', par: 3, si: 17, yards: { white: 197, yellow: 171, red: 146 }, tee: { e: -1304, n: -597 }, green: { e: -1337, n: -766 } },
    { number: 6, name: 'The Sixth', par: 5, si: 5, yards: { white: 537, yellow: 498, red: 429 }, tee: { e: -1355, n: -848 }, green: { e: -1585, n: -424 } },
    { number: 7, name: 'The Seventh', par: 4, si: 15, yards: { white: 375, yellow: 358, red: 345 }, tee: { e: -1519, n: -409 }, green: { e: -1826, n: -273 } },
    { number: 8, name: 'The Eighth', par: 4, si: 3, yards: { white: 393, yellow: 352, red: 309 }, tee: { e: -1878, n: -276 }, green: { e: -1595, n: -523 } },
    { number: 9, name: 'The Ninth', par: 4, si: 11, yards: { white: 354, yellow: 347, red: 343 }, tee: { e: -1632, n: -543 }, green: { e: -1490, n: -804 } },
    { number: 10, name: 'The Tenth', par: 4, si: 6, yards: { white: 381, yellow: 340, red: 314 }, tee: { e: -1495, n: -855 }, green: { e: -1654, n: -571 } },
    { number: 11, name: 'The Eleventh', par: 3, si: 16, yards: { white: 215, yellow: 194, red: 169 }, tee: { e: -1695, n: -551 }, green: { e: -1784, n: -721 } },
    { number: 12, name: 'The Twelfth', par: 4, si: 10, yards: { white: 419, yellow: 408, red: 372 }, tee: { e: -1707, n: -712 }, green: { e: -1995, n: -949 } },
    { number: 13, name: 'The Thirteenth', par: 4, si: 2, yards: { white: 400, yellow: 384, red: 305 }, tee: { e: -1922, n: -1009 }, green: { e: -1650, n: -812 } },
    { number: 14, name: 'The Fourteenth', par: 4, si: 12, yards: { white: 366, yellow: 336, red: 293 }, tee: { e: -1618, n: -833 }, green: { e: -1453, n: -1006 } },
    { number: 15, name: 'The Fifteenth', par: 3, si: 18, yards: { white: 175, yellow: 167, red: 151 }, tee: { e: -1430, n: -985 }, green: { e: -1300, n: -885 } }, // tee/green estimated: hole 15 is missing from OpenStreetMap (green moved 47 m SE by the world engineer to clear the 6th/16th tees)
    { number: 16, name: 'The Sixteenth', par: 5, si: 4, yards: { white: 527, yellow: 471, red: 449 }, tee: { e: -1314, n: -836 }, green: { e: -854, n: -809 } },
    { number: 17, name: 'The Seventeenth', par: 4, si: 8, yards: { white: 361, yellow: 358, red: 349 }, tee: { e: -760, n: -752 }, green: { e: -481, n: -624 } },
    { number: 18, name: 'The Eighteenth', par: 4, si: 14, yards: { white: 305, yellow: 291, red: 279 }, tee: { e: -415, n: -577 }, green: { e: -264, n: -384 } },
  ],
};
