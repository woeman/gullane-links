// Weather and time-of-day looks for the world: sky, sun/hemisphere light, fog, sea state, wind motion, grade.
// Both are smoothly blended (about 2 s). See ART-DIRECTION.md for the intent behind the numbers.
import * as THREE from 'three';

export const WEATHER_PRESETS = {
  sunny: {
    zenith: '#2a62ad', horizon: '#c6d8e7', horizonSun: '#f2e2c4', fog: '#c9d9e5', fogNear: 420, fogFar: 6500,
    sun: 4.6, sunColor: '#ffe2b8', hemi: 0.62, hemiSky: '#9fc0ea', hemiGround: '#7d7148',
    cloud: 0.38, overcast: 0, sunVis: 1, cloudDark: 0, cloudSpeed: 1.25,
    chop: 1, foam: 1, deep: '#1d4c63', mid: '#2a7188', shallow: '#56b0a6', windMul: 1, flicker: 0, cloudShadow: 0.42,
    haze: '#b7cadb', hazeAmt: 0.42, cirrus: 0.45, cumulus: 0.54, bank: 0.72, torn: 0, sunWarm: 1, ground: '#fffaf0', groundSat: 0.95,
    shadowTint: '#55689a', ao: 1.0,
    grade: { sat: 1.1, contrast: 1.08, warm: 0.6, lift: 0.0, vignette: 0.3, bloom: 0.28 },
  },
  overcast: {
    zenith: '#6a7682', horizon: '#b6bdc2', horizonSun: '#c4c6c2', fog: '#b2babf', fogNear: 150, fogFar: 2600,
    sun: 0.55, sunColor: '#e6e9ec', hemi: 1.45, hemiSky: '#d6dde3', hemiGround: '#6c6c54',
    cloud: 1, overcast: 0.95, sunVis: 0, cloudDark: 0.65, cloudSpeed: 1.8,
    chop: 1.35, foam: 1.25, deep: '#34525d', mid: '#4a6b72', shallow: '#6b918c', windMul: 1.2, flicker: 0, cloudShadow: 0.14,
    haze: '#bac1c6', hazeAmt: 0.72, cirrus: 0, cumulus: 0.25, bank: 0, torn: 0.2, sunWarm: 0, ground: '#f4f1e8', groundSat: 0.92,
    shadowTint: '#858e9b', ao: 1.25,
    grade: { sat: 1.0, contrast: 1.09, warm: -0.05, lift: 0.01, vignette: 0.3, bloom: 0.1 },
  },
  blustery: {
    zenith: '#2c5b9a', horizon: '#bccddb', horizonSun: '#e8dcc6', fog: '#bfcdd8', fogNear: 300, fogFar: 5200,
    sun: 4.7, sunColor: '#ffe6c4', hemi: 0.68, hemiSky: '#a7c3e4', hemiGround: '#6f6c48',
    cloud: 0.64, overcast: 0.0, sunVis: 0.92, cloudDark: 0.85, cloudSpeed: 5.2,
    chop: 2.3, foam: 2.0, deep: '#1f4659', mid: '#2b6478', shallow: '#4f9f98', windMul: 1.6, flicker: 0.55, cloudShadow: 0.68,
    haze: '#b6c7d6', hazeAmt: 0.38, cirrus: 0.28, cumulus: 0.85, bank: 0.38, torn: 1, sunWarm: 0.7, ground: '#f5f7f8', groundSat: 0.92,
    shadowTint: '#4f6496', ao: 1.0,
    grade: { sat: 1.08, contrast: 1.12, warm: 0.35, lift: 0.0, vignette: 0.34, bloom: 0.22 },
  },
};

