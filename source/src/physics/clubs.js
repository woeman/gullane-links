// The bag: 14 clubs for a ~12 handicap amateur (driver carry ~230 yds), plus club selection helpers.
// Ball speeds were calibrated with src/physics/tune.js against the flight model in ball.js so that
// carryYds is what simulateShot really produces at power 1, still air, flat ground, pure strike.
// totalYds is the measured still-air total on a flat firm links fairway (lots of run-out).
import { SURF } from './surf.js';

const YD = 0.9144;

// kind: 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter'
// ballSpeedMps: ball speed off the face at power 1 (calibrated). launchDeg: vertical launch. spinRpm: backspin.
export const BAG = [
  { id: 'DR', name: 'Driver',         short: 'Dr', kind: 'wood',   loft: 10.5, launchDeg: 13.0, spinRpm: 2800, ballSpeedMps: 58.35, carryYds: 230, totalYds: 262 },
  { id: '3W', name: '3 Wood',         short: '3W', kind: 'wood',   loft: 15.0, launchDeg: 11.5, spinRpm: 3600, ballSpeedMps: 54.37, carryYds: 210, totalYds: 238 },
  { id: '5W', name: '5 Wood',         short: '5W', kind: 'wood',   loft: 18.0, launchDeg: 12.5, spinRpm: 4200, ballSpeedMps: 52.15, carryYds: 196, totalYds: 219 },
  { id: '4H', name: '4 Hybrid',       short: '4H', kind: 'hybrid', loft: 22.0, launchDeg: 13.5, spinRpm: 4600, ballSpeedMps: 50.08, carryYds: 184, totalYds: 204 },
  { id: '5i', name: '5 Iron',         short: '5i', kind: 'iron',   loft: 26.0, launchDeg: 13.5, spinRpm: 5100, ballSpeedMps: 48.04, carryYds: 172, totalYds: 192 },
  { id: '6i', name: '6 Iron',         short: '6i', kind: 'iron',   loft: 29.5, launchDeg: 15.0, spinRpm: 5700, ballSpeedMps: 46.56, carryYds: 162, totalYds: 179 },
  { id: '7i', name: '7 Iron',         short: '7i', kind: 'iron',   loft: 33.0, launchDeg: 16.8, spinRpm: 6400, ballSpeedMps: 45.11, carryYds: 152, totalYds: 166 },
  { id: '8i', name: '8 Iron',         short: '8i', kind: 'iron',   loft: 37.0, launchDeg: 18.8, spinRpm: 7100, ballSpeedMps: 43.37, carryYds: 141, totalYds: 152 },
  { id: '9i', name: '9 Iron',         short: '9i', kind: 'iron',   loft: 41.0, launchDeg: 21.0, spinRpm: 7800, ballSpeedMps: 41.54, carryYds: 130, totalYds: 138 },
  { id: 'PW', name: 'Pitching Wedge', short: 'PW', kind: 'wedge',  loft: 45.0, launchDeg: 24.0, spinRpm: 8400, ballSpeedMps: 39.37, carryYds: 118, totalYds: 123 },
  { id: 'GW', name: 'Gap Wedge',      short: 'GW', kind: 'wedge',  loft: 52.0, launchDeg: 27.5, spinRpm: 9000, ballSpeedMps: 36.17, carryYds: 102, totalYds: 105 },
  { id: 'SW', name: 'Sand Wedge',     short: 'SW', kind: 'wedge',  loft: 56.0, launchDeg: 30.5, spinRpm: 9300, ballSpeedMps: 32.60, carryYds: 86,  totalYds: 88 },
  { id: 'LW', name: 'Lob Wedge',      short: 'LW', kind: 'wedge',  loft: 60.0, launchDeg: 34.0, spinRpm: 9500, ballSpeedMps: 28.34, carryYds: 68,  totalYds: 69 },
  { id: 'PT', name: 'Putter',         short: 'Pt', kind: 'putter', loft: 3.0,  launchDeg: 1.0,  spinRpm: 0,    ballSpeedMps: 0,     carryYds: 0,   totalYds: 0 },
];

export const clubById = (id) => BAG.find((c) => c.id === id) || null;
const idx = (id) => BAG.findIndex((c) => c.id === id);

/**
 * Lie effect on a struck ball. Returns multipliers on ball speed and spin and a launch change in degrees.
 * Pro = full effect; relaxed = 45% of the effect ("lie effects mild").
 */
