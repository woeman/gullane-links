// STUB ball physics implementing the src/physics contract (clubs.js + ball.js) with a simple,
// deterministic kinematic model. Good enough to play; the physics agent's module replaces it.
import * as THREE from 'three';
import { SURF } from './surfaces.js';

const YD = 0.9144;
export const BAG = [
  { id: 'DR', name: 'Driver', short: 'Dr', loft: 10.5, carryYds: 230, launchDeg: 12, apexM: 30 },
  { id: '3W', name: '3 Wood', short: '3W', loft: 15, carryYds: 212, launchDeg: 13, apexM: 28 },
  { id: '5W', name: '5 Wood', short: '5W', loft: 18, carryYds: 198, launchDeg: 14, apexM: 28 },
  { id: '4H', name: '4 Hybrid', short: '4H', loft: 22, carryYds: 186, launchDeg: 15, apexM: 27 },
  { id: '5i', name: '5 Iron', short: '5i', loft: 26, carryYds: 172, launchDeg: 16, apexM: 27 },
  { id: '6i', name: '6 Iron', short: '6i', loft: 30, carryYds: 162, launchDeg: 18, apexM: 27 },
  { id: '7i', name: '7 Iron', short: '7i', loft: 34, carryYds: 150, launchDeg: 20, apexM: 27 },
  { id: '8i', name: '8 Iron', short: '8i', loft: 38, carryYds: 139, launchDeg: 22, apexM: 26 },
  { id: '9i', name: '9 Iron', short: '9i', loft: 42, carryYds: 128, launchDeg: 25, apexM: 26 },
  { id: 'PW', name: 'Pitching Wedge', short: 'PW', loft: 46, carryYds: 116, launchDeg: 28, apexM: 25 },
  { id: 'GW', name: 'Gap Wedge', short: 'GW', loft: 50, carryYds: 102, launchDeg: 30, apexM: 23 },
  { id: 'SW', name: 'Sand Wedge', short: 'SW', loft: 56, carryYds: 86, launchDeg: 33, apexM: 21 },
  { id: 'LW', name: 'Lob Wedge', short: 'LW', loft: 60, carryYds: 68, launchDeg: 37, apexM: 18 },
  { id: 'PT', name: 'Putter', short: 'Pt', loft: 3, carryYds: 0, launchDeg: 0, apexM: 0 },
];

const LIE_DIST = { relaxed: { rough: 0.95, deep_rough: 0.85, dune: 0.85, bunker: 0.85, gorse: 0.6 },
                   pro: { rough: 0.9, deep_rough: 0.7, dune: 0.72, bunker: 0.7, gorse: 0.4 } };
function lieFactor(lie, club, mode) {
  const t = LIE_DIST[mode] || LIE_DIST.relaxed;
  if (lie === SURF.BUNKER && (club.id === 'SW' || club.id === 'LW')) return 0.97;
  return t[lie] ?? 1;
}

export function playsLike({ distanceYds, elevationDeltaM = 0, windAlongMps = 0, windCrossMps = 0 }) {
  const windEffect = -windAlongMps * 1.6 * (distanceYds / 150);
  return distanceYds + elevationDeltaM * 1.1 + windEffect + Math.abs(windCrossMps) * 0.2;
}

export function suggestClub({ distanceYds, lie, elevationDeltaM = 0, windAlongMps = 0, mode = 'relaxed' }) {
  const pl = playsLike({ distanceYds, elevationDeltaM, windAlongMps: windAlongMps * (mode === 'relaxed' ? 0.4 : 1) });
  if (lie === SURF.GREEN) return { club: BAG[BAG.length - 1], playsLikeYds: pl };
  let best = BAG[BAG.length - 2];
  for (let i = BAG.length - 2; i >= 0; i--) {
    const c = BAG[i];
    if (lie === SURF.TEE ? false : c.id === 'DR') continue;
    if (c.carryYds * lieFactor(lie, c, mode) * 1.04 >= pl) { best = c; break; }
    best = c;
  }
  return { club: best, playsLikeYds: pl };
}

const ROLL_FRICTION = { green: 0.55, fringe: 1.2, fairway: 1.6, tee: 1.6, path: 0.9, rough: 4.5, deep_rough: 9,
  dune: 8, bunker: 14, gorse: 20, beach: 14, water: 99, oob: 3 };
const BOUNCE = { green: 0.25, fringe: 0.28, fairway: 0.32, tee: 0.3, path: 0.5, rough: 0.15, deep_rough: 0.05,
  dune: 0.05, bunker: 0.0, gorse: 0.0, beach: 0.0, water: 0, oob: 0.2 };

