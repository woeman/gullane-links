// Low-poly stylised golfer (capsules / boxes, ~1.2k triangles, 12 meshes in one hierarchy).
// Stands at the ball in address facing the aim line, backswing follows the swing input, downswing on the strike,
// holds the follow-through. Putting uses a short pendulum stroke. Mirrors for left-handed players.
import * as THREE from 'three';

// Muted links palette (art direction): navy, bottle green, oxblood, heather jumpers; stone or charcoal trousers; a flat cap.
// Still distinct per player, and each player's ball marker colour stays the bright accent.
const JUMPERS = [0x24324f, 0x2c4a36, 0x5a2a2e, 0x6b6478];
const TROUSERS = [0x9a917a, 0x34363b, 0x8c8470, 0x2f3238];
const CAPS = [0x6e6250, 0x4a4a44, 0x7a6a52, 0x3e4048];
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const UP = new THREE.Vector3(0, 1, 0);

function limb(r, from, to, mat) { // capsule between two points (in parent space)
  const dir = to.clone().sub(from); const len = Math.max(0.01, dir.length() - 2 * r);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 2, 7), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, dir.normalize()); m.castShadow = true; return m;
}

export function createGolfer(scene) {
  const M = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const mats = { jumper: M(JUMPERS[0]), trousers: M(TROUSERS[0]), skin: M(0xe8bc98), cap: M(CAPS[0]), shoe: M(0x3a2a20), shaft: M(0xc9ccd2), head: M(0x2a2d33), glove: M(0xf4f2ec) };
  const root = new THREE.Group(); root.name = 'golfer';
  // legs + shoes (local frame: facing -z, target towards -x)
  const hipL = new THREE.Vector3(-0.11, 0.9, 0.04), hipR = new THREE.Vector3(0.11, 0.9, 0.04);
  const ankL = new THREE.Vector3(-0.19, 0.09, 0.0), ankR = new THREE.Vector3(0.19, 0.09, 0.0);
  const kneeL = new THREE.Vector3(-0.16, 0.5, -0.07), kneeR = new THREE.Vector3(0.16, 0.5, -0.07);
  root.add(limb(0.075, hipL, kneeL, mats.trousers), limb(0.07, kneeL, ankL, mats.trousers), limb(0.075, hipR, kneeR, mats.trousers), limb(0.07, kneeR, ankR, mats.trousers));
  [ankL, ankR].forEach((a) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.27), mats.shoe); s.position.set(a.x, 0.035, a.z - 0.06); s.castShadow = true; root.add(s); });
  // upper body pivots at the hips and leans towards the ball
  const spine = new THREE.Group(); spine.position.set(0, 0.92, 0.04); spine.rotation.x = -0.55; root.add(spine);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 2, 8), mats.jumper); torso.position.y = 0.3; torso.scale.set(1.15, 1, 0.8); torso.castShadow = true; spine.add(torso);
  const headG = new THREE.Group(); headG.position.set(0, 0.68, -0.04); headG.rotation.x = 0.45; spine.add(headG); // head looks down at the ball
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), mats.skin); head.castShadow = true; headG.add(head);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.118, 0.06, 10), mats.cap); cap.position.y = 0.07; cap.scale.z = 1.08; headG.add(cap);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.018, 0.1), mats.cap); brim.position.set(0, 0.05, -0.13); headG.add(brim);
  // arms + club swing about the swing-plane axis (spine-local z)
  const arms = new THREE.Group(); arms.position.set(0, 0.5, -0.02); spine.add(arms);
  const hands = new THREE.Vector3(0, -0.58, -0.08);
  arms.add(limb(0.055, new THREE.Vector3(-0.17, 0, 0), hands, mats.jumper), limb(0.055, new THREE.Vector3(0.17, 0, 0), hands, mats.jumper));
  const glove = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 0), mats.glove); glove.position.copy(hands); arms.add(glove);
  const club = new THREE.Group(); club.position.copy(hands); arms.add(club);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 1, 5), mats.shaft); club.add(shaft);
  const clubHead = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.05), mats.head); club.add(clubHead);
  scene.add(root);

  let stance = null; let wanted = false; let anim = { mode: 'address', a: 0, back: 0, t: 0, putting: false };
  const tmp = new THREE.Vector3(); const swingAxis = new THREE.Vector3(0, 0, 1);
  // aim the club so its head rests at the ball for the current stance
  function fitClub(ballDist, putting) {
    spine.rotation.x = putting ? -0.72 : -0.55; arms.rotation.set(0, 0, 0); spine.rotation.y = 0;
    root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.set(1, 1, 1); root.updateMatrixWorld(true);
    const handW = club.getWorldPosition(new THREE.Vector3());
    const target = new THREE.Vector3(0, 0.03, -ballDist);
    const local = arms.worldToLocal(target.clone()).sub(hands);
    const len = local.length();
    shaft.scale.y = len; shaft.position.copy(local).multiplyScalar(0.5); shaft.quaternion.setFromUnitVectors(UP, local.clone().normalize());
    clubHead.position.copy(local); clubHead.quaternion.copy(shaft.quaternion);
    clubHead.scale.set(putting ? 1.1 : 1, putting ? 0.9 : 1, putting ? 0.6 : 1);
    // swing-plane axis: normal of the plane through the shoulders, the ball and the target line
    const toBall = hands.clone().add(local).normalize();
    swingAxis.crossVectors(toBall, new THREE.Vector3(1, 0, 0)).normalize();
    return handW;
  }
  // The long low-sun shadow on the tee is a strong cue: every part casts, and receives (arm on jumper, cap on face).
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const g = {
    root,
    setPlayer(i) { const k = i % JUMPERS.length; mats.jumper.color.setHex(JUMPERS[k]); mats.trousers.color.setHex(TROUSERS[k]); mats.cap.color.setHex(CAPS[k]); },
    place(ball, yaw, leftHanded = false, putting = false) {
      const key = `${putting}`;
      if (stance !== key) { fitClub(putting ? 0.5 : 0.72, putting); stance = key; }
      const psi = yaw + (leftHanded ? -Math.PI / 2 : Math.PI / 2);
      const f = new THREE.Vector3(Math.sin(psi), 0, -Math.cos(psi)); const dist = putting ? 0.5 : 0.72;
      root.position.copy(ball).addScaledVector(f, -dist); root.position.y = ball.y - 0.02;
      root.rotation.set(0, -psi, 0); root.scale.set(leftHanded ? -1 : 1, 1, 1);
      anim.putting = putting; if (anim.mode !== 'back') { anim.mode = 'address'; anim.a = 0; }
      wanted = true;
    },
    // backswing amount 0..1.05 from the input (drag pull / meter needle)
    setBack(p) { if (anim.mode === 'address' || anim.mode === 'back') { anim.mode = 'back'; anim.back = Math.max(0, p || 0); } },
    cancel() { anim.mode = 'address'; anim.back = 0; },
    strike(power) { anim.from = anim.a; anim.mode = 'down'; anim.t = 0; if (anim.from < 0.3) anim.from = Math.max(anim.from, (anim.putting ? 0.45 : 2.3) * Math.min(1, power)); },
    hide() { wanted = false; root.visible = false; },
    update(dt, camera) {
      const P = anim.putting; const full = P ? 0.55 : 2.45;
      if (anim.mode === 'address') anim.a += (0 - anim.a) * Math.min(1, dt * 8);
      else if (anim.mode === 'back') { const want = full * Math.min(1.05, anim.back); anim.a += (want - anim.a) * Math.min(1, dt * 14); }
      else if (anim.mode === 'down') { anim.t += dt; const u = anim.t / (P ? 0.3 : 0.22); anim.a = anim.from * (1 - u * u); if (u >= 1) { anim.mode = 'through'; anim.t = 0; anim.a = 0; } }
      else if (anim.mode === 'through') { anim.t += dt; const u = ease(anim.t / (P ? 0.35 : 0.4)); anim.a = -(P ? 0.5 * Math.min(1, anim.from / 0.45) : 2.3) * u; if (u >= 1) anim.mode = 'hold'; }
      arms.quaternion.setFromAxisAngle(swingAxis, anim.a);
      spine.rotation.y = P ? 0 : anim.a * 0.32;
      headG.rotation.y = P ? 0 : -anim.a * 0.25;
      // fade out when the camera gets inside him
      if (!wanted) root.visible = false; else if (camera) { torso.getWorldPosition(tmp); root.visible = camera.position.distanceTo(tmp) > 1.1; }
    },
    dispose() { scene.remove(root); root.traverse((o) => o.geometry?.dispose()); Object.values(mats).forEach((m) => m.dispose()); },
    triangles() { let n = 0; root.traverse((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n; },
  };
  return g;
}
