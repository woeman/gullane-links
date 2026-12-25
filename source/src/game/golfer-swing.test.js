// Golfer motion checks. Run with: node src/game/golfer-swing.test.js
import assert from 'node:assert/strict';
import { CHANNELS, TIMING, backswingPose, planSwing, planPutt, puttBack } from './golfer-swing.js';
import { REACTIONS, pickReaction } from './golfer-reactions.js';

let n = 0; const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const DT = 1 / 240;

for (const [power, limit] of [[1, 1], [0.6, 1], [0.2, 1], [1.05, 1]]) {
  test(`swing at ${power}: starts at the top, meets the ball, never jumps`, () => {
    const top = { ...backswingPose(power) }; const plan = planSwing(top, power); const out = {};
    plan.at(-TIMING.full, out); for (const c of CHANNELS) assert.ok(Math.abs(out[c] - top[c]) < 1e-9, c);
    plan.at(0, out); assert.ok(Math.abs(out.imp - 1) < 1e-9); assert.ok(Math.abs(out.arm) < 1e-9);
    let prev = null; let prevV = null; let worst = 0;
    for (let t = -TIMING.full; t < plan.done + 0.2; t += DT) {
      const p = { ...plan.at(t) };
      for (const c of CHANNELS) assert.ok(Number.isFinite(p[c]), c);
      if (prev) { const v = (p.arm - prev.arm) / DT; if (prevV !== null) worst = Math.max(worst, Math.abs(v - prevV)); prevV = v; }
      prev = p;
    }
    assert.ok(worst < 3 * limit, `arm speed changes by ${worst.toFixed(2)} rad/s in one 240 Hz step`);
  });
}

test('the hips lead, the wrists come last', () => {
  const top = { ...backswingPose(1) }; const plan = planSwing(top, 1); const mid = plan.at(-TIMING.full * 0.4, {});
  const done = (c) => (mid[c] - top[c]) / (plan.impact[c] - top[c]);
  assert.ok(done('hry') > done('sy') && done('hry') > done('arm') && done('arm') > done('wr'));
});

test('a chip finishes lower than a drive', () => {
  const end = (p) => { const plan = planSwing({ ...backswingPose(p) }, p); return plan.at(plan.done + 1, {}).arm; };
  assert.ok(end(0.2) > -1.3 && end(1) < -2.3);
});

test('putt: same speed either side of the ball', () => {
  const plan = planPutt(puttBack(0.5), 0.5); const h = 1e-3;
  assert.ok(Math.abs(plan.angle(0)) < 1e-9);
  const before = (plan.angle(-1e-9) - plan.angle(-h)) / h, after = (plan.angle(h) - plan.angle(0)) / h;
  assert.ok(Math.abs(before - after) < 0.05 * Math.abs(before));
});

test('reactions: keys in order, both hands within reach', () => {
  for (const [name, def] of Object.entries(REACTIONS)) {
    let t = 0;
    for (const k of def.keys) {
      assert.ok(k.t > t, `${name} key order`); t = k.t;
      for (const [hand, x] of [[k.lead, -0.174], [k.trail, 0.174]]) assert.ok(Math.hypot(hand[0] - x, hand[1] - 0.446, hand[2] + 0.014) < 0.61, `${name} at ${k.t}: arm too short`);
    }
  }
});

test('the right reaction for the shot', () => {
  const pick = (o) => pickReaction({ holed: false, strokes: 3, d: 0, penalty: false, pickedUp: false, putting: false, feet: 100, wasFeet: 400, onGreen: false, ...o });
  assert.equal(pick({ holed: true, strokes: 1, d: -2 }), 'cheer');
  assert.equal(pick({ holed: true, d: -1, putting: true, wasFeet: 5 }), 'joy');
  assert.equal(pick({ holed: true, d: 0, putting: true, wasFeet: 5 }), 'cap');
  assert.equal(pick({ holed: true, d: 3, putting: true, wasFeet: 5 }), null);
  assert.equal(pick({ penalty: true }), 'dismay');
  assert.equal(pick({ putting: true, wasFeet: 4, feet: 2, onGreen: true }), 'groan');
  assert.equal(pick({ putting: true, wasFeet: 30, feet: 2, onGreen: true }), null);
  assert.equal(pick({ onGreen: true, feet: 8 }), 'nod');
  assert.equal(pick({}), null);
});
console.log(`${n} passed`);