const tmpN = new THREE.Vector3();
// Rolls a ball over the world from p with horizontal velocity v (Vector3 xz). Pushes frames.
function roll(world, frames, t0, p, v, { holePos, cupR = 0.054, mode, slopeScale = 1, capture = true }) {
  const dt = 1 / 60; let t = t0; const pos = p.clone(); const vel = v.clone(); vel.y = 0;
  const events = []; let holed = false;
  for (let i = 0; i < 60 * 40; i++) {
    const surf = world.surfaceAt(pos.x, pos.z);
    if (surf === SURF.WATER) { events.push({ t, type: 'splash', p: pos.clone() }); break; }
    const n = world.normalAt(pos.x, pos.z, tmpN);
    const g = 9.81;
    // gravity along slope
    vel.x += n.x * g * dt * slopeScale * (surf === SURF.GREEN ? 1 : 0.6);
    vel.z += n.z * g * dt * slopeScale * (surf === SURF.GREEN ? 1 : 0.6);
    const sp = Math.hypot(vel.x, vel.z);
    const fr = (ROLL_FRICTION[surf] ?? 2) * (mode === 'pro' && surf === SURF.GREEN ? 0.85 : 1);
    const dec = fr * dt;
    if (sp <= dec) { vel.set(0, 0, 0); }
    else { vel.x *= (sp - dec) / sp; vel.z *= (sp - dec) / sp; }
    pos.x += vel.x * dt; pos.z += vel.z * dt; pos.y = world.heightAt(pos.x, pos.z);
    t += dt; frames.push({ t, p: pos.clone() });
    if (capture && holePos) {
      const d = Math.hypot(pos.x - holePos.x, pos.z - holePos.z);
      if (d < cupR && sp < 1.7) { holed = true; const hp = holePos.clone(); hp.y -= 0.08; frames.push({ t: t + 0.1, p: hp }); events.push({ t, type: 'holed', p: hp }); return { pos: hp, t: t + 0.1, holed, events }; }
    }
    if (Math.hypot(vel.x, vel.z) < 0.03) {
      // settle unless slope is steep enough to keep it going
      const slope = Math.hypot(n.x, n.z) * slopeScale;
      if (slope < fr / 9.81 * 0.9 || i > 60 * 30) break;
    }
  }
  events.push({ t, type: 'rest', p: pos.clone() });
  return { pos, t, holed, events };
}

function cupRadius(mode) { return mode === 'relaxed' ? 0.054 * 1.3 : 0.054; }

