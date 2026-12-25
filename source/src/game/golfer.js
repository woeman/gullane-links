// The golfer: a sculpted links figure with a sequenced swing, the right club in hand, and reactions to the shot.
//   golfer-parts.js      materials, body, head, hands, clubs
//   golfer-swing.js      the swing as numbers (tested in golfer-swing.test.js)
//   golfer-reactions.js  key frames for joy and despair
// Frame of the root group: the golfer faces -Z (the ball), the target is towards -X, y = 0 is the ground.
// Left-handed players are the same figure mirrored in X.
import * as THREE from 'three';
import {
  JUMPERS, TROUSERS, CAPS, COLLARS, makePainterlyMat, createDynamicLoft, solveTwoBoneIK, buildTorsoGeometry, buildShirtCollarGeometry,
  buildPelvisGeometry, buildBeltGeometry, buildGolfShoeGroup, buildHeadGroup, buildFace, buildHandGeometry, buildClub, mergeRigid, CLUB_SPECS,
} from './golfer-parts.js';
import { CHANNELS, TIMING, addressPose, backswingPose, planSwing, puttPose, puttBack, planPutt, smooth } from './golfer-swing.js';
import { REACTIONS } from './golfer-reactions.js';

const clamp = THREE.MathUtils.clamp; const mix = THREE.MathUtils.lerp;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HIP_Y = 0.90, HIP_Z = 0.024, SHOULDER_X = 0.174, SHOULDER_Y = 0.446, CHEST_Y = 0.454;
const ARM1 = 0.284, ARM2 = 0.276, REACH = ARM1 + ARM2 - 0.010;
const HANDS_FULL = V(0, -0.462, -0.225), HANDS_PUTT = V(0, -0.455, -0.265);
const STAND_YAW = 1.42; // facing the target