export function lieEffect(club, lie, mode = 'pro') {
  let speed = 1, spin = 1, launch = 0;
  const k = club ? club.kind : 'iron';
  const id = club ? club.id : '7i';
  switch (lie) {
    case SURF.FAIRWAY:
      if (id === 'DR') { speed = 0.96; launch = -2; spin = 1.1; } // driver off the deck
      break;
    case SURF.ROUGH:
    case SURF.OOB:
      // fliers: grass between face and ball kills spin; a little distance lost
      // playtest tuning: links rough bites harder (was 0.88 / 0.91 / 0.91)
      speed = k === 'wood' ? 0.84 : k === 'hybrid' ? 0.87 : k === 'wedge' ? 0.9 : 0.87;
      spin = k === 'wood' ? 0.8 : k === 'hybrid' ? 0.7 : 0.6; launch = -0.5;
      break;
    case SURF.DEEP_ROUGH:
    case SURF.DUNE:
      speed = k === 'wedge' ? 0.72 : k === 'iron' ? 0.68 : k === 'hybrid' ? 0.62 : 0.52; // was 0.76 / 0.74 / 0.68 / 0.58
      spin = 0.6; launch = -1.5;
      break;
    case SURF.BUNKER:
    case SURF.BEACH:
      if (id === 'SW' || id === 'LW') { speed = 0.85; spin = 0.75; launch = 1.5; }
      else if (k === 'wedge') { speed = 0.8; spin = 0.7; launch = 0.5; }
      else if (id === '9i' || id === '8i' || id === '7i') { speed = 0.65; spin = 0.6; launch = -2; }
      else if (k === 'iron') { speed = 0.5; spin = 0.6; launch = -3; }
      else if (k === 'hybrid') { speed = 0.45; spin = 0.6; launch = -3; }
      else { speed = 0.35; spin = 0.6; launch = -4; }
      break;
    case SURF.GORSE:
    case SURF.WATER:
      speed = 0.3; spin = 0.4; launch = -4;
      break;
    default: break; // tee, path, green, fringe: clean
  }
  if (mode !== 'pro') {
    const m = 0.45;
    speed = 1 - (1 - speed) * m;
    spin = 1 - (1 - spin) * m;
    launch *= m;
  }
  return { speed, spin, launch };
}

// Measured carry ratio (lie carry / clean carry) per club, from src/physics/tune.js. dune = deep_rough, beach = bunker.
// Regenerate with `node src/physics/tune.js` after changing lieEffect or the flight model.
export const LIE_CARRY = {"pro":{"fairway":{"DR":0.95,"3W":1,"5W":1,"4H":1,"5i":1,"6i":1,"7i":1,"8i":1,"9i":1,"PW":1,"GW":1,"SW":1,"LW":1},"rough":{"DR":0.75,"3W":0.76,"5W":0.79,"4H":0.84,"5i":0.83,"6i":0.85,"7i":0.87,"8i":0.87,"9i":0.88,"PW":0.93,"GW":0.93,"SW":0.92,"LW":0.91},"deep_rough":{"DR":0.24,"3W":0.22,"5W":0.24,"4H":0.39,"5i":0.48,"6i":0.5,"7i":0.51,"8i":0.52,"9i":0.53,"PW":0.61,"GW":0.62,"SW":0.61,"LW":0.6},"bunker":{"DR":0.08,"3W":0.06,"5W":0.07,"4H":0.15,"5i":0.2,"6i":0.21,"7i":0.46,"8i":0.47,"9i":0.48,"PW":0.75,"GW":0.74,"SW":0.81,"LW":0.8},"gorse":{"DR":0.05,"3W":0.04,"5W":0.05,"4H":0.05,"5i":0.05,"6i":0.06,"7i":0.06,"8i":0.07,"9i":0.08,"PW":0.09,"GW":0.1,"SW":0.1,"LW":0.1}},"relaxed":{"fairway":{"DR":0.98,"3W":1,"5W":1,"4H":1,"5i":1,"6i":1,"7i":1,"8i":1,"9i":1,"PW":1,"GW":1,"SW":1,"LW":1},"rough":{"DR":0.9,"3W":0.91,"5W":0.92,"4H":0.94,"5i":0.94,"6i":0.95,"7i":0.95,"8i":0.95,"9i":0.95,"PW":0.97,"GW":0.97,"SW":0.97,"LW":0.96},"deep_rough":{"DR":0.67,"3W":0.68,"5W":0.7,"4H":0.77,"5i":0.81,"6i":0.81,"7i":0.81,"8i":0.81,"9i":0.81,"PW":0.85,"GW":0.84,"SW":0.84,"LW":0.83},"bunker":{"DR":0.54,"3W":0.53,"5W":0.55,"4H":0.63,"5i":0.66,"6i":0.66,"7i":0.79,"8i":0.79,"9i":0.79,"PW":0.9,"GW":0.89,"SW":0.92,"LW":0.91},"gorse":{"DR":0.48,"3W":0.47,"5W":0.5,"4H":0.5,"5i":0.49,"6i":0.5,"7i":0.51,"8i":0.52,"9i":0.53,"PW":0.54,"GW":0.54,"SW":0.54,"LW":0.53}}};

/** Carry multiplier for a club from a lie (measured from the flight model). */
export function lieDistanceFactor(club, lie, mode = 'pro') {
  const key = lie === SURF.DUNE ? SURF.DEEP_ROUGH : lie === SURF.BEACH ? SURF.BUNKER : lie === SURF.OOB ? SURF.ROUGH
    : lie === SURF.WATER ? SURF.GORSE : lie;
  const t = LIE_CARRY[mode === 'pro' ? 'pro' : 'relaxed'][key];
  if (t && t[club.id] != null) return t[club.id];
  return 1;
}