export function simulateShot({ world, start, yaw, club, power = 1, accuracy = 0, lie = SURF.FAIRWAY, wind = { dir: 0, speed: 0 }, mode = 'relaxed', holePos: hp0 }) {
  const holePos = hp0 || world.holes?.[world._activeHole ?? 0]?.pin;
  if (club.id === 'PT') {
    return simulatePutt({ world, start, yaw, power, holePos, mode });
  }
  const acc = mode === 'relaxed' ? accuracy * 0.5 : accuracy;
  const wScale = mode === 'relaxed' ? 0.4 : 1;
  const lf = lieFactor(lie, club, mode);
  const pw = Math.min(1.05, Math.max(0.05, power));
  let carry = club.carryYds * YD * lf * Math.pow(pw, 1.1);
  const dir = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const along = wind.speed * Math.cos(wind.dir - yaw) * wScale;
  const cross = wind.speed * Math.sin(wind.dir - yaw) * wScale;
  const apex = Math.max(3, (club.apexM ?? 26) * Math.pow(pw, 1.2) * (lie === SURF.BUNKER ? 0.8 : 1));
  const T = Math.max(1.2, 2 * Math.sqrt(2 * apex / 9.81) * 1.08);
  carry *= 1 + along * ((club.apexM ?? 26) / 30) * 0.018;
  // start angle error + curve
  const startAng = acc * (mode === 'pro' ? 0.045 : 0.035);
  const curve = acc * (mode === 'pro' ? 0.09 : 0.03) * carry; // metres of curve at landing
  const drift = cross * T * 0.55 * ((club.apexM ?? 26) / 28);
  const frames = []; const events = [];
  const dt = 1 / 60; const k = 0.6;
  const sOf = (t) => carry * (1 - Math.exp(-k * t)) / (1 - Math.exp(-k * T));
  let land = null; let t = 0; const p = start.clone();
  for (; t <= T * 1.6; t += dt) {
    const u = t / T;
    const s = sOf(t);
    const lat = s * Math.tan(startAng) + curve * u * u + drift * u * u;
    const yArc = apex * 4 * u * (1 - u) * (1 + 0.25 * u * (1 - u));
    const base = start.y;
    p.copy(start).addScaledVector(dir, s).addScaledVector(right, lat);
    p.y = base + yArc;
    const gh = world.heightAt(p.x, p.z);
    if (t > 0.2 && p.y <= gh) { p.y = gh; land = p.clone(); frames.push({ t, p: land.clone() }); break; }
    frames.push({ t, p: p.clone() });
  }
  if (!land) { land = p.clone(); land.y = world.heightAt(p.x, p.z); }
  events.push({ t, type: 'land', p: land.clone() });
  const surf = world.surfaceAt(land.x, land.z);
  let restPos = land.clone(); let holed = false; let endT = t;
  if (surf === SURF.WATER) { events.push({ t, type: 'splash', p: land.clone() }); }
  else if (surf === SURF.BUNKER || surf === SURF.BEACH) { events.push({ t, type: 'sand', p: land.clone() }); }
  else {
    // horizontal landing velocity
    const vh = (sOf(t) - sOf(t - dt)) / dt;
    const bounce = BOUNCE[surf] ?? 0.2;
    const spinCheck = Math.min(1, (club.loft ?? 30) / 50);
    let vRoll = vh * (0.55 - spinCheck * 0.42) * (surf === SURF.GREEN ? (mode === 'pro' ? 0.7 : 0.8) : 1);
    if (mode === 'pro') vRoll *= 1.12; // firm links run-out
    const fwd = dir.clone().multiplyScalar(vRoll);
    fwd.addScaledVector(right, (curve + drift) * 0.02 * vRoll);
    // one little hop
    if (bounce > 0.05) {
      const hopT = 0.4 * bounce * 3; const hopLen = vRoll * hopT * 0.7; const n = Math.ceil(hopT / dt);
      const hopDir = fwd.clone().normalize();
      for (let i = 1; i <= n; i++) {
        const u = i / n; const q = land.clone().addScaledVector(hopDir, hopLen * u);
        q.y = world.heightAt(q.x, q.z) + hopT * 9.81 * 0.5 * hopT * u * (1 - u) * 0.6; endT += dt; frames.push({ t: endT, p: q.clone() });
      }
      land = frames[frames.length - 1].p.clone(); land.y = world.heightAt(land.x, land.z);
      events.push({ t: endT, type: 'bounce', p: land.clone() });
    }
    const r = roll(world, frames, endT, land, fwd, { holePos, cupR: cupRadius(mode), mode, slopeScale: mode === 'relaxed' ? 0.5 : 1 });
    restPos = r.pos; endT = r.t; holed = r.holed; events.push(...r.events);
  }
  if (!events.find((e) => e.type === 'rest')) events.push({ t: endT, type: 'rest', p: restPos.clone() });
  const landing = events[0].p.clone();
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) / YD;
  return { frames, landing, rest: restPos.clone(), restSurface: holed ? SURF.GREEN : world.surfaceAt(restPos.x, restPos.z),
    carryYds: flat(start, landing), totalYds: flat(start, restPos), apexM: apex, flightTime: t, holed, events };
}

const MAX_PUTT = 30;
function puttSpeed(power, maxPuttM) { return Math.sqrt(2 * ROLL_FRICTION.green * Math.max(0.01, power) * maxPuttM); }

export function simulatePutt({ world, start, yaw, power, maxPuttM = MAX_PUTT, holePos, mode = 'relaxed' }) {
  const v = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(puttSpeed(power, maxPuttM));
  const frames = [{ t: 0, p: start.clone() }];
  const r = roll(world, frames, 0, start, v, { holePos, cupR: cupRadius(mode), mode, slopeScale: mode === 'relaxed' ? 0.5 : 1 });
  const flat = Math.hypot(r.pos.x - start.x, r.pos.z - start.z) / YD;
  return { frames, landing: start.clone(), rest: r.pos.clone(), restSurface: r.holed ? SURF.GREEN : world.surfaceAt(r.pos.x, r.pos.z),
    carryYds: 0, totalYds: flat, apexM: 0, flightTime: 0, holed: r.holed, events: r.events };
}

export function previewPutt({ world, start, yaw, power, holePos, mode = 'relaxed' }) {
  const v = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(puttSpeed(power, MAX_PUTT));
  const frames = [{ t: 0, p: start.clone() }];
  roll(world, frames, 0, start, v, { holePos, mode, slopeScale: mode === 'relaxed' ? 0.5 : 1, capture: false });
  return frames.filter((_, i) => i % 4 === 0).map((f) => f.p);
}

export function puttPowerFor({ world, start, holePos }) {
  const d = Math.hypot(holePos.x - start.x, holePos.z - start.z) + 0.4;
  const dh = (holePos.y ?? 0) - (start.y ?? 0);
  return Math.min(1, Math.max(0.02, (d + dh * 4) / MAX_PUTT));
}

export function previewShotLanding(opts) {
  const r = simulateShot({ ...opts, accuracy: 0 });
  return { landing: r.landing, rest: r.rest };
}
