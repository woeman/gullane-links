// The golfer's swing as pure numbers: no three.js, so it can be tested in node.
//
// A pose is a set of channels (see CHANNELS). The backswing is a function of how far the player has pulled. From the
// strike on, each channel runs through its own keys on one clock with impact at 0, which gives the order of a real
// swing: hips, chest, arms, then the wrists last. Every channel stays smooth through impact.

export const CHANNELS = [
  'hx', 'hy', 'hz',        // pelvis offset (m)
  'hry', 'hrz',            // pelvis turn (+ = towards the target) and side tilt
  'sx', 'sy', 'sz',        // spine: bend, chest turn on top of the pelvis, side bend
  'arm',                   // arms round the swing plane (+ = back)
  'px', 'py', 'pz',        // hands, relative to the address position
  'wr', 'wp',              // wrist hinge, and how far the club wraps behind the shoulder
  'imp',                   // 1 = club exactly where it meets the ball
  'exL', 'exR',            // how straight the lead / trail arm is held
  'fr', 'fry', 'fly',      // trail heel lift, trail foot turn, lead foot turn
  'kr',                    // trail knee drives in
  'gaze',                  // 0 = ball, 1 = down the fairway
];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const pose = (o) => { const p = {}; for (const c of CHANNELS) p[c] = o[c] ?? 0; return p; };

const BEND = -0.44;      // spine angle at address
const PUTT_BEND = -0.58;
export const TIMING = { full: 0.28, putt: 0.30, settle: 0.42 };

export const addressPose = (putting) => pose({ sx: putting ? PUTT_BEND : BEND, imp: 0 });

// b: 0 at address, 1 at the top. The chest leads the hips, and the wrists set early.
export function backswingPose(b, out = {}) {
  const k = clamp(b, 0, 1.08); const turn = k * (2 - k) * 0.35 + k * 0.65;
  for (const c of CHANNELS) out[c] = 0;
  out.hx = 0.030 * smooth(k); out.hry = -0.60 * k * k * (1.6 - 0.6 * k); out.hrz = -0.05 * k;
  out.sx = BEND + 0.03 * k; out.sy = -0.86 * turn; out.sz = -0.07 * k;
  out.arm = 1.98 * k; out.px = -0.02 * k; out.py = 0.14 * k * k; out.pz = 0.01 * k;
  out.wr = 1.86 * smooth(0.10 + 0.90 * k) * Math.min(1, k * 4); out.wp = 0.24 * k;
  out.exL = smooth(k * 3) * (1 - 0.15 * k);
  out.kr = -0.05 * k;
  return out;
}

// Where the body is as the club meets the ball: hips well open, chest a little open, weight on the front foot.
const impactPose = (body) => pose({
  hx: -0.072 * body, hy: 0.008 * body, hry: 0.62 * body, hrz: 0.04 * body, sx: BEND + 0.01, sy: -0.30 * body, sz: 0.10 * body,
  arm: 0, imp: 1, fr: 0.30 * body, fry: -0.05 * body, kr: 0.42 * body,
});
// Both arms long, club chasing the ball down the line
const EXTEND = pose({
  hx: -0.100, hy: 0.014, hry: 0.98, hrz: 0.05, sx: -0.38, sy: -0.02, sz: 0.10, arm: -0.92, px: 0.02, py: 0.01, wr: -0.42,
  exL: 0.6, exR: 1, fr: 0.52, fry: 0.02, kr: 0.62, fly: 0.10, gaze: 0.10,
});
// Lead arm folds, chest comes through
const WRAP = pose({
  hx: -0.118, hy: 0.022, hry: 1.26, hrz: 0.05, sx: -0.20, sy: 0.24, sz: 0.09, arm: -1.78, px: 0.09, py: 0.05, pz: 0.03, wr: -1.10, wp: 0.24,
  exR: 0.45, fr: 0.80, fry: 0.06, kr: 0.72, fly: 0.22, gaze: 0.65,
});
// Tall and balanced, facing the target
const FINISH = pose({
  hx: -0.128, hy: 0.026, hz: -0.010, hry: 1.40, hrz: 0.04, sx: -0.03, sy: 0.34, sz: 0.05, arm: -2.42, px: 0.15, py: 0.11, pz: 0.08, wr: -1.78, wp: 0.46,
  fr: 0.96, fry: 0.08, kr: 0.72, fly: 0.28, gaze: 1,
});

