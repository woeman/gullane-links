// Dev tool: calibrate each club's ballSpeedMps to its target carry (still air, flat fairway, pure strike).
// Run: node src/physics/tune.js   (prints suggested ballSpeedMps and the resulting carry/total; edit clubs.js by hand)
import * as THREE from 'three';
import { BAG } from './clubs.js';
import { simulateShot } from './ball.js';
import { makeTestWorld } from './test-world.js';

const TARGET = { DR: 230, '3W': 210, '5W': 196, '4H': 184, '5i': 172, '6i': 162, '7i': 152, '8i': 141, '9i': 130, PW: 118, GW: 102, SW: 86, LW: 68 };
const world = makeTestWorld({ green: null });
const start = new THREE.Vector3(0, 0, 0);
const shot = (club) => simulateShot({ world, start, yaw: 0, club, power: 1, accuracy: 0, lie: 'tee', mode: 'pro', _noError: true });

for (const c of BAG) {
  if (c.kind === 'putter') continue;
  const cc = { ...c };
  let lo = 15, hi = 90;
  for (let i = 0; i < 30; i++) {
    cc.ballSpeedMps = (lo + hi) / 2;
    if (shot(cc).carryYds > TARGET[c.id]) hi = cc.ballSpeedMps; else lo = cc.ballSpeedMps;
  }
  cc.ballSpeedMps = Math.round(((lo + hi) / 2) * 100) / 100;
  const r = shot(cc);
  const fi = r.frames.findIndex((f) => f.t >= r.flightTime - 1e-9) - 1;
  const a = r.frames[fi - 1].p, b = r.frames[fi].p;
  const descent = Math.atan2(a.y - b.y, Math.hypot(b.x - a.x, b.z - a.z)) * 180 / Math.PI;
  console.log(`${c.id.padEnd(3)} speed ${cc.ballSpeedMps.toFixed(2)} m/s (${(cc.ballSpeedMps * 2.237).toFixed(0)} mph)  carry ${r.carryYds.toFixed(1)}  total ${r.totalYds.toFixed(1)}  apex ${(r.apexM / 0.9144).toFixed(0)} yd  flight ${r.flightTime.toFixed(2)} s  descent ${descent.toFixed(0)} deg`);
}

// Measured carry ratio by lie (pro/relaxed) for clubs.js LIE_CARRY (paste the printed object there).
const out = {};
for (const mode of ['pro', 'relaxed']) {
  out[mode] = {};
  for (const lie of ['fairway', 'rough', 'deep_rough', 'bunker', 'gorse']) {
    out[mode][lie] = {};
    for (const c of BAG) {
      if (c.kind === 'putter') continue;
      const r = simulateShot({ world, start, yaw: 0, club: c, power: 1, accuracy: 0, lie, mode, _noError: true });
      const base = shot(c).carryYds;
      out[mode][lie][c.id] = Math.round((r.carryYds / base) * 100) / 100;
    }
  }
}
console.log('export const LIE_CARRY = ' + JSON.stringify(out) + ';');
