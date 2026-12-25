// Dynamic resolution. Watches the real time between frames and nudges the pixel ratio so play stays near 60 fps:
// down quickly when frames are late, back up slowly when there is room. If going down does not help, the phone is
// limited by something else (battery saver caps many phones at 30 fps), so the sharpness is given back.
// Pure logic with no DOM or three.js, so it can be tested in node (perf-governor.test.js).
const WINDOW = 0.75;       // seconds per measurement
const SLOW = 1 / 50;       // average frame time that counts as late
const FULL = 1 / 56;       // average frame time that counts as full speed
const STEP = 0.85;         // pixel ratio change per step
const SETTLE = 0.15;       // ignored after a change: resizing buffers costs a frame or two
const HITCH = 0.25;        // longer gaps are tab switches or loading, not drawing speed
const UP_AFTER = 5;        // seconds of full speed before trying a sharper picture

/**
 * getRatio() / setRatio(r): the pixel ratio in use. min, max: its limits.
 * onExhausted(): called once when the lowest ratio is still well below 40 fps (drop effects instead).
 */
export function createPerfGovernor({ getRatio, setRatio, min, max, onExhausted, onChange }) {
  let sum = 0, n = 0, settle = 2, slowRuns = 0, fastTime = 0;
  let descent = null;      // { ratio, avg, steps }: where the current run of steps down started
  let trial = null;        // ratio to return to if a step up turns out too slow
  let upWait = UP_AFTER;   // grows after every failed step up
  let accepted = 0;        // frame time accepted as this device's limit (0 = none)
  let exhausted = false;

  const apply = (r) => { setRatio(r); settle = SETTLE; slowRuns = 0; fastTime = 0; onChange?.(r); };

  function judge(avg) {
    const r = getRatio();
    if (avg > SLOW) {
      fastTime = 0;
      if (trial !== null) { const back = trial; trial = null; upWait = Math.min(600, upWait * 4); apply(back); return; }
      if (accepted && avg < accepted * 1.25) return;
      if (accepted) { accepted = 0; descent = null; }
      if (++slowRuns < 2 && !descent) return; // one slow spell can be a passing hiccup
      if (!descent) descent = { ratio: r, avg, steps: 0 };
      else if (descent.steps >= 3 && avg > descent.avg * 0.93) {
        // well under half the pixels and no faster: not the drawing. Restore the picture and stop hunting.
        accepted = avg; const back = descent.ratio; descent = null; apply(back); return;
      }
      if (r > min + 0.01) { descent.steps++; upWait = Math.max(upWait, 20); apply(Math.max(min, r * STEP)); return; }
      if (!exhausted && avg > 1 / 40) { exhausted = true; onExhausted?.(); settle = SETTLE; }
      accepted = avg; descent = null;
      return;
    }
    slowRuns = 0; descent = null; accepted = 0;
    if (avg > FULL) { fastTime = 0; trial = null; return; }
    fastTime += WINDOW;
    if (trial !== null && fastTime >= 3) trial = null; // the sharper picture holds
    if (fastTime >= upWait && r < max - 0.01) { const from = r; apply(Math.min(max, r / STEP)); trial = from; }
  }

  return {
    // dt: seconds since the previous frame. hold: true while a swing is in progress (never change anything then).
    push(dt, hold = false) {
      if (dt > HITCH) return;
      if (settle > 0) { settle -= dt; return; }
      if (hold) { sum = 0; n = 0; return; }
      sum += dt; n++;
      if (sum < WINDOW) return;
      const avg = sum / n; sum = 0; n = 0;
      judge(avg);
    },
    // new scene: ignore its first seconds
    reset() { sum = 0; n = 0; settle = 2; slowRuns = 0; fastTime = 0; descent = null; trial = null; accepted = 0; },
    get state() { return { accepted, exhausted, upWait, descending: !!descent }; },
  };
}