// Cubic Hermite between two keys
function hermite(a, b, ma, mb, dt, u) {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * dt * ma + (3 * u2 - 2 * u3) * b + (u3 - u2) * dt * mb;
}
// Slope at a key from its neighbours: weighted mean, flat at a turning point, so nothing overshoots.
function slope(s0, s1) { if (s0 * s1 <= 0) return 0; const m = (s0 + s1) / 2; const cap = 3 * Math.min(Math.abs(s0), Math.abs(s1)); return clamp(m, -cap, cap); }

// Plan a full swing from the pose the player struck from.
// from: pose at the top; power 0..1.05. at(t, out) gives the pose t seconds from impact (t < 0 is the downswing).
export function planSwing(from, power) {
  const D = TIMING.full; const p = clamp(power, 0.05, 1.05); const body = mix(0.35, 1, smooth(p));
  const I = impactPose(body); const speed = mix(0.45, 1, clamp(p / 0.8, 0, 1));
  const reach = TIMING.settle * mix(0.22, 1, smooth((p - 0.1) / 0.7)); // a chip stops with the club low
  // delivery: hips almost through, chest half way, arms dropping, wrists still set
  const late = { hx: 0.95, hy: 0.6, hry: 0.72, hrz: 0.6, sx: 0.5, sy: 0.30, sz: 0.4, arm: 0.60, px: 0.6, py: 0.7, pz: 0.6, wr: 0.10, wp: 0.45, exL: 0.35, fr: 0.45, fry: 0.4, kr: 0.6 };
  const early = { hx: 0.45, hry: 0.24, hrz: 0.2, sx: 0.1, sy: 0.02, sz: 0.1, arm: 0.16, px: 0.1, py: 0.15, pz: 0.1, wr: -0.03, exL: 0, fr: 0.06, kr: 0.2 };
  const at = (tbl) => { const o = {}; for (const c of CHANNELS) o[c] = mix(from[c], I[c], tbl[c] ?? 0); o.imp = 0; return o; };
  const T = [-D, -D * 0.64, -D * 0.30, 0, 0.085, 0.20, TIMING.settle];
  const K = [from, at(early), at(late), I, EXTEND, WRAP, FINISH];
  const M = K.map(() => ({}));
  for (const c of CHANNELS) {
    for (let i = 0; i < K.length; i++) {
      if (i === 0 || i === K.length - 1) { M[i][c] = 0; continue; }
      const s0 = (K[i][c] - K[i - 1][c]) / (T[i] - T[i - 1]); let s1 = (K[i + 1][c] - K[i][c]) / (T[i + 1] - T[i]);
      if (i === 3) s1 *= speed; // real seconds, so the speed carries through the ball
      M[i][c] = slope(s0, s1);
    }
  }
  return {
    impact: I,
    done: (3 * reach) / speed,
    at(t, out = {}) {
      // after impact the clock eases off towards `reach`, so any length of swing settles gently
      let q = t;
      if (t > 0) { const r = clamp(1 - (speed * t) / (3 * reach), 0, 1); q = reach * (1 - r * r * r); }
      let i = 0; while (i < T.length - 2 && q > T[i + 1]) i++;
      const dt = T[i + 1] - T[i]; const u = clamp((q - T[i]) / dt, 0, 1);
      for (const c of CHANNELS) {
        const ma = i === 3 ? M[i][c] / speed : M[i][c]; // back to the eased clock after impact
        out[c] = hermite(K[i][c], K[i + 1][c], ma, M[i + 1][c], dt, u);
      }
      return out;
    },
  };
}

// Putting: the shoulders rock, the head and hips stay still. a: stroke angle, + = back.
export function puttPose(a, gaze, out = {}) {
  for (const c of CHANNELS) out[c] = 0;
  out.sx = PUTT_BEND; out.arm = a; out.sz = -a * 0.16; out.gaze = gaze; out.imp = 0;
  return out;
}
export const puttBack = (p) => 0.62 * clamp(p, 0, 1.05);
export function planPutt(fromAngle, power) {
  const D = TIMING.putt; const A = Math.max(fromAngle, 0.10 + 0.40 * clamp(power, 0, 1)); const w = Math.PI / 2 / D;
  const thru = A * 0.85; const T = thru / (A * w); // same speed either side of the ball
  return {
    from: A, done: T * 3,
    angle(t) { if (t < 0) return A * Math.sin(-t * w); const r = clamp(1 - t / (3 * T), 0, 1); return -thru * (1 - r * r * r); },
  };
}