export function createGolfer(scene) {
  const M = (hex, kind) => makePainterlyMat(hex, kind, { vertexColors: true });
  const mats = {
    jumper: M(JUMPERS[0], 'knit'), trousers: M(TROUSERS[0], 'trouser'), cap: M(CAPS[0], 'tweed'), capBrim: M(0x665a46, 'tweed'), collar: M(COLLARS[0], 'collar'),
    skin: M(0xe7bc98, 'skin'), hair: M(0x685d53, 'tweed'), belt: M(0x543826, 'leather'), shoe: M(0x744b30, 'leather'), saddle: M(0x4b301f, 'leather'), sole: M(0xe6decb, 'plain'),
    glove: M(0xf5f1e6, 'glove'), grip: M(0x2f343b, 'leather'), ferrule: M(0x24282e, 'plain'), shaft: M(0xd6dae0, 'club'), head: M(0x3f4754, 'club'), steel: M(0xb4bac2, 'club'),
    eye: M(0xf4efe6, 'plain'), iris: M(0x2f3a40, 'plain'), lip: M(0x8e4a40, 'plain'),
  };

  // ---- the figure ----
  const root = new THREE.Group(); root.name = 'golfer';
  const footL = mergeRigid(buildGolfShoeGroup(mats)); const footR = mergeRigid(buildGolfShoeGroup(mats));
  footR.children.forEach((m) => { m.position.set(0, -0.004, 0.108); }); // the trail foot turns about the ball of the foot
  const hips = new THREE.Group(); const spine = new THREE.Group(); spine.position.set(0, 0.025, 0.004);
  hips.add(new THREE.Mesh(buildPelvisGeometry(), mats.trousers), new THREE.Mesh(buildBeltGeometry(), mats.belt), spine);
  const torso = new THREE.Mesh(buildTorsoGeometry(), mats.jumper);
  const neck = new THREE.Group(); neck.position.set(0, 0.546, -0.014); neck.scale.setScalar(1.07);
  const face = buildFace(mats); neck.add(mergeRigid(buildHeadGroup(mats)), face.group);
  const handL = new THREE.Mesh(buildHandGeometry(true), mats.glove); const handR = new THREE.Mesh(buildHandGeometry(false), mats.skin);
  const clubPivot = new THREE.Group();
  spine.add(torso, new THREE.Mesh(buildShirtCollarGeometry(), mats.collar), neck, handL, handR, clubPivot);

  // round deltoids, so the sleeves flow out of the jumper at any angle
  const deltoid = new THREE.SphereGeometry(0.0608, 14, 10); deltoid.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(deltoid.attributes.position.count * 3).fill(1), 3));
  { const uv = deltoid.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, 0.3 + uv.getY(i) * 0.1); } // same knit gauge as the sleeve
  const capL = new THREE.Mesh(deltoid, mats.jumper), capR = new THREE.Mesh(deltoid, mats.jumper); spine.add(capL, capR);

  const ref = V(0, 0, 1);
  const legRadii = [[0.084, 0.088], [0.087, 0.090], [0.078, 0.082], [0.066, 0.071], [0.062, 0.066], [0.063, 0.072], [0.055, 0.059], [0.058, 0.065], [0.054, 0.063]];
  const legAo = (v) => (1 - 0.08 * Math.exp(-(((v - 0.42) / 0.10) ** 2))) * (0.90 + 0.10 * Math.min(1, v * 4)) * (v > 0.88 ? 0.91 : 1);
  const armRadii = [[0.060, 0.061], [0.0615, 0.0625], [0.057, 0.058], [0.051, 0.052], [0.047, 0.049], [0.043, 0.045], [0.039, 0.040], [0.034, 0.035], [0.027, 0.027]];
  const armAo = (v) => (v < 0.2 ? 0.90 + v * 0.5 : 1) * (1 - 0.06 * Math.exp(-(((v - 0.5) / 0.12) ** 2))) * (v > 0.86 ? 0.91 : 1);
  const limb = (segs, ao, mat, parent) => { const loft = createDynamicLoft(9, segs, { aoFn: ao, refAxis: ref }); const m = new THREE.Mesh(loft.geometry, mat); m.frustumCulled = false; parent.add(m); return { loft, pts: Array.from({ length: 9 }, () => V()) }; };
  const legL = limb(14, legAo, mats.trousers, root), legR = limb(14, legAo, mats.trousers, root);
  const armL = limb(12, armAo, mats.jumper, spine), armR = limb(12, armAo, mats.jumper, spine);
  root.add(footL, footR, hips);
  const shadows = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  shadows(root); face.group.traverse((m) => { m.castShadow = false; }); scene.add(root);

  // ---- clubs: built once per kind, one shown at a time ----
  const clubs = {}; let club = null;
  function useClub(kind) {
    if (!clubs[kind]) { clubs[kind] = buildClub(mats, kind); shadows(clubs[kind].group); clubPivot.add(clubs[kind].group); }
    for (const c in clubs) clubs[c].group.visible = c === kind;
    club = clubs[kind];
  }

  // ---- pose state: channels plus where the club and the free hand are, in the chest frame ----
  const ch = addressPose(false);
  const st = { clubP: V(), clubQ: new THREE.Quaternion(), free: 0, trail: V(0.25, -0.05, -0.1), stand: 0, hop: 0, head: [0, 0, 0] };
  const fit = { base: V(), quat: new THREE.Quaternion(), axis: V(0, 0, 1), impP: V(), impQ: new THREE.Quaternion(), key: '', ground: [0, 0, 0], ballX: 0, ballZ: -0.72 };
  // scratch
  const a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), up = V(0, 1, 0);
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
  const shL = V(), shR = V(), wrL = V(), wrR = V(), elL = V(), elR = V(), hip = V(), ank = V(), knee = V(), pole = V();
  const X = V(1, 0, 0), Z = V(0, 0, 1);

  function placeBody() {
    const s = st.stand; const g = fit.ground;
    const gL = g[0], gR = mix(g[1], g[2], s); const low = Math.min(gL, gR);
    // standing to watch, the trail foot steps round beside the lead foot
    const stepLift = Math.sin(Math.PI * clamp(s, 0, 1)) * 0.07;
    footL.position.set(-0.192, gL + st.hop, -0.022); footL.rotation.set(0, 0.22 + mix(ch.fly, STAND_YAW - 0.32, s), 0);
    footR.position.set(mix(0.192, -0.285, s), 0.004 + gR + stepLift + st.hop, mix(-0.130, -0.285, s));
    footR.rotation.set(-ch.fr * 0.92 * (1 - s), -0.06 + ch.fry + s * (STAND_YAW - 0.10), 0, 'YXZ');
    hips.position.set(mix(ch.hx, -0.186, s), HIP_Y + low + ch.hy + st.hop - s * 0.004, mix(HIP_Z + ch.hz, -0.140, s));
    const tilt = ch.sx * 0.42; // the pelvis takes part of the bend, so the jumper sits over the belt
    hips.rotation.set(tilt, mix(ch.hry, STAND_YAW, s), ch.hrz * (1 - s), 'YXZ');
    spine.rotation.set(ch.sx - tilt, ch.sy, ch.sz);
    hips.updateMatrix(); spine.updateMatrix(); footL.updateMatrix(); footR.updateMatrix();
  }

  // Club from the swing channels: hands on an arc round the chest, wrist hinge, then pulled exactly onto the ball at impact.
  function placeClub() {
    q1.setFromAxisAngle(fit.axis, ch.arm);
    st.clubP.set(fit.base.x + ch.px, fit.base.y + ch.py, fit.base.z + ch.pz).applyQuaternion(q1); st.clubP.y += CHEST_Y; st.clubP.z -= 0.014;
    st.clubQ.copy(q1).multiply(fit.quat).multiply(q2.setFromAxisAngle(Z, ch.wr)).multiply(q2.setFromAxisAngle(X, ch.wp));
    const w = clamp(ch.imp, 0, 1);
    if (w > 0) { st.clubP.lerp(fit.impP, w); st.clubQ.slerp(fit.impQ, w); }
    const straighten = (k, side) => {
      if (k <= 0) return;
      a1.set(side * SHOULDER_X, SHOULDER_Y, -0.014); a2.copy(up).applyQuaternion(st.clubQ).multiplyScalar(side < 0 ? 0.058 : -0.054).add(st.clubP).sub(a1);
      const d = a2.length(); if (d < REACH) st.clubP.addScaledVector(a2, ((REACH - d) / d) * k);
    };
    straighten(ch.exL * (1 - w), -1); straighten(ch.exR * (1 - w), 1);
    st.free = 0;
  }

  function sleeve(L, sh, el, wr, side) {
    const p = L.pts; p[0].copy(sh); p[1].lerpVectors(sh, el, 0.16);
    const ts = [0.24, 0.40, 0.52, 0.65, 0.80, 0.92];
    for (let i = 0; i < 6; i++) { const t = ts[i], n = 1 - t; p[i + 2].set(0, 0, 0).addScaledVector(sh, n * n).addScaledVector(el, 2 * n * t).addScaledVector(wr, t * t); }
    p[8].copy(wr); L.loft.update(p, armRadii);
  }
  function trouser(L, side, k) {
    const p = L.pts; const set = (i, a, b, t, x, y, z) => { p[i].lerpVectors(a, b, t); p[i].x += x; p[i].y += y; p[i].z += z; };
    set(0, hip, hip, 0, 0, 0, 0); set(1, hip, knee, 0.30, side * 0.008, 0, 0.008); set(2, hip, knee, 0.66, side * 0.004, 0, 0.004); set(3, knee, knee, 0, 0, 0, 0);
    set(4, knee, ank, 0.18, 0, 0, 0.004); set(5, knee, ank, 0.44, side * 0.003, 0, 0.016); set(6, knee, ank, 0.76, 0, 0, 0.006);
    set(7, ank, ank, 0, 0, 0.012, k * 0.010); set(8, ank, ank, 0, 0, -0.012, k * 0.012); L.loft.update(p, legRadii);
  }
  function free(hand, wr, sh, target, k) { // a hand off the club: knuckles along the forearm
    a1.copy(target).sub(sh).normalize(); a2.copy(up).addScaledVector(a1, -up.dot(a1)); if (a2.lengthSq() < 0.05) a2.set(0, 0, 1).addScaledVector(a1, -a1.z); a2.normalize();
    a3.crossVectors(a2, a4.copy(a1).negate()); m1.makeBasis(a3, a2, a4); q1.setFromRotationMatrix(m1);
    hand.position.lerp(target, k); hand.quaternion.slerp(q1, k); wr.lerp(a5.copy(target).addScaledVector(a1, -0.030), k);
  }

  function limbs() {
    clubPivot.position.copy(st.clubP); clubPivot.quaternion.copy(st.clubQ);
    // hands and wrists
    const on = (hand, wr, y, wy, x) => { hand.quaternion.copy(st.clubQ); hand.position.set(0, y, 0).applyQuaternion(st.clubQ).add(st.clubP); wr.set(x, wy, 0.006).applyQuaternion(st.clubQ).add(st.clubP); };
    on(handL, wrL, 0.036, 0.058, -0.008); on(handR, wrR, -0.034, -0.054, 0.008);
    // shoulders slide round the ribs when an arm crosses the chest, and give a little rather than let the arm come up short
    const cL = smooth((wrL.x + 0.05) / 0.32), cR = smooth((0.05 - wrR.x) / 0.32) * (1 - st.free);
    const liftL = clamp((wrL.y - 0.62) / 0.3, 0, 1) * 0.035, liftR = clamp((mix(wrR.y, st.trail.y, st.free) - 0.62) / 0.3, 0, 1) * 0.035;
    shL.set(-SHOULDER_X + cL * 0.044, SHOULDER_Y - cL * 0.008 + liftL, -0.014 - cL * 0.056); shR.set(SHOULDER_X - cR * 0.050, SHOULDER_Y - cR * 0.006 + liftR, -0.014 - cR * 0.060);
    if (st.free > 0) free(handR, wrR, shR, st.trail, st.free);
    const give = (sh, wr) => { a1.subVectors(wr, sh); const d = a1.length(); if (d > REACH) sh.addScaledVector(a1, Math.min(0.075, d - REACH) / d); };
    give(shL, wrL); give(shR, wrR);
    const hang = (y) => { const k = st.free * clamp((0.22 - y) / 0.2, 0, 1); pole.x *= 1 - k * 0.55; pole.z = mix(pole.z, 0.75, k); }; // a hanging arm bends backwards at the elbow
    const back = clamp(ch.arm / 2, 0, 1), thru = clamp(-ch.arm / 2.3, 0, 1);
    pole.set(-0.72 + back * 0.25 - thru * 0.22, -0.22 - thru * 0.75, -0.28 - back * 0.85 - thru * 0.35); hang(wrL.y); pole.normalize(); solveTwoBoneIK(shL, wrL, ARM1, ARM2, pole, elL);
    pole.set(0.78 + back * 0.15 - thru * 0.35, -0.25 - back * 0.78 - thru * 0.20, mix(-0.22 - thru * 0.90, 0.10, st.free)); hang(wrR.y); pole.normalize(); solveTwoBoneIK(shR, wrR, ARM1, ARM2, pole, elR);
    capL.position.copy(shL); capR.position.copy(shR);
    sleeve(armL, shL, elL, wrL, -1); sleeve(armR, shR, elR, wrR, 1);
    // legs, in the root frame
    const s = st.stand; const fwd = s * STAND_YAW;
    hip.set(-0.092, -0.020, -0.004).applyMatrix4(hips.matrix); ank.set(0, 0.088, 0.004).applyMatrix4(footL.matrix);
    pole.set(-0.18 - ch.fly * 0.8, 0, -1).applyAxisAngle(up, fwd).normalize(); solveTwoBoneIK(hip, ank, 0.420, 0.416, pole, knee); trouser(legL, -1, 0);
    hip.set(0.092, -0.020, -0.004).applyMatrix4(hips.matrix); ank.set(0, 0.084, 0.110).applyMatrix4(footR.matrix);
    pole.set((0.12 - ch.kr * 1.0) * (1 - s), 0, -1).applyAxisAngle(up, fwd).normalize(); solveTwoBoneIK(hip, ank, 0.420, 0.416, pole, knee); trouser(legR, 1, ch.fr * (1 - s));
  }

  // The head turns to what the golfer is watching, as far as a neck allows.
  function lookAround() {
    m2.multiplyMatrices(hips.matrix, spine.matrix).invert();
    const g = clamp(ch.gaze, 0, 1);
    a1.set(mix(fit.ballX, -9, g), mix(0.45, 1.75, g), mix(fit.ballZ, -0.9, g)).applyMatrix4(m2).sub(neck.position);
    const yaw = clamp(Math.atan2(-a1.x, -a1.z), -1.35, 1.35); const pitch = clamp(Math.atan2(a1.y, Math.hypot(a1.x, a1.z)) * (1 - 0.5 * (1 - g)), -0.60, 0.55);
    neck.rotation.set(pitch - st.head[0], yaw + st.head[1], st.head[2], 'YXZ');
  }
  const pose = () => { placeBody(); lookAround(); limbs(); };

  // Set the figure up to the ball for this club: how far it stands off, shaft length and lie, and the exact club position at impact.
  function fitClub(kind, putting) {
    const spec = CLUB_SPECS[kind]; useClub(kind);
    fit.ballX = -spec.ballFwd; fit.ballZ = -spec.dist;
    fit.base.copy(putting ? HANDS_PUTT : HANDS_FULL); fit.base.x = -spec.ballFwd * 0.45;
    Object.assign(ch, addressPose(putting)); st.stand = 0; st.hop = 0;
    const hosel = V(fit.ballX + 0.016, 0.030, fit.ballZ + (putting ? 0.036 : 0.050)); const chest = new THREE.Matrix4(); const down = V(0, -1, 0);
    const toChest = () => { placeBody(); return chest.multiplyMatrices(hips.matrix, spine.matrix); };
    const inv = toChest().clone().invert(); const hands = fit.base.clone().add(V(0, CHEST_Y, -0.014));
    const shaft = hosel.clone().applyMatrix4(inv).sub(hands); club.setLength(shaft.length());
    fit.quat.setFromUnitVectors(down, shaft.clone().normalize());
    fit.axis.crossVectors(fit.base.clone().add(shaft).normalize(), X).normalize();
    // impact: hands a little ahead, same clubhead position and shaft length, seen from the opened body
    const handsRoot = hands.clone().applyMatrix4(chest); const len = shaft.length();
    const rootQ = new THREE.Quaternion().setFromRotationMatrix(chest).multiply(fit.quat);
    fit.impact = (pose1) => {
      Object.assign(ch, pose1); toChest(); const inv2 = chest.clone().invert();
      const k = pose1.hry / 0.62; const h = handsRoot.clone(); h.x -= spec.hands * k; h.y += 0.012 * k;
      const dir0 = hosel.clone().sub(handsRoot).normalize(); const d = hosel.clone().sub(h).normalize(); h.copy(hosel).addScaledVector(d, -len);
      const q = new THREE.Quaternion().setFromUnitVectors(dir0, d).multiply(rootQ);
      fit.impP.copy(h).applyMatrix4(inv2); fit.impQ.setFromRotationMatrix(inv2).multiply(q);
    };
  }

  // ---- playing it back ----
  const A = { mode: 'address', putting: false, b: 0, want: 0, putt: 0, t: 0, plan: null, cb: null, idle: 0, look: 0, auto: null, blend: 0 };
  const from = {}; const live = {}; const snap = { ch: {}, clubP: V(), clubQ: new THREE.Quaternion(), trail: V(), free: 0, stand: 0, hop: 0, head: [0, 0, 0] };
  let wanted = false; let react = null; let blinkAt = 2; let clock = 0; let handed = 1;
  const kf = { clubP: V(), clubQ: new THREE.Quaternion(), trail: V() }; const kf0 = { clubP: V(), clubQ: new THREE.Quaternion(), trail: V() };

  function readKey(key, out) {
    out.clubP.fromArray(key.lead); a1.fromArray(key.shaft).normalize(); q1.setFromUnitVectors(a2.set(0, -1, 0), a1); out.clubQ.copy(q1); out.trail.fromArray(key.trail); return out;
  }
  function reactPose(dt) {
    react.t += dt; const { def, t } = react; const keys = def.keys; let i = 0; while (i < keys.length && t >= keys[i].t) i++;
    const to = keys[Math.min(i, keys.length - 1)]; const prev = i > 0 ? keys[i - 1] : null;
    const u = i >= keys.length ? 1 : smooth((t - (prev?.t ?? 0)) / (to.t - (prev?.t ?? 0)));
    readKey(to, kf);
    if (prev) { readKey(prev, kf0); st.clubP.lerpVectors(kf0.clubP, kf.clubP, u); st.clubQ.slerpQuaternions(kf0.clubQ, kf.clubQ, u); st.trail.lerpVectors(kf0.trail, kf.trail, u); }
    else {
      st.clubP.lerpVectors(snap.clubP, kf.clubP, u); st.clubQ.slerpQuaternions(snap.clubQ, kf.clubQ, u);
      // swing the club down in front of the chest, not through it
      st.clubP.z -= Math.sin(Math.PI * u) * 0.12;
      st.trail.lerpVectors(snap.trail, kf.trail, u);
    }
    const f = prev || snap; const n = (x, y) => mix(x, y, u);
    st.free = prev ? 1 : mix(snap.free, 1, smooth(u * 2.2)); st.stand = n(f.stand, to.stand); st.hop = n(f.hop, to.hop); for (let j = 0; j < 3; j++) st.head[j] = n(f.head[j], to.head[j]);
    for (const c of CHANNELS) ch[c] = prev ? 0 : mix(snap.ch[c], 0, u);
    for (const c of ['hy', 'sx', 'sy', 'sz', 'gaze']) ch[c] = prev ? n(prev[c], to[c]) : n(snap.ch[c], to[c]);
    face.setMood(to.mood || def.mood);
  }
  const breathe = () => Math.sin(clock * 1.7);

  // Before the swing: breathe, now and then waggle the club and look up at the target.
  function idlePose() {
    const w = A.idle; if (w <= 0) return;
    const c = clock % 6.5; const pulse = (a, b) => (c > a && c < b ? Math.sin((Math.PI * (c - a)) / (b - a)) ** 2 : 0);
    ch.sx += breathe() * 0.006 * w; ch.gaze = Math.max(ch.gaze, (smooth((c - 3.2) / 0.45) - smooth((c - 4.6) / 0.45)) * 0.9 * w);
    if (!A.putting) { ch.wr += (pulse(1.2, 1.9) + pulse(1.9, 2.6) * 0.8) * 0.16 * w; ch.arm += (pulse(1.2, 1.9) + pulse(1.9, 2.6) * 0.8) * 0.05 * w; }
    else ch.arm += pulse(1.2, 2.4) * 0.07 * w;
  }

  const kindFor = (c, putting) => (putting ? 'putter' : c?.id === 'DR' ? 'driver' : CLUB_SPECS[c?.kind] && c.kind !== 'putter' ? c.kind : 'iron');

  const g = {
    root,
    setPlayer(i) {
      const k = (((i || 0) % JUMPERS.length) + JUMPERS.length) % JUMPERS.length;
      mats.jumper.color.setHex(JUMPERS[k]); mats.trousers.color.setHex(TROUSERS[k]); mats.cap.color.setHex(CAPS[k]); mats.collar.color.setHex(COLLARS[k]); mats.capBrim.color.setHex(CAPS[k]).multiplyScalar(0.75);
    },
    // club: the club from the bag; heightAt(x, z): the ground, so both feet stand on it
    place(ball, yaw, leftHanded = false, putting = false, { club: c = null, heightAt = null } = {}) {
      const kind = kindFor(c, putting); const spec = CLUB_SPECS[kind]; handed = leftHanded ? -1 : 1;
      const psi = yaw + (leftHanded ? -Math.PI / 2 : Math.PI / 2); const fx = Math.sin(psi), fz = -Math.cos(psi); const dx = Math.sin(yaw), dz = -Math.cos(yaw);
      root.position.set(ball.x - fx * spec.dist - dx * spec.ballFwd, ball.y - 0.02, ball.z - fz * spec.dist - dz * spec.ballFwd);
      root.rotation.set(0, -psi, 0); root.scale.set(handed, 1, 1);
      if (heightAt) {
        // local (x, z) to world: x runs away from the target, z runs away from the ball
        const at = (x, z) => clamp(heightAt(root.position.x - dx * x - fx * z, root.position.z - dz * x - fz * z) - ball.y, -0.20, 0.20);
        fit.ground = [at(-0.19, -0.02), at(0.19, -0.02), at(-0.24, -0.25)];
      } else fit.ground = [0, 0, 0];
      const key = `${kind}:${fit.ground.map((v) => Math.round(v * 100)).join()}`;
      if (key !== fit.key) { fit.key = key; fitClub(kind, putting); }
      A.putting = putting; wanted = true; react = null; A.auto = null;
      if (A.mode !== 'back' && A.mode !== 'address') { A.mode = 'address'; A.b = 0; A.putt = 0; A.want = 0; clock = 0; A.idle = 0; }
      st.stand = 0; st.hop = 0; st.free = 0; st.head.fill(0); face.setMood('calm');
    },
    // Backswing 0..1.05 from the swing input (drag pull / meter needle)
    setBack(p) { if (A.mode === 'address' || A.mode === 'back') { A.mode = 'back'; A.want = Math.max(0, p || 0); } },
    cancel() { if (A.mode === 'back') { A.mode = 'address'; A.want = 0; } A.cb = null; },
    impactDelay(putting = A.putting) { return putting ? TIMING.putt : TIMING.full; },
    get mode() { return A.mode; },
    get reacting() { return react?.name || null; },
    // miss: -1 (pulled left) .. 1 (pushed right). The figure leans after a wild one while the ball is still in the air.
    strike(power, onImpact = null, { miss = 0 } = {}) {
      A.t = -g.impactDelay(); A.cb = typeof onImpact === 'function' ? onImpact : null; A.mode = 'down'; react = null;
      Object.assign(live, ch);
      if (A.putting) { A.plan = planPutt(A.putt, power); A.blend = A.putt < A.plan.from - 0.02 ? 1 : 0; }
      else {
        const b = Math.max(A.b, Math.min(1, power) * 0.92); A.blend = A.b < b - 0.02 || A.idle > 0.05 ? 1 : 0;
        A.plan = planSwing({ ...backswingPose(b, from) }, power); fit.impact(A.plan.impact); Object.assign(ch, live);
      }
      A.auto = !A.putting && Math.abs(miss) > 0.5 ? (miss * handed > 0 ? 'coaxLead' : 'coaxTrail') : null;
    },
    // Play a reaction (see golfer-reactions.js). Holds the last key until the next shot.
    react(name) {
      const def = REACTIONS[name]; if (!def || A.mode === 'down') return false;
      Object.assign(snap.ch, ch); snap.clubP.copy(st.clubP); snap.clubQ.copy(st.clubQ); snap.trail.copy(handR.position); snap.free = st.free; snap.stand = st.stand; snap.hop = st.hop; snap.head = [...st.head];
      react = { name, def, t: 0 }; A.mode = 'react'; A.auto = null; return true;
    },
    // Where a camera should look and stand for a reaction shot, in world space. The figure faces the target.
    // avoid: something thin to keep out of the picture (the flagstick).
    portrait(camPos, look, { dist = 3.0, narrow = false, avoid = null } = {}) {
      root.updateMatrixWorld(true); let best = -1; let side = 0.44;
      look.set(-0.20, narrow ? 1.12 : 1.18, -0.15).applyMatrix4(root.matrixWorld);
      const from = (ang) => camPos.set(-0.20 - dist * Math.cos(ang), 1.38, -0.15 - dist * Math.sin(ang)).applyMatrix4(root.matrixWorld);
      if (avoid) for (const ang of [0.44, -0.44, 0.85, -0.85]) {
        from(ang); const vx = look.x - camPos.x, vz = look.z - camPos.z, wx = avoid.x - camPos.x, wz = avoid.z - camPos.z; const l = Math.hypot(vx, vz);
        const along = (wx * vx + wz * vz) / l; const off = Math.abs(wx * vz - wz * vx) / l;
        const clear = along < 0 || along > l + 0.6 ? 1 : Math.min(1, off / Math.max(0.3, along * 0.45)); // 1 = behind the camera, behind the golfer or out of frame
        if (clear > best + 0.02) { best = clear; side = ang; }
      }
      from(side);
    },
    hide() { wanted = false; root.visible = false; },
    update(dt, camera) {
      clock += dt;
      if (A.mode === 'address' || A.mode === 'back') {
        const k = 1 - Math.exp(-dt * (A.mode === 'back' ? 16 : 7)); const want = A.mode === 'back' ? A.want : 0;
        A.b += (Math.min(1.05, want) - A.b) * k; A.putt += (puttBack(want) - A.putt) * k;
        A.idle += ((A.mode === 'address' && A.b < 0.02 ? 1 : 0) - A.idle) * (1 - Math.exp(-dt * (A.mode === 'back' ? 14 : 3)));
        if (A.putting) puttPose(A.putt, 0, ch); else backswingPose(A.b, ch);
        idlePose(); placeClub();
      } else if (A.mode === 'down' || A.mode === 'through' || A.mode === 'hold') {
        A.t += dt;
        if (A.putting) puttPose(A.plan.angle(A.t), smooth((A.t - 0.45) / 0.5), ch); else A.plan.at(A.t, ch);
        if (A.blend && A.t < 0) { const D = g.impactDelay(); const w = 1 - smooth((A.t + D) / (D * 0.6)); for (const c of CHANNELS) ch[c] = mix(ch[c], live[c], w); }
        placeClub();
        if (A.mode === 'down' && A.t >= 0) { A.mode = 'through'; const cb = A.cb; A.cb = null; if (cb) cb(A.t); }
        if (A.mode === 'through' && A.t > A.plan.done) A.mode = 'hold';
        if (A.auto && A.t > 0.45) g.react(A.auto);
      }
      if (A.mode === 'react' && react) { reactPose(dt); ch.sx += breathe() * 0.006; }
      if (!wanted) { root.visible = false; return; }
      if (clock > blinkAt) blinkAt = clock + 2.2 + Math.random() * 3;
      face.blink(clamp(1 - Math.abs(blinkAt - 0.09 - clock) / 0.08, 0, 1));
      // out of sight when the camera is inside the figure, and not worth posing from far away
      const far = camera ? camera.position.distanceTo(a1.set(root.position.x, root.position.y + 1.2, root.position.z)) : 3;
      root.visible = far > 1.1;
      if (root.visible && far < 90) pose();
    },
    dispose() { scene.remove(root); root.traverse((o) => o.geometry?.dispose?.()); Object.values(mats).forEach((m) => m.dispose()); },
    triangles() { let n = 0; root.traverseVisible((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return Math.round(n); },
    clubhead(out) { return out.copy(club.group.children[2].getWorldPosition(a1)); },
  };
  g.place(V(0, 0, 0), 0); g.hide();
  return g;
}
