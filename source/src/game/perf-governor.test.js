// Run from the app root:  node src/game/perf-governor.test.js
import { createPerfGovernor } from './perf-governor.js';

let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };

// A device whose frame costs cpu + gpu * ratio^2 (ms), shown on a screen that refreshes every `vsync` ms.
function run({ cpu = 3, gpu, vsync = 16.67, cap = 0, start = 1.5, min = 0.8, max = 2, secs = 60, hold = () => false }) {
  let ratio = start, t = 0, acc = 0, exhausted = 0, changes = 0; const log = [];
  const gov = createPerfGovernor({ getRatio: () => ratio, setRatio: (r) => { ratio = r; changes++; log.push([+t.toFixed(1), +r.toFixed(2)]); }, min, max, onExhausted: () => { exhausted++; } });
  let frames = 0, lateFrames = 0;
  while (t < secs) {
    // the picture appears on the next refresh after the work is done (work may overlap, so slightly slow devices alternate)
    const work = Math.max(cpu + (typeof gpu === 'function' ? gpu(t) : gpu) * ratio * ratio, cap || 0);
    acc += work; const shown = Math.max(vsync, Math.ceil((acc - 0.001) / vsync) * vsync); acc = Math.max(0, acc - shown);
    if (t > secs / 2) { frames++; if (shown > vsync * 1.01) lateFrames++; }
    t += shown / 1000; gov.push(shown / 1000, hold(t));
  }
  return { ratio, exhausted, changes, late: lateFrames / Math.max(1, frames), log, gov };
}

let r = run({ gpu: 3 });
check('fast phone climbs to the sharpest picture', r.ratio > 1.99 && r.late < 0.01, JSON.stringify(r.log));
r = run({ gpu: 12 });
check('slow phone settles at 60 fps with a softer picture', r.ratio < 1.2 && r.ratio >= 0.8 && r.late < 0.05, `ratio ${r.ratio.toFixed(2)}, late ${(r.late * 100).toFixed(1)}%`);
r = run({ gpu: 6.5, secs: 300 });
check('borderline phone does not keep hunting', r.changes <= 8 && r.late < 0.05, JSON.stringify(r.log));
r = run({ gpu: 3, cap: 33.3, secs: 40 });
check('30 fps battery saver: sharpness is given back', Math.abs(r.ratio - 1.5) < 0.01 && !r.exhausted, JSON.stringify(r.log));
r = run({ gpu: 60 });
check('very slow phone: lowest ratio, effects dropped once', r.ratio < 0.81 && r.exhausted === 1, JSON.stringify(r.log));
r = run({ gpu: (t) => (t > 15 ? 14 : 5), secs: 80 });
check('phone that heats up mid-round steps down', r.ratio < 1.2 && r.late < 0.05, JSON.stringify(r.log));
r = run({ gpu: 30, hold: () => true, secs: 20 });
check('nothing changes during a swing', r.changes === 0);
r = run({ gpu: 1.9, vsync: 11.11 });
check('90 Hz phone climbs too', r.ratio > 1.99);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
