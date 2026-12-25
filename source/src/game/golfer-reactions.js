// How the golfer reacts to a shot, as small key-frame timelines. All positions are in the chest frame:
// x = across the shoulders (- = lead arm, + = trail arm), y = up the spine from the belt, z = -forward.
//   lead:  lead hand, which keeps hold of the club      shaft: direction from the hand down the club
//   trail: trail hand once it has left the grip         head: [nod (+ = down), turn, tilt], on top of the gaze
//   body:  pelvis height, spine bend / turn / side bend  hop: both feet off the ground (m)
//   stand: 1 = feet moved round to face the target      gaze: see golfer.js

const REST = { lead: [-0.24, -0.075, -0.11], shaft: [-0.10, -0.62, -0.78], trail: [0.24, -0.080, -0.08], hy: 0, sx: -0.03, sy: 0, sz: 0, head: [0, 0, 0], hop: 0, stand: 1, gaze: 1 };
const k = (t, o = {}) => ({ t, ...REST, ...o });

export const REACTIONS = {
  // Birdie or better, or a long putt: fist up, then pulled down hard, twice
  joy: { mood: 'joy', keys: [
    k(0.42, { trail: [0.24, 0.66, -0.24], hy: -0.01, sx: 0.06, head: [-0.10, 0, 0] }),
    k(0.62, { trail: [0.21, 0.26, -0.30], hy: -0.075, sx: -0.20, sy: 0.12, head: [0.16, 0, 0] }),
    k(0.88, { trail: [0.24, 0.58, -0.26], hy: -0.02, sx: 0.02, head: [0.02, 0, 0] }),
    k(1.06, { trail: [0.21, 0.27, -0.30], hy: -0.060, sx: -0.16, sy: 0.12, head: [0.14, 0, 0] }),
    k(1.60, { trail: [0.22, 0.24, -0.26], hy: -0.01, sx: 0.02, head: [-0.04, 0, 0] }),
    k(2.40, { mood: 'happy' }),
  ] },
  // Hole in one or eagle: both arms up and a wee hop
  cheer: { mood: 'joy', keys: [
    k(0.24, { trail: [0.24, 0.20, -0.24], lead: [-0.24, 0.16, -0.24], shaft: [-0.25, 0.75, -0.60], hy: -0.10, sx: -0.18 }),
    k(0.50, { trail: [0.30, 0.95, -0.06], lead: [-0.30, 0.94, -0.06], shaft: [-0.35, 0.93, -0.10], hy: 0.015, sx: 0.10, head: [-0.16, 0, 0], hop: 0.15 }),
    k(0.76, { trail: [0.29, 0.92, -0.10], lead: [-0.29, 0.92, -0.10], shaft: [-0.30, 0.94, -0.15], hy: -0.07, sx: 0.00, head: [0, 0, 0] }),
    k(1.02, { trail: [0.31, 0.95, -0.04], lead: [-0.31, 0.94, -0.04], shaft: [-0.38, 0.92, 0.02], hy: 0.015, sx: 0.12, head: [-0.16, 0, 0], hop: 0.08 }),
    k(1.28, { trail: [0.30, 0.93, -0.08], lead: [-0.30, 0.93, -0.08], shaft: [-0.32, 0.94, -0.10], hy: -0.03, sx: 0.04 }),
    k(1.90, { trail: [0.31, 0.94, -0.04], lead: [-0.31, 0.94, -0.04], shaft: [-0.38, 0.92, 0.02], sx: 0.08, head: [-0.08, 0, 0] }),
    k(2.80, { mood: 'happy' }),
  ] },
  // A good par or a tidy hole: tip the cap
  cap: { mood: 'happy', keys: [
    k(0.50, { trail: [0.135, 0.735, -0.165], sx: -0.02, head: [0, 0, 0] }),
    k(0.85, { trail: [0.135, 0.705, -0.215], sx: -0.14, head: [0.26, 0, 0] }),
    k(1.20, { trail: [0.140, 0.735, -0.175], sx: -0.04, head: [0.02, 0, 0] }),
    k(1.80, { trail: [0.24, 0.02, -0.16] }), k(2.40, {}),
  ] },
  // A lovely approach: quiet fist and a nod
  nod: { mood: 'happy', keys: [
    k(0.45, { trail: [0.20, 0.30, -0.30], sx: 0.02, head: [-0.05, 0, 0] }),
    k(0.68, { trail: [0.19, 0.20, -0.30], sx: -0.09, hy: -0.025, head: [0.20, 0, 0] }),
    k(1.00, { trail: [0.20, 0.23, -0.28], sx: 0.01, head: [-0.02, 0, 0] }),
    k(1.25, { trail: [0.20, 0.22, -0.28], head: [0.14, 0, 0] }), k(1.90, {}),
  ] },
  // Sea, beach, gorse, out of bounds: hand to the cap, shoulders go, slow shake of the head
  dismay: { mood: 'sad', keys: [
    k(0.45, { trail: [0.105, 0.800, -0.050], sx: 0.06, head: [-0.12, 0, 0], mood: 'wince' }),
    k(0.95, { trail: [0.105, 0.785, -0.075], sx: -0.14, hy: -0.02, head: [0.24, 0.10, 0.05] }),
    k(1.35, { trail: [0.105, 0.780, -0.075], sx: -0.18, hy: -0.03, head: [0.30, -0.26, 0] }),
    k(1.75, { trail: [0.105, 0.780, -0.075], sx: -0.18, hy: -0.03, head: [0.30, 0.24, 0] }),
    k(2.15, { trail: [0.20, 0.20, -0.20], sx: -0.18, hy: -0.03, head: [0.30, -0.12, 0] }),
    k(2.70, { sx: -0.18, hy: -0.03, head: [0.30, 0, 0] }),
  ] },
  // A short putt that stays out, or a hole to forget: eyes to the sky, then a droop
  groan: { mood: 'sad', keys: [
    k(0.45, { trail: [0.27, 0.10, -0.16], sx: 0.13, hy: -0.03, head: [-0.42, 0, 0.05], mood: 'wince' }),
    k(0.95, { trail: [0.27, 0.06, -0.16], sx: 0.12, hy: -0.03, head: [-0.40, 0, -0.04], mood: 'wince' }),
    k(1.45, { trail: [0.235, -0.04, -0.13], sx: -0.24, hy: -0.03, head: [0.34, 0, 0] }),
    k(2.40, { sx: -0.20, hy: -0.03, head: [0.30, 0.06, 0] }),
  ] },
  // While the ball is still in the air: lean, and wave it back towards the line. dir -1 = lean to the lead side.
  coaxLead: { mood: 'wince', keys: [
    k(0.45, { trail: [0.24, 0.40, -0.34], sx: -0.08, sz: 0.24, hy: -0.03, head: [0, 0, 0.18] }),
    k(0.85, { trail: [0.05, 0.42, -0.42], sx: -0.10, sz: 0.30, hy: -0.04, head: [0, 0, 0.22] }),
    k(1.80, { trail: [0.10, 0.38, -0.42], sx: -0.08, sz: 0.24, hy: -0.03, head: [0, 0, 0.16] }),
  ] },
  coaxTrail: { mood: 'wince', keys: [
    k(0.45, { trail: [0.20, 0.40, -0.36], sx: -0.08, sz: -0.22, hy: -0.03, head: [0, 0, -0.18] }),
    k(0.85, { trail: [0.42, 0.42, -0.30], sx: -0.10, sz: -0.28, hy: -0.04, head: [0, 0, -0.22] }),
    k(1.80, { trail: [0.38, 0.38, -0.30], sx: -0.08, sz: -0.22, hy: -0.03, head: [0, 0, -0.16] }),
  ] },
};

// Which reaction a finished shot deserves, or null when the ball matters more than the golfer.
// d = strokes against par once holed; feet = distance left; wasFeet = distance before the shot.
export function pickReaction({ holed, strokes, d, penalty, pickedUp, putting, feet, wasFeet, onGreen }) {
  if (holed) {
    if (strokes === 1 || d <= -2) return 'cheer';
    if (d === -1 || (putting && wasFeet > 25) || !putting) return 'joy';
    return d <= 0 ? 'cap' : d === 1 ? 'nod' : null;
  }
  if (penalty) return 'dismay';
  if (pickedUp) return 'groan';
  if (putting) return wasFeet <= 6 ? 'groan' : null;
  if (onGreen && wasFeet > 150 && feet <= 12) return 'nod';
  return null;
}
