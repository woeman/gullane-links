// The arithmetic behind the drag swing, kept free of the DOM so it can be tested in node (swing-math.test.js).
// Screen coordinates: x right, y down, in CSS pixels; t in milliseconds.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = 180 / Math.PI;

// sweetDeg: this far off line is still dead straight. maxDeg: a full miss. pathDeg: how far a slanted pull may tilt
// the line that counts as straight. jitterPx: sideways wobble a fingertip can't avoid (matters on short chips and putts).
export const DRAG_TUNING = {
  relaxed: { sweetDeg: 8, maxDeg: 38, pathDeg: 16, jitterPx: 4, curve: 1.25 },
  pro: { sweetDeg: 3, maxDeg: 25, pathDeg: 7, jitterPx: 2, curve: 1 },
};

// ---------- power ----------
export const FULL_DETENT = 0.06; // the pull "rests" on 100% for this much of the range, so a full swing is easy to hit
export function powerFromPull(pull, range) {
  const u = Math.max(0, pull) / range;
  if (u <= 1) return u;
  return 1 + Math.min(0.05, Math.max(0, u - 1 - FULL_DETENT) * 0.25);
}

// ---------- where the flick began ----------
const SLOW = 0.15;  // px/ms: slower than this is adjusting the power, not flicking
const SPAN = 12;    // ms: fingertip samples are noisy, so speeds are measured over at least this long
const REST = 28;    // ms without any movement: the thumb was holding still

// samples: [{ x, y, t }], oldest first, ending in an upward movement. Returns the sample at which the thumb set off,
// so the power is what the gauge showed before the flick and not a few percent less.
export function flickStart(samples) {
  let i = samples.length - 1;
  const slow = clamp(upSpeed(samples) * 0.15, 0.03, SLOW); // a gentle putt also sets off gently
  while (i > 0) {
    const s = samples[i], p = samples[i - 1];
    if (p.y < s.y) break; // was still going down
    if (s.t - p.t > REST) { // no points for a while: the thumb was held still, unless it was already on its way up (a stutter)
      if (i > 1 && upSpeed(samples.slice(0, i)) > slow) { i--; continue; }
      // points this far apart also hide the gentle start of the flick, so step back over the last few pixels
      let k = i - 1; while (k > 0 && samples[k - 1].y > samples[k].y && samples[k - 1].y - samples[k].y < 8) k--;
      return { x: samples[k].x, y: samples[k].y, t: s.t - 8 };
    }
    let j = i - 1;
    while (j > 0 && s.t - samples[j].t < SPAN && samples[j].t - samples[j - 1].t <= REST) j--; // never across a rest
    const v = (samples[j].y - s.y) / Math.max(1, s.t - samples[j].t);
    if (v < slow) break;
    i--;
  }
  // the speed test can stop a sample or two late: take the lowest point just around it
  let best = samples[i];
  for (let k = i - 1; k >= 0 && samples[i].t - samples[k].t <= SPAN; k--) if (samples[k].y > best.y) best = samples[k];
  return best;
}

// How fast (px/ms) an upward move must be to count as a flick. A short putt is a small, gentle movement, a drive is not.
export const flickSpeed = (pull) => clamp(pull / 300, 0.17, 0.35);

// upward speed in px/ms over the last `ms`
export function upSpeed(samples, ms = 40) {
  const now = samples[samples.length - 1]; let i = samples.length - 1;
  while (i > 0 && now.t - samples[i - 1].t <= ms) i--;
  if (i === samples.length - 1 && i > 0) i--;
  return (samples[i].y - now.y) / Math.max(1, now.t - samples[i].t);
}

// The point where the move from a to b crosses the height y.
export function crossing(a, b, y) {
  if (a.y <= y || b.y >= y || a.y === b.y) return b;
  const u = (a.y - y) / (a.y - b.y);
  return { x: a.x + (b.x - a.x) * u, y, t: a.t + (b.t - a.t) * u };
}

// ---------- direction ----------
// Degrees off line, + = right. A thumb swings around its joint, so few people pull straight down: anything between
// straight up and back along your own pull counts as straight (up to pathDeg of tilt).
export function flickAngle(start, bottom, end, tune) {
  const dy = Math.max(1, bottom.y - end.y);
  const ang = Math.atan2(end.x - bottom.x, dy) * DEG;
  const pull = clamp(Math.atan2(start.x - bottom.x, Math.max(1, bottom.y - start.y)) * DEG, -tune.pathDeg, tune.pathDeg);
  const lo = Math.min(0, pull), hi = Math.max(0, pull);
  const off = ang > hi ? ang - hi : ang < lo ? ang - lo : 0;
  const wobble = Math.atan2(tune.jitterPx, dy) * DEG;
  return Math.sign(off) * Math.max(0, Math.abs(off) - wobble);
}

// Accuracy -1..1 (0 = pure). Inside the sweet spot at most 0.04, then growing to a full miss at maxDeg.
export function accuracyFromAngle(deg, tune) {
  const a = Math.abs(deg);
  if (a <= tune.sweetDeg) return (deg / tune.sweetDeg) * 0.04;
  return Math.sign(deg) * (0.04 + 0.96 * clamp((a - tune.sweetDeg) / (tune.maxDeg - tune.sweetDeg), 0, 1) ** tune.curve);
}

// ---------- aiming ----------
// Slow drags aim finely, quick ones turn faster. pxPerMs: speed of the drag.
export const aimGain = (pxPerMs) => clamp(0.4 + pxPerMs * 1.2, 0.4, 1.2);
