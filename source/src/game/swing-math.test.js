// Run from the app root:  node src/game/swing-math.test.js
import { DRAG_TUNING, powerFromPull, flickStart, upSpeed, crossing, flickAngle, accuracyFromAngle, aimGain, flickSpeed } from './swing-math.js';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// A thumb: pulls down `pull` px, holds, then flicks up with a natural speed-up. Directions are degrees from vertical.
function thumb({ pull = 180, pullDeg = 0, flickDeg = 0, hold = 120, flickMs = 110, hz = 120, noise = 0.4, over = 40 }) {
  const out = []; const dt = 1000 / hz; const R = Math.PI / 180; let t = 0;
  const add = (x, y) => { out.push({ x: Math.round((200 + x + (rnd() - 0.5) * noise) * 3) / 3, y: Math.round((400 + y + (rnd() - 0.5) * noise) * 3) / 3, t }); t += dt; };
  for (let u = 0; u < 1; u += dt / 450) { const e = u * u * (3 - 2 * u); add(-Math.tan(pullDeg * R) * pull * e, pull * e); }
  const bx = -Math.tan(pullDeg * R) * pull;
  if (noise) for (let h = 0; h < hold; h += dt) add(bx, pull); else { add(bx, pull); t += hold; }
  for (let u = dt / flickMs; u < 1.001; u += dt / flickMs) { const e = u ** 1.8 * (pull + over); add(bx + Math.tan(flickDeg * R) * e, pull - e); }
  return out;
}
// plays the samples the way swing.js does; returns the shot
function play(samples, mode = 'relaxed', range = 210) {
  const tune = DRAG_TUNING[mode], start = samples[0]; const seen = []; let b = null;
  for (const s of samples) {
    const prev = seen[seen.length - 1]; if (prev && prev.x === s.x && prev.y === s.y) continue; // no event without movement
    seen.push(s); if (seen.length < 2) continue;
    if (!b && upSpeed(seen) > flickSpeed(0)) { const f = flickStart(seen), p = f.y - start.y; if (p > 20 && upSpeed(seen) > flickSpeed(p) && f.y - s.y > Math.min(12, p * 0.4)) b = f; }
    if (b && s.y <= start.y) { const c = crossing(prev, s, start.y); return { power: powerFromPull(b.y - start.y, range), acc: accuracyFromAngle(flickAngle(start, b, c, tune), tune), t: c.t - b.t }; }
  }
  const end = seen[seen.length - 1]; // the thumb left the glass on the way up
  if (b && b.y - end.y > (b.y - start.y) * 0.4) return { power: powerFromPull(b.y - start.y, range), acc: accuracyFromAngle(flickAngle(start, b, end, tune), tune), t: end.t - b.t };
  return null;
}

for (const hz of [60, 120, 240]) for (const hold of [0, 150]) {
  let worst = 0, missed = 0;
  for (let i = 0; i < 200; i++) { const pull = 60 + rnd() * 150; const r = play(thumb({ pull, hz, hold, flickMs: 70 + rnd() * 160 })); if (!r) { missed++; continue; } worst = Math.max(worst, Math.abs(r.power - powerFromPull(pull, 210))); }
  check(`power is what the gauge showed (${hz} Hz, ${hold ? 'with' : 'no'} pause)`, !missed && worst < 0.02, `worst ${(worst * 100).toFixed(1)}%, missed ${missed}/200`);
}
for (const hz of [20, 60, 120]) {
  let worst = 0; // most phones send nothing at all while the thumb is still
  for (let i = 0; i < 100; i++) { const pull = 60 + rnd() * 150; const r = play(thumb({ pull, hz, noise: 0, hold: 150, flickMs: (hz === 20 ? 300 : 70) + rnd() * 160 })); worst = Math.max(worst, r ? Math.abs(r.power - powerFromPull(pull, 210)) : 1); }
  check(`power survives a completely still pause (${hz} Hz)`, worst < (hz === 20 ? 0.06 : 0.01), `worst ${(worst * 100).toFixed(1)}%`);
}
{
  let worst = 0, missed = 0; // a stuttering phone: 40 to 60 ms go missing in the middle of the flick
  for (let i = 0; i < 200; i++) {
    const pull = 100 + rnd() * 100, s = thumb({ pull, hold: 150, flickMs: 180 }); const cut = s.length - 16 + Math.floor(rnd() * 5);
    s.splice(cut, 5 + Math.floor(rnd() * 2)); const r = play(s); if (!r) { missed++; continue; } worst = Math.max(worst, Math.abs(r.power - powerFromPull(pull, 210)));
  }
  check('a stutter during the flick does not change the power', !missed && worst < 0.03, `worst ${(worst * 100).toFixed(1)}%, missed ${missed}/200`);
}
const acc = (o, m) => play(thumb(o), m).acc;
check('slanted pull, flicked straight up, is straight', Math.abs(acc({ pullDeg: 12 })) < 0.05);
check('slanted pull, flicked back along it, is straight', Math.abs(acc({ pullDeg: 12, flickDeg: 12 })) < 0.05);
check('pro is stricter about the same slant', Math.abs(acc({ pullDeg: 15, flickDeg: 15 }, 'pro')) > 0.05);
check('a flick 15 degrees right goes right', acc({ flickDeg: 15 }) > 0.08 && acc({ flickDeg: 15 }, 'pro') > 0.3);
check('left and right are mirror images', Math.abs(acc({ flickDeg: -20, noise: 0 }) + acc({ flickDeg: 20, noise: 0 })) < 1e-6);
const short = []; for (let i = 0; i < 100; i++) short.push(Math.abs(play(thumb({ pull: 35, noise: 3, over: 20 }), 'relaxed')?.acc ?? 1));
check('a shaky short chip stays straight in relaxed', short.filter((a) => a > 0.05).length <= 3, `${short.filter((a) => a > 0.05).length}/100 off line`);
const dec = [...thumb({ pull: 200, noise: 0 }).slice(0, 56)]; for (let i = 1; i <= 100; i++) { const l = dec[dec.length - 1]; dec.push({ x: l.x, y: l.y - 0.6, t: l.t + 8.33 }); }
check('easing the pull back slowly is not a flick', upSpeed(dec) < flickSpeed(0));
check('a gentle short putt is played', (() => { const r = play(thumb({ pull: 37, over: 12, flickMs: 260 })); return r && Math.abs(r.power - 37 / 210) < 0.02; })());
const eased = dec[dec.length - 1]; for (let i = 1; i <= 12; i++) { const l = dec[dec.length - 1]; dec.push({ x: l.x, y: l.y - 3 * i, t: l.t + 8.33 }); }
check('a flick after easing back starts from the eased power', Math.abs(flickStart(dec).y - eased.y) < 3);
check('the pull rests on 100%', powerFromPull(210, 210) === 1 && powerFromPull(221, 210) === 1 && powerFromPull(230, 210) > 1 && powerFromPull(400, 210) === 1.05);
check('accuracy grows smoothly and tops out', [0, 4, 8, 8.1, 15, 25, 38, 60].map((d) => accuracyFromAngle(d, DRAG_TUNING.relaxed)).every((v, i, a) => i === 0 || v >= a[i - 1]) && accuracyFromAngle(60, DRAG_TUNING.relaxed) === 1);
check('slow drags aim finely', aimGain(0) < 0.5 && aimGain(2) > 1);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