/**
 * How long a shot plays, in yards, from rules of thumb that match the flight model:
 *  - elevation: ~1 yd per metre uphill, ~0.9 yd per metre downhill (elevationDeltaM = target minus ball)
 *  - wind: headwind +1.0% per mph, tailwind -0.5% per mph, crosswind +0.1% per mph (windAlongMps: + = tail)
 *  - lie: generic (club-independent) pro-strength lie factor; suggestClub does this per club instead.
 * Optional `mode` ('relaxed' scales wind by 0.5 as the physics does). Default pro.
 */
export function playsLike({ distanceYds, elevationDeltaM = 0, windAlongMps = 0, windCrossMps = 0, lie = null, mode = 'pro' }) {
  let d = distanceYds;
  const windScale = mode === 'pro' ? 1 : 0.5;
  const along = windAlongMps * windScale * 2.23694; // mph, + tail
  const cross = Math.abs(windCrossMps * windScale * 2.23694);
  let f = 1;
  if (along < 0) f += 0.010 * -along; else f -= 0.005 * along;
  f += 0.001 * cross;
  d *= f;
  d += elevationDeltaM >= 0 ? elevationDeltaM * 1.0 : elevationDeltaM * 0.9;
  if (lie) {
    const generic = { [SURF.ROUGH]: 0.93, [SURF.DEEP_ROUGH]: 0.63, [SURF.DUNE]: 0.63, [SURF.BUNKER]: 0.8, [SURF.BEACH]: 0.8, [SURF.GORSE]: 0.3 }[lie];
    if (generic) d /= mode === 'pro' ? generic : 1 - (1 - generic) * 0.45;
  }
  return Math.max(0, Math.round(d));
}

/**
 * Suggest a club. Extra optional inputs (additive to the contract):
 *   windCrossMps, par, isTeeShot (default: lie === TEE), hazardYds (distance to trouble from the tee: the
 *   suggestion on a par 4/5 tee shot is then the longest club whose typical TOTAL stays 8 yds short of it).
 * Returns { club, playsLikeYds } where playsLikeYds = playsLike(...) including the generic lie factor.
 * The club itself is chosen with the club-specific lie effect (lieEffect), e.g. a 7i from sand loses far more than a SW.
 */
export function suggestClub({ distanceYds, lie = SURF.FAIRWAY, elevationDeltaM = 0, windAlongMps = 0, windCrossMps = 0,
  mode = 'pro', par = null, isTeeShot = null, hazardYds = null }) {
  const base = playsLike({ distanceYds, elevationDeltaM, windAlongMps, windCrossMps, lie: null, mode });
  const putter = BAG[idx('PT')];
  if (lie === SURF.GREEN) return { club: putter, playsLikeYds: Math.round(distanceYds) };
  if (lie === SURF.FRINGE && distanceYds <= 22) return { club: putter, playsLikeYds: Math.round(distanceYds) };

  const tee = isTeeShot != null ? isTeeShot : lie === SURF.TEE;
  let candidates = BAG.filter((c) => c.kind !== 'putter');
  // never driver except from the tee; from heavy lies only short irons / wedges
  if (!tee) candidates = candidates.filter((c) => c.id !== 'DR');
  if (lie === SURF.BUNKER || lie === SURF.BEACH || lie === SURF.DEEP_ROUGH || lie === SURF.DUNE || lie === SURF.GORSE) {
    candidates = candidates.filter((c) => idx(c.id) >= idx('7i'));
  }
  if (lie === SURF.ROUGH) candidates = candidates.filter((c) => idx(c.id) >= idx('5W'));

  // par 4/5 tee shot: driver, or the longest club that stays short of a hazard
  if (tee && (par == null ? distanceYds > BAG[0].carryYds : par >= 4)) {
    let pick = candidates[0];
    if (hazardYds != null) {
      const windF = base / Math.max(1, distanceYds); // plays-like ratio (wind + elevation) applied to the hazard too
      const ok = candidates.filter((c) => c.totalYds * (1 / windF) <= hazardYds - 8);
      pick = ok.length ? ok[0] : candidates[candidates.length - 1];
    }
    return { club: pick, playsLikeYds: base };
  }

  // approach: shortest club whose carry (with lie) reaches the plays-like distance (3 yd tolerance)
  let best = null;
  for (let i = candidates.length - 1; i >= 0; i--) {
    const c = candidates[i];
    const carry = c.carryYds * lieDistanceFactor(c, lie, mode);
    if (carry >= base - 3) { best = c; break; }
  }
  if (!best) best = candidates[0];
  return { club: best, playsLikeYds: playsLike({ distanceYds, elevationDeltaM, windAlongMps, windCrossMps, lie, mode }) };
}

export const YARD_M = YD;