// Time of day: sun position (azimuth: radians clockwise from north, i.e. x = sin, -z = cos) and tints that multiply
// the weather colours. 'afternoon' is neutral; morning is cool, silvery and dewy; evening is golden over the Firth.
export const TIME_PRESETS = {
  morning: {
    sunAz: 1.92, sunEl: 0.19, sunMul: 1.04, sunTint: '#fff2e4', skyTint: '#dceaff', horizonTint: '#e8f1fa', horizonSunTint: '#ffe3c4',
    hemiMul: 1.02, fogTint: '#e6eff8', warmAdd: -0.28, hazeMul: 1.32, dew: 1.35, mist: 0.65, eveningGlow: 0.15, rimBoost: 1.35,
  },
  afternoon: {
    sunAz: 3.95, sunEl: 0.46, sunMul: 1, sunTint: '#ffffff', skyTint: '#ffffff', horizonTint: '#ffffff', horizonSunTint: '#ffffff',
    hemiMul: 1, fogTint: '#ffffff', warmAdd: 0, hazeMul: 1, dew: 0, mist: 0, eveningGlow: 0, rimBoost: 1.0,
  },
  evening: {
    sunAz: 5.22, sunEl: 0.175, sunMul: 1.32, sunTint: '#ffc67e', skyTint: '#a8bee9', horizonTint: '#f0dacb', horizonSunTint: '#ffb266',
    hemiMul: 1.42, fogTint: '#f8dfc8', warmAdd: 0.78, hazeMul: 1.18, dew: 0, mist: 0.15, eveningGlow: 1.0, rimBoost: 1.85,
  },
};

const COLOR_KEYS = ['zenith', 'horizon', 'horizonSun', 'fog', 'sunColor', 'hemiSky', 'hemiGround', 'deep', 'mid', 'shallow', 'haze', 'ground', 'shadowTint',
  'sunTint', 'skyTint', 'horizonTint', 'horizonSunTint', 'fogTint'];

function toState(p) {
  const s = {};
  for (const k of Object.keys(p)) {
    if (COLOR_KEYS.includes(k)) s[k] = new THREE.Color(p[k]);
    else if (k === 'grade') s[k] = { ...p[k] };
    else s[k] = p[k];
  }
  return s;
}

// Accepts 'sunny' | 'overcast' | 'blustery', or an object with .kind (gameplay's LIGHTING entry also works:
// kind is inferred from cloudCover / cloudSpeed when missing).
export function weatherKind(arg) {
  if (typeof arg === 'string') return WEATHER_PRESETS[arg] ? arg : 'sunny';
  if (arg && typeof arg === 'object') {
    if (arg.kind && WEATHER_PRESETS[arg.kind]) return arg.kind;
    if ((arg.cloudCover ?? 0) >= 0.7) return 'overcast';
    if ((arg.cloudSpeed ?? 0) >= 10) return 'blustery';
  }
  return 'sunny';
}
export function timeKind(arg) {
  if (typeof arg === 'string' && TIME_PRESETS[arg]) return arg;
  if (typeof arg === 'string') {
    const a = arg.toLowerCase();
    if (/morn|dawn|am/.test(a)) return 'morning';
    if (/even|dusk|sunset|golden/.test(a)) return 'evening';
  }
  return 'afternoon';
}

function blendState(cur, tgt, k) {
  for (const key of Object.keys(tgt)) {
    if (COLOR_KEYS.includes(key)) cur[key].lerp(tgt[key], k);
    else if (key === 'grade') for (const g of Object.keys(tgt.grade)) cur.grade[g] += (tgt.grade[g] - cur.grade[g]) * k;
    else cur[key] += (tgt[key] - cur[key]) * k;
  }
}

export function createWeatherFx() {
  const cur = toState(WEATHER_PRESETS.sunny);
  let tgt = toState(WEATHER_PRESETS.sunny);
  const tcur = toState(TIME_PRESETS.afternoon);
  let ttgt = toState(TIME_PRESETS.afternoon);
  let kind = 'sunny', tkind = 'afternoon';
  return {
    get kind() { return kind; },
    get timeOfDay() { return tkind; },
    cur, tcur,
    set(arg, instant = false) {
      kind = weatherKind(arg);
      tgt = toState(WEATHER_PRESETS[kind]);
      if (instant) blendState(cur, tgt, 1);
      return kind;
    },
    setTime(arg, instant = false) {
      tkind = timeKind(arg);
      ttgt = toState(TIME_PRESETS[tkind]);
      if (instant) blendState(tcur, ttgt, 1);
      return tkind;
    },
    // blend toward the targets (about 2 s)
    step(dt) {
      const k = dt >= 1e8 ? 1 : 1 - Math.exp(-dt * 1.6);
      blendState(cur, tgt, k);
      blendState(tcur, ttgt, k);
    },
  };
}
