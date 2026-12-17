// Physics tests + tuning tables. Run from the app root:  node src/physics/physics.test.js
import * as THREE from 'three';
import { BAG, suggestClub, playsLike, clubById } from './clubs.js';
import { simulateShot, simulatePutt, previewPutt, puttPowerFor, previewShotLanding, CUP_R } from './ball.js';
import { makeTestWorld } from './test-world.js';
import { SURF } from './surf.js';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`);
};
const f1 = (v) => v.toFixed(1).padStart(6);
const f0 = (v) => v.toFixed(0).padStart(4);
const O = new THREE.Vector3(0, 0, 0);
const flat = makeTestWorld({ green: null });
const HEAD = { dir: Math.PI, speed: 5 };     // shot goes north (yaw 0); wind blows toward south
const TAIL = { dir: 0, speed: 5 };
const CROSS = { dir: Math.PI / 2, speed: 5 }; // blowing toward east = left-to-right
const shot = (o) => simulateShot(Object.assign({ world: flat, start: O, yaw: 0, power: 1, accuracy: 0, lie: SURF.TEE, wind: null, mode: 'pro', _noError: true }, o));
const latYds = (r) => r.rest.x / 0.9144;
const latCarry = (r) => r.landing.x / 0.9144;

// ------------------------------------------------------------- carry / total table
console.log('\nCARRY / TOTAL (yds), flat firm links fairway, pure strike, full power. pro mode unless noted.');
console.log('club | still c/t      | head 5m/s c/t  | tail 5m/s c/t  | cross 5m/s c/t drift | rough c/t      | bunker c/t     | relaxed: head c/t  rough c/t  bunker c/t | apex yd');
const table = {};
for (const c of BAG) {
  if (c.kind === 'putter') continue;
  const still = shot({ club: c });
  const head = shot({ club: c, wind: HEAD });
  const tail = shot({ club: c, wind: TAIL });
  const cross = shot({ club: c, wind: CROSS });
  const rough = shot({ club: c, lie: SURF.ROUGH });
  const bunk = shot({ club: c, lie: SURF.BUNKER });
  const rHead = shot({ club: c, wind: HEAD, mode: 'relaxed' });
  const rRough = shot({ club: c, lie: SURF.ROUGH, mode: 'relaxed' });
  const rBunk = shot({ club: c, lie: SURF.BUNKER, mode: 'relaxed' });
  table[c.id] = { still, head, tail, cross, rough, bunk };
  const ct = (r) => `${f1(r.carryYds)}/${f1(r.totalYds)}`;
  console.log(`${c.id.padEnd(4)} |${ct(still)} |${ct(head)} |${ct(tail)} |${ct(cross)} ${f1(latYds(cross))}R |${ct(rough)} |${ct(bunk)} | ${ct(rHead)} ${ct(rRough)} ${ct(rBunk)} | ${f0(still.apexM / 0.9144)}`);
}

const T = table;
check('7-iron carry 150-155 yds', T['7i'].still.carryYds >= 150 && T['7i'].still.carryYds <= 155, f1(T['7i'].still.carryYds));
check('driver carry 225-235 yds', T.DR.still.carryYds >= 225 && T.DR.still.carryYds <= 235, f1(T.DR.still.carryYds));
check('driver total 255-270 yds on firm links', T.DR.still.totalYds >= 255 && T.DR.still.totalYds <= 270, f1(T.DR.still.totalYds));
const headLoss = T.DR.still.carryYds - T.DR.head.carryYds;
check('5 m/s headwind costs driver 15-20 yds carry', headLoss >= 15 && headLoss <= 21, f1(headLoss));
const tailGain = T.DR.tail.carryYds - T.DR.still.carryYds;
check('tailwind helps less than headwind hurts', tailGain > 0 && tailGain < headLoss, f1(tailGain));
check('crosswind drifts the ball right (downwind)', latYds(T['7i'].cross) > 3, f1(latYds(T['7i'].cross)));
check('rough: 8-16% shorter carry for a 7i', T['7i'].rough.carryYds < T['7i'].still.carryYds * 0.93 && T['7i'].rough.carryYds > T['7i'].still.carryYds * 0.84, f1(T['7i'].rough.carryYds)); // was 5-10% before the playtest tuning
check('bunker: driver is hopeless, SW ok', T.DR.bunk.carryYds < 110 && T.SW.bunk.carryYds > 65, `${f1(T.DR.bunk.carryYds)} / ${f1(T.SW.bunk.carryYds)}`);
let mono = true; let prev = 1e9;
for (const c of BAG) if (c.kind !== 'putter') { if (T[c.id].still.carryYds >= prev) mono = false; prev = T[c.id].still.carryYds; }
check('carries decrease through the bag', mono);

// ------------------------------------------------------------- accuracy / curve
console.log('\nACCURACY (lateral yds at rest, + = right). pro has seeded dispersion; relaxed halves + compresses.');
for (const id of ['DR', '7i', 'PW']) {
  const row = [];
  for (const a of [-1, -0.5, -0.2, 0, 0.2, 0.5, 1]) {
    const p = shot({ club: clubById(id), accuracy: a, _noError: false });
    const r = shot({ club: clubById(id), accuracy: a, _noError: false, mode: 'relaxed' });
    row.push(`${a.toFixed(1).padStart(4)}: ${f1(latYds(p))}/${f1(latYds(r))}`);
  }
  console.log(`${id.padEnd(3)} pro/relaxed  ` + row.join('  '));
}
const slice = shot({ club: clubById('DR'), accuracy: 0.6 });
const hook = shot({ club: clubById('DR'), accuracy: -0.6 });
check('driver slice (acc +0.6) curves right noticeably (>20 yds)', latCarry(slice) > 20, f1(latCarry(slice)));
check('driver hook (acc -0.6) goes left', latCarry(hook) < -20, f1(latCarry(hook)));
const sliceRel = shot({ club: clubById('DR'), accuracy: 0.6, mode: 'relaxed' });
check('relaxed mode reduces the slice clearly', latCarry(sliceRel) < latCarry(slice) * 0.7, f1(latCarry(sliceRel))); // 0.55 before the playtest tuning (relaxed was too easy)
// curve shape: starts near target line, bends right later
const mid = slice.frames.find((f) => f.t > slice.flightTime * 0.35).p.x;
check('slice bends late (curve, not just a push)', mid < latCarry(slice) * 0.9144 * 0.4, `x@35% ${mid.toFixed(1)} m vs land ${(latCarry(slice) * 0.9144).toFixed(1)} m`);

// ------------------------------------------------------------- power curve
console.log('\nPOWER CURVE (carry yds)');
for (const id of ['DR', '7i', 'SW', 'LW']) {
  const row = [0.2, 0.4, 0.6, 0.8, 1.0, 1.05].map((p) => `${p.toFixed(2)}:${f1(shot({ club: clubById(id), power: p }).carryYds)}`);
  console.log(`${id.padEnd(3)} ` + row.join('  '));
}
const half = shot({ club: clubById('SW'), power: 0.5 }).carryYds / T.SW.still.carryYds;
check('half power SW carries ~45-55% of full', half > 0.42 && half < 0.58, half.toFixed(2));

// ------------------------------------------------------------- greens: check / spin-back
console.log('\nGREEN LANDINGS (pro vs relaxed): roll after landing on a receptive green');
const greenWorld = makeTestWorld({ green: null, defaultSurface: SURF.GREEN });
for (const id of ['7i', 'PW', 'SW', 'LW']) {
  const p = simulateShot({ world: greenWorld, start: O, yaw: 0, club: id, power: 1, lie: SURF.FAIRWAY, mode: 'pro', _noError: true });
  const r = simulateShot({ world: greenWorld, start: O, yaw: 0, club: id, power: 1, lie: SURF.FAIRWAY, mode: 'relaxed', _noError: true });
  const pr = simulateShot({ world: greenWorld, start: O, yaw: 0, club: id, power: 1, lie: SURF.ROUGH, mode: 'pro', _noError: true });
  console.log(`${id.padEnd(3)} pro roll ${f1(p.totalYds - p.carryYds)}  relaxed roll ${f1(r.totalYds - r.carryYds)}  pro from rough (flier) roll ${f1(pr.totalYds - pr.carryYds)}`);
  if (id === 'SW') {
    check('pro SW spins back on the green', p.totalYds < p.carryYds, f1(p.totalYds - p.carryYds));
    check('relaxed SW checks but does not zip back far', r.totalYds - r.carryYds > -1.5, f1(r.totalYds - r.carryYds));
    check('flier from rough rolls more than from fairway', pr.totalYds - pr.carryYds > p.totalYds - p.carryYds);
  }
}

// ------------------------------------------------------------- hazards
const hazWorld = makeTestWorld({ green: null, surfaces: [
  { surf: SURF.BUNKER, x0: -20, x1: 20, z0: -160, z1: -130 },
  { surf: SURF.WATER, x0: -20, x1: 20, z0: -260, z1: -200 },
  { surf: SURF.GORSE, x0: -20, x1: 20, z0: -200, z1: -170 },
] });
const inBunker = simulateShot({ world: hazWorld, start: O, yaw: 0, club: '7i', power: 1, lie: SURF.TEE, mode: 'pro', _noError: true });
check('ball landing in a bunker stops almost dead', inBunker.restSurface === SURF.BUNKER && inBunker.totalYds - inBunker.carryYds < 3 && inBunker.events.some((e) => e.type === 'sand'),
  `${inBunker.restSurface} roll ${f1(inBunker.totalYds - inBunker.carryYds)}`);
const inWater = simulateShot({ world: hazWorld, start: O, yaw: 0, club: 'DR', power: 1, lie: SURF.TEE, mode: 'pro', _noError: true });
check('ball into the sea splashes and flags a penalty', inWater.events.some((e) => e.type === 'splash') && inWater.penalty === 'water', `${inWater.restSurface} ${inWater.penalty}`);
const inGorse = simulateShot({ world: hazWorld, start: O, yaw: 0, club: '4H', power: 1, lie: SURF.TEE, mode: 'pro', _noError: true });
const inGorseR = simulateShot({ world: hazWorld, start: O, yaw: 0, club: '4H', power: 1, lie: SURF.TEE, mode: 'relaxed', _noError: true });
check('gorse: lost in pro, playable in relaxed', inGorse.penalty === 'lost' && inGorseR.restSurface === SURF.GORSE && !inGorseR.penalty, `${inGorse.penalty} / ${inGorseR.penalty}`);

// ------------------------------------------------------------- putting
console.log('\nPUTTING');
const pin3 = { x: 0, z: -3 };
const pg = makeTestWorld({ green: { center: { x: 0, z: -3 }, radius: 30 }, pin: pin3 });
const hole3 = pg.holes[0].pin;
for (const mode of ['pro', 'relaxed']) {
  const pw = puttPowerFor({ world: pg, start: O, holePos: hole3, mode });
  const r = simulatePutt({ world: pg, start: O, yaw: 0, power: pw, holePos: hole3, mode });
  check(`${mode}: 3 m flat putt at puttPowerFor power (${pw.toFixed(3)}) drops`, r.holed, `rest ${r.rest.z.toFixed(2)}`);
  const miss = simulatePutt({ world: pg, start: O, yaw: 0, power: pw, holePos: hole3, mode, _ignoreCup: true });
  check(`${mode}: puttPowerFor rolls ~0.4 m past`, Math.abs(-miss.rest.z - 3.4) < 0.08, `${(-miss.rest.z).toFixed(2)} m`);
  const hard = simulatePutt({ world: pg, start: O, yaw: 0, power: 1, holePos: hole3, mode });
  check(`${mode}: max-power putt does not hole through the cup`, !hard.holed, `rest ${(-hard.rest.z).toFixed(1)} m`);
}
const flatG = makeTestWorld({ green: { center: { x: 0, z: 0 }, radius: 60 }, pin: { x: 50, z: 50 } });
const p1 = simulatePutt({ world: flatG, start: O, yaw: 0, power: 1, mode: 'pro' });
check('power 1 putt rolls ~25 m on a flat green', Math.abs(-p1.rest.z - 25) < 0.5, `${(-p1.rest.z).toFixed(2)} m`);
const p04 = simulatePutt({ world: flatG, start: O, yaw: 0, power: 0.4, mode: 'pro' });
check('putt distance is linear in power (0.4 -> 10 m)', Math.abs(-p04.rest.z - 10) < 0.3, `${(-p04.rest.z).toFixed(2)} m`);

// 5 m putt across a 2% slope: ground rises toward +x (east); putt heads north, must break west (left, -x)
const sl = makeTestWorld({ slope: { x: 0.02, z: 0 }, green: { center: { x: 0, z: -5 }, radius: 30 }, pin: { x: 0, z: -5 } });
const h5 = sl.holes[0].pin;
for (const mode of ['pro', 'relaxed']) {
  const pw = puttPowerFor({ world: sl, start: O, holePos: h5, mode });
  const r = simulatePutt({ world: sl, start: O, yaw: 0, power: pw, holePos: h5, mode, _ignoreCup: true });
  const nearHole = r.frames.reduce((b, f) => (Math.abs(f.p.z + 5) < Math.abs(b.p.z + 5) ? f : b));
  check(`${mode}: 5 m putt across 2% slope breaks downhill (left)`, nearHole.p.x < -0.05, `x at hole ${nearHole.p.x.toFixed(2)} m`);
  if (mode === 'pro') var breakPro = nearHole.p.x; else var breakRel = nearHole.p.x;
}
check('relaxed break is about half of pro', breakRel / breakPro > 0.35 && breakRel / breakPro < 0.65, (breakRel / breakPro).toFixed(2));
// aim up the slope by the break and it should drop
{
  const pw = puttPowerFor({ world: sl, start: O, holePos: h5, mode: 'pro' });
  let holedSome = false;
  for (let a = 0; a < 0.12 && !holedSome; a += 0.004) {
    const r = simulatePutt({ world: sl, start: O, yaw: a, power: pw, holePos: h5, mode: 'pro' });
    if (r.holed) holedSome = true;
  }
  check('aiming right of the hole on that slope can hole it', holedSome);
}
// uphill/downhill: puttPowerFor should compensate
const up = makeTestWorld({ slope: { x: 0, z: -0.03 }, green: { center: { x: 0, z: -6 }, radius: 30 }, pin: { x: 0, z: -6 } });
const pu = puttPowerFor({ world: up, start: O, holePos: up.holes[0].pin, mode: 'pro' });
const dn = makeTestWorld({ slope: { x: 0, z: 0.03 }, green: { center: { x: 0, z: -6 }, radius: 30 }, pin: { x: 0, z: -6 } });
const pd = puttPowerFor({ world: dn, start: O, holePos: dn.holes[0].pin, mode: 'pro' });
check('uphill putt needs more power than downhill', pu > pd * 1.3, `${pu.toFixed(3)} vs ${pd.toFixed(3)}`);
const pPath = previewPutt({ world: sl, start: O, yaw: 0, power: 0.3, holePos: h5, mode: 'relaxed' });
check('previewPutt returns a path', pPath.length > 5 && pPath[0] instanceof THREE.Vector3);
// putt from the fringe
const fr = makeTestWorld({ green: { center: { x: 0, z: -10 }, radius: 8 }, pin: { x: 0, z: -10 } });
const fstart = new THREE.Vector3(0, 0, -0.8); // 9.2 m from pin, on the fringe ring
check('fringe putt start is on fringe', fr.surfaceAt(0, -0.8) === SURF.FRINGE);
const fpw = puttPowerFor({ world: fr, start: fstart, holePos: fr.holes[0].pin, mode: 'pro' });
const fp = simulatePutt({ world: fr, start: fstart, yaw: 0, power: fpw, holePos: fr.holes[0].pin, mode: 'pro' });
check('putt from the fringe at puttPowerFor holes', fp.holed, `power ${fpw.toFixed(3)}`);

// ------------------------------------------------------------- termination / robustness
const bumpy = makeTestWorld({
  heightFn: (x, z) => 2 * Math.sin(x * 0.07) * Math.cos(z * 0.05) + 0.6 * Math.sin(x * 0.31 + z * 0.23) + 0.2 * Math.sin(x * 1.3),
  green: { center: { x: 0, z: -120 }, radius: 18 },
  surfaces: [{ surf: SURF.ROUGH, x0: 25, x1: 1e9, z0: -1e9, z1: 1e9 }, { surf: SURF.BUNKER, cx: -10, cz: -100, r: 6 }],
});
let maxDur = 0, allRest = true, nan = false;
const rng = (() => { let s = 12345; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
for (let i = 0; i < 300; i++) {
  const c = BAG[Math.floor(rng() * 13)];
  const r = simulateShot({ world: bumpy, start: new THREE.Vector3(rng() * 20 - 10, 0, rng() * 20), yaw: rng() - 0.5, club: c, power: 0.1 + rng(),
    accuracy: rng() * 2 - 1, lie: [SURF.TEE, SURF.ROUGH, SURF.FAIRWAY, SURF.BUNKER][i % 4], wind: { dir: rng() * 6.28, speed: rng() * 13 }, mode: i % 2 ? 'pro' : 'relaxed',
    holePos: bumpy.holes[0].pin });
  maxDur = Math.max(maxDur, r.duration);
  if (!r.events.some((e) => e.type === 'rest')) allRest = false;
  if (!Number.isFinite(r.rest.x + r.rest.y + r.rest.z)) nan = true;
}
for (let i = 0; i < 300; i++) {
  const r = simulatePutt({ world: bumpy, start: new THREE.Vector3(rng() * 30 - 15, 0, -120 + rng() * 30 - 15), yaw: rng() * 6.28, power: rng() * 1.05, holePos: bumpy.holes[0].pin, mode: i % 2 ? 'pro' : 'relaxed' });
  maxDur = Math.max(maxDur, r.duration);
  if (!Number.isFinite(r.rest.x + r.rest.y + r.rest.z)) nan = true;
}
check('600 random shots/putts on bumpy ground all terminate within 25 s sim time', maxDur <= 25.01 && allRest, `max ${maxDur.toFixed(2)} s`);
check('no NaNs', !nan);

const a1 = simulateShot({ world: bumpy, start: new THREE.Vector3(1, 0, 2), yaw: 0.1, club: '6i', power: 0.93, accuracy: 0.17, lie: SURF.FAIRWAY, wind: { dir: 1, speed: 6 }, mode: 'pro' });
const a2 = simulateShot({ world: bumpy, start: new THREE.Vector3(1, 0, 2), yaw: 0.1, club: '6i', power: 0.93, accuracy: 0.17, lie: SURF.FAIRWAY, wind: { dir: 1, speed: 6 }, mode: 'pro' });
check('deterministic (same inputs -> same rest)', a1.rest.equals(a2.rest));
const pv = previewShotLanding({ world: flat, start: O, yaw: 0, club: '7i', power: 1, lie: SURF.TEE, wind: null, mode: 'pro' });
check('previewShotLanding matches a pure strike', Math.abs(pv.landing.z - T['7i'].still.landing.z) < 0.01);
const fr60 = T.DR.still.frames;
const dts = fr60.slice(1, 50).map((f, i) => f.t - fr60[i].t);
check('frames sampled at ~60 fps', dts.every((d) => Math.abs(d - 1 / 60) < 1e-6));

// chip-in / flagstick
const chipW = makeTestWorld({ green: { center: { x: 0, z: -30 }, radius: 15 }, pin: { x: 0, z: -30 } });
let chipIns = 0, flags = 0;
for (let p = 0.25; p <= 0.6; p += 0.005) {
  const r = simulateShot({ world: chipW, start: O, yaw: 0, club: 'SW', power: p, lie: SURF.FAIRWAY, mode: 'relaxed', _noError: true, holePos: chipW.holes[0].pin });
  if (r.holed) chipIns++; if (r.hitFlagstick) flags++;
}
check('chip-ins are possible', chipIns > 0, `${chipIns} holed, ${flags} flag hits over 70 powers`);

// ------------------------------------------------------------- club suggestion
console.log('\nSUGGEST CLUB');
const sg = (o) => { const s = suggestClub(o); return `${s.club.id} (plays ${s.playsLikeYds})`; };
const cases = [
  { distanceYds: 150, lie: SURF.FAIRWAY },
  { distanceYds: 150, lie: SURF.FAIRWAY, windAlongMps: -5 },
  { distanceYds: 150, lie: SURF.FAIRWAY, windAlongMps: 5 },
  { distanceYds: 150, lie: SURF.FAIRWAY, elevationDeltaM: 10 },
  { distanceYds: 150, lie: SURF.ROUGH },
  { distanceYds: 150, lie: SURF.BUNKER },
  { distanceYds: 60, lie: SURF.BUNKER },
  { distanceYds: 150, lie: SURF.DEEP_ROUGH },
  { distanceYds: 380, lie: SURF.TEE, par: 4 },
  { distanceYds: 380, lie: SURF.TEE, par: 4, hazardYds: 235 },
  { distanceYds: 160, lie: SURF.TEE, par: 3 },
  { distanceYds: 250, lie: SURF.ROUGH },
  { distanceYds: 250, lie: SURF.FAIRWAY },
  { distanceYds: 12, lie: SURF.FRINGE },
  { distanceYds: 40, lie: SURF.FAIRWAY },
];
for (const c of cases) console.log(`  ${JSON.stringify(c).padEnd(80)} -> ${sg(c)}`);
check('150 fairway still -> 7i', suggestClub(cases[0]).club.id === '7i');
check('headwind -> more club', BAG.indexOf(suggestClub(cases[1]).club) < BAG.indexOf(suggestClub(cases[0]).club));
check('never driver from rough or bunker', ![SURF.ROUGH, SURF.BUNKER, SURF.DEEP_ROUGH].some((lie) => suggestClub({ distanceYds: 300, lie }).club.id === 'DR'));
check('par 4 tee, no hazard -> driver', suggestClub(cases[8]).club.id === 'DR');
check('par 4 tee, hazard at 235 -> lays up short of it', BAG.indexOf(suggestClub(cases[9]).club) > 0 && suggestClub(cases[9]).club.totalYds <= 227);
check('putter from the fringe when close', suggestClub(cases[13]).club.id === 'PT');
check('playsLike: 10 m uphill adds ~10 yds', Math.abs(playsLike({ distanceYds: 150, elevationDeltaM: 10 }) - 160) <= 1);

// ------------------------------------------------------------- timing
const N = 200;
let t0 = performance.now();
for (let i = 0; i < N; i++) simulateShot({ world: flat, start: O, yaw: 0, club: 'DR', power: 1, accuracy: 0.1, lie: SURF.TEE, wind: HEAD, mode: 'pro' });
const tDr = (performance.now() - t0) / N;
t0 = performance.now();
for (let i = 0; i < N; i++) simulateShot({ world: bumpy, start: O, yaw: 0, club: '7i', power: 1, accuracy: 0.1, lie: SURF.TEE, wind: HEAD, mode: 'pro' });
const t7 = (performance.now() - t0) / N;
t0 = performance.now();
for (let i = 0; i < N; i++) simulatePutt({ world: flatG, start: O, yaw: 0, power: 1, mode: 'pro' });
const tP = (performance.now() - t0) / N;
t0 = performance.now();
for (let i = 0; i < 50; i++) puttPowerFor({ world: sl, start: O, holePos: h5, mode: 'pro' });
const tPP = (performance.now() - t0) / 50;
console.log(`\nTIMING: driver shot ${tDr.toFixed(2)} ms, 7i on bumpy ground ${t7.toFixed(2)} ms, 25 m putt ${tP.toFixed(2)} ms, puttPowerFor ${tPP.toFixed(2)} ms`);
check('full shot simulation < 5 ms', tDr < 5 && t7 < 5);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
