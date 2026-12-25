// Shared assembly: terrain data -> meshes, atmosphere, props, and the public world API.
import * as THREE from 'three';
import { SURF, isPenaltySurface } from './surfaces.js';
import { buildTerrainData, SID } from './terrain-core.js';
import { makeSurfaceTexture, makeNoiseTexture, makeCoastTexture, makeTerrainUniforms, makeTerrainMaterial, buildTerrainMeshes, attachAO } from './terrain-mesh.js';
import { createAtmosphere } from './environment.js';
import { makeOobStakes } from './stakes.js';
import { createPost } from './post.js';
import { makeRocks, makeIslet, makeGulls, makeSeaTraffic, makeDuneHummocks, makeDistantPeople } from './scenery.js';
import { makeFlag, makeHoleFurniture, makeGorse, makeTufts, makeNearTufts, makeBuildings } from './props.js';
import { createMiniMap } from './minimap.js';
import { clamp, smoothstep } from './noise.js';

const YD = 0.9144;
export const QUALITY_STEPS = {
  low: { coarse: 4, green: 1.0, bunker: 0.75, tee: 1.5 },
  medium: { coarse: 3, green: 0.5, bunker: 0.5, tee: 1 },
  high: { coarse: 2, green: 0.5, bunker: 0.5, tee: 1 },
};
const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

function pathLength(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return s; }
const yawTo = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));

/**
 * def: { inner, outer, baseHeight, wildAmp, coastSD, coast (field obj), holes (layout), baseClass, env, teeSets,
 *        sea:boolean, farCoast:boolean, buildings:boolean, extraProps(scene, data, world)? }
 */
export async function assembleWorld(def, scene, opts = {}) {
  const quality = ['low', 'medium', 'high'].includes(opts.quality) ? opts.quality : 'medium';
  const progress = (f) => { try { opts.onProgress && opts.onProgress(clamp(f, 0, 1)); } catch (e) { /* ignore */ } };
  const T0 = performance.now();
  const steps = QUALITY_STEPS[quality];
  const data = await buildTerrainData(def, steps, (f) => progress(0.05 + f * 0.8));
  const tData = performance.now() - T0;

  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  const disposables = [];

  // ---- materials + terrain ----
  const surfTex = makeSurfaceTexture(data);
  const lite = quality === 'low';
  const noiseTex = makeNoiseTexture(256, lite ? 2 : 4);
  const coastTex = makeCoastTexture(def.coast || null);
  disposables.push(surfTex, noiseTex); if (coastTex.tex) disposables.push(coastTex.tex);
  const uniforms = makeTerrainUniforms(surfTex, data.inner, noiseTex, coastTex);
  disposables.push(uniforms.uNoiseGrad.value);
  uniforms.uDetail.value = lite ? 0.8 : 1;
  const ao = attachAO(uniforms, data, quality); disposables.push(ao.tex);
  const mats = { coarse: makeTerrainMaterial(uniforms, { lite }), patch: makeTerrainMaterial(uniforms, { offset: true, lite }) };
  disposables.push(mats.coarse, mats.patch);
  const LODS = { low: [[0, 170, 420], 130], medium: [[0, 240, 600], 190], high: [[0, 320, 820], 260] }[quality];
  const { group: terrain } = buildTerrainMeshes(data, mats, { lodDist: LODS[0], patchLodDist: LODS[1], castShadow: quality !== 'low' && def.terrainShadow !== false, castShadowLevels: quality === 'high' ? 2 : 1 });
  root.add(terrain);
  progress(0.9);
  await yieldFrame();

  // ---- atmosphere (environment.js): lights, sky, sea, far hills, fog, weather + time of day ----
  const atm = createAtmosphere(root, scene, { quality, coastTex, noiseTex, sea: def.sea !== false, farCoast: def.farCoast !== false, fogNear: def.fogNear, fogFar: def.fogFar });
  const lights = atm.lights, fx = atm.fx;

  // ---- public holes ----
  const teeSets = def.teeSets;
  const V = (p, dy = 0) => new THREE.Vector3(p.x, data.heightAt(p.x, p.z) + dy, p.z);
  const holes = def.makePublicHoles ? def.makePublicHoles(data, V) : def.holes.filter((h) => !h.hidden).map((h, i) => {
    const tees = {}, teeYaws = {}, lengthYds = {};
    for (const s of teeSets) {
      if (!h.tees[s]) continue;
      tees[s] = V(h.tees[s]);
      const tp = h.teePaths[s];
      lengthYds[s] = pathLength(tp) / YD;
      let target = tp[1];
      if (h.landing) {
        const dl = Math.hypot(h.landing.x - h.tees[s].x, h.landing.z - h.tees[s].z);
        if (dl > 80 && dl < pathLength(tp) - 60) target = h.landing;
      }
      teeYaws[s] = yawTo(h.tees[s], target);
    }
    return {
      number: h.number, name: h.name, par: h.par, si: h.si, yards: { ...h.yards },
      tees, teeYaw: teeYaws[h.backSet] ?? teeYaws[teeSets[0]], teeYaws, lengthYds, backTee: tees[h.backSet] ? h.backSet : Object.keys(tees)[0],
      green: { center: V(h.green), radius: h.green.radius ?? h.green.R * (1 + h.green.elong) / 2 },
      pin: V(h.pin),
      pathPoints: h.path.map((p) => V(p)),
      landingZone: h.landing ? V(h.landing) : null,
      bunkers: h.bunkers.map((b) => ({ center: V(b), radius: (b.a + b.b) / 2 })),
      _layout: h,
    };
  });

  // ---- props ----
  const flag = makeFlag();
  root.add(flag.group, flag.cup);
  const sway = { uTime: { value: 0 }, uWindVec: { value: new THREE.Vector2(0.2, 0) } };
  if (def.holeFurniture !== false) root.add(makeHoleFurniture(def.holes, data.heightAt, teeSets, data));
  const gorse = makeGorse(data, quality); root.add(gorse.group); disposables.push(...gorse.geometries);
  const tufts = makeTufts(data, quality, sway); if (tufts) root.add(tufts);
  const nearTufts = def.nearGrass === false ? null : makeNearTufts(data, quality, tufts ? tufts.userData.mat : null, sway); if (nearTufts) root.add(nearTufts.mesh);
  const rocks = def.rocks === false ? null : makeRocks(data, def.coastSD, quality); if (rocks) root.add(rocks);
  const stakes = def.oobStakes === false ? null : makeOobStakes(data); if (stakes) root.add(stakes);
  const islet = (def.env && def.env.islet) ? makeIslet(def.env.islet.e, -def.env.islet.n) : null; if (islet) root.add(islet);
  const seaTraffic = (def.sea !== false && def.coastSD) ? makeSeaTraffic(def.env, def.coastSD, quality) : null; if (seaTraffic) root.add(seaTraffic.group);
  const duneHummocks = (def.rocks !== false && def.coastSD) ? makeDuneHummocks(data, def.coastSD, quality) : null; if (duneHummocks) root.add(duneHummocks);
  const post = createPost(quality);
  const gulls = def.gulls === false ? null : makeGulls(quality); if (gulls) root.add(gulls.mesh);
  const buildings = (def.buildings !== false && def.env) ? makeBuildings(def.env, data.heightAt, data, quality) : null; if (buildings) root.add(buildings);
  const people = (def.buildings !== false && holes.length > 1) ? makeDistantPeople(data, holes, def.coastSD, def.env, quality) : null; if (people) root.add(people.group);
  const extra = def.extraProps ? def.extraProps(root, data, holes, flag.uniforms) : null;
  progress(0.97);

  // ---- exposure grid (16 m) ----
  const EX = 16, inner = data.inner;
  const ew = Math.ceil((inner.x1 - inner.x0) / EX) + 1, eh = Math.ceil((inner.z1 - inner.z0) / EX) + 1;
  const eH = new Float32Array(ew * eh);
  for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) eH[j * ew + i] = data.heightAt(inner.x0 + i * EX, inner.z0 + j * EX);
  const expo = new Float32Array(ew * eh);
  for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) {
    let s = 0, n = 0;
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= ew || jj >= eh) continue;
      s += eH[jj * ew + ii]; n++;
    }
    const h = eH[j * ew + i];
    expo[j * ew + i] = clamp(0.82 + (h - s / n) * 0.04 + (h - 20) * 0.006, 0.35, 1.2);
  }

  // ---- world API ----
  let activeHole = 0, time = 0;
  const tmpN = new THREE.Vector3();
  const world = {
    quality,
    holes,
    teeSets: teeSets.slice(), // this course's tee sets, back to front (No. 2 has no 'championship')
    pinFlag: flag.group,
    cup: flag.cup,
    scene: root,
    bounds: { ...data.inner },
    timings: { ...data.timings, data: tData, ao: ao.ms },
    heightAt: data.heightAt,
    normalAt(x, z, out) { const o = out || new THREE.Vector3(); data.normalAt(x, z, o); return o; },
    surfaceAt: data.surfaceAt,
    isPenalty: (s) => isPenaltySurface(s),
    windExposureAt(x, z) {
      let fx = clamp((x - inner.x0) / EX, 0, ew - 1.001), fz = clamp((z - inner.z0) / EX, 0, eh - 1.001);
      const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * ew + i;
      const a = expo[k] + (expo[k + 1] - expo[k]) * tx, b = expo[k + ew] + (expo[k + ew + 1] - expo[k + ew]) * tx;
      let v = a + (b - a) * tz;
      if (data.surfaceAt(x, z) === SURF.BUNKER) v *= 0.55;
      return v;
    },
    // 0..1, 1 = on the beach (handy for audio ambience)
    seaProximityAt(x, z) { return def.coastSD ? 1 - smoothstep(0, 450, def.coastSD(x, z)) : 0; },
    setActiveHole(i) {
      activeHole = clamp(i | 0, 0, holes.length - 1);
      const p = holes[activeHole].pin;
      p.y = data.heightAt(p.x, p.z);
      flag.group.position.copy(p);
      flag.cup.position.set(p.x, p.y + 0.006, p.z);
      data.normalAt(p.x, p.z, tmpN);
      flag.cup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmpN);
      if (people) people.setActiveHole(activeHole);
    },
    get activeHole() { return activeHole; },
    get activeHoleIndex() { return activeHole; },
    get activePin() { return holes[activeHole].pin; },
    // 'sunny' | 'overcast' | 'blustery' (or an object with .kind). Blends over ~2 s unless opts.instant.
    setWeather(arg, o = {}) { return fx.set(arg, !!o.instant); },
    get weather() { return fx.kind; },
    // 'morning' | 'afternoon' | 'evening'. Moves the sun and re-tints sky, light, sea and grade. Blends over ~2 s unless opts.instant.
    setTimeOfDay(name, o = {}) { return fx.setTime(name, !!o.instant); },
    get timeOfDay() { return fx.timeOfDay; },
    // move the hole on a green (e.g. a different daily pin). pos: {x,z}
    setPin(i, pos) { const h = holes[i]; h.pin.set(pos.x, data.heightAt(pos.x, pos.z), pos.z); if (i === activeHole) world.setActiveHole(i); },
    dropPointFor(pos, lastPos, hole, dopts = {}) {
      const s = data.surfaceAt(pos.x, pos.z);
      const back = lastPos ? new THREE.Vector3(lastPos.x, data.heightAt(lastPos.x, lastPos.z), lastPos.z) : null;
      // pro: stroke and distance for OOB. relaxed: lateral drop back towards lastPos like the sea.
      if (s === SURF.OOB && back && dopts.mode !== 'relaxed') return back;
      const bad = (q) => { const t = data.surfaceAt(q.x, q.z); return t === SURF.WATER || t === SURF.BEACH || t === SURF.OOB || t === SURF.GORSE; };
      if (!bad(pos)) return new THREE.Vector3(pos.x, data.heightAt(pos.x, pos.z), pos.z);
      const ref = back || (holes[typeof hole === 'number' ? hole : activeHole] || holes[0]).tees[teeSets[0]];
      const dx = ref.x - pos.x, dz = ref.z - pos.z, L = Math.hypot(dx, dz);
      if (L > 0.5) {
        const ux = dx / L, uz = dz / L;
        for (let d = 0; d <= L; d += 0.75) {
          const q = { x: pos.x + ux * d, z: pos.z + uz * d };
          if (!bad(q)) {
            // step a little further onto good ground (within two club lengths)
            let q2 = { x: q.x + ux * 1.5, z: q.z + uz * 1.5 };
            if (bad(q2) || d + 1.5 > L) q2 = q;
            return new THREE.Vector3(q2.x, data.heightAt(q2.x, q2.z), q2.z);
          }
        }
      }
      // spiral search as a fallback
      for (let r = 1; r < 60; r += 1) for (let a = 0; a < 16; a++) {
        const q = { x: pos.x + Math.cos(a / 16 * 6.283) * r, z: pos.z + Math.sin(a / 16 * 6.283) * r };
        if (!bad(q)) return new THREE.Vector3(q.x, data.heightAt(q.x, q.z), q.z);
      }
      return back || new THREE.Vector3(pos.x, data.heightAt(pos.x, pos.z), pos.z);
    },
    miniMap: null,
    update(dt, wind, camera) {
      dt = dt || 0;
      time += dt;
      const dir = wind ? wind.dir || 0 : 0, speed = wind ? wind.speed || 0 : 3;
      const wx = Math.sin(dir), wz = -Math.cos(dir);
      atm.update(dt, time, wx, wz, speed, camera, uniforms, data.heightAt);
      const W = fx.cur, T = fx.tcur;
      const evGlow = (T.eveningGlow || 0) * (1 - W.overcast * 0.45);
      if (buildings?.userData?.uniforms?.uEveningGlow) buildings.userData.uniforms.uEveningGlow.value = evGlow;
      if (islet?.userData?.update) islet.userData.update(time, evGlow);
      if (seaTraffic) seaTraffic.update(time, wx, wz, speed * W.windMul);
      if (people) people.update(time);
      flag.uniforms.uTime.value = time;
      flag.uniforms.uWave.value = clamp((speed / 10) * W.windMul, 0.12, 1);
      if (flag.update) flag.update(camera, dir);
      else flag.group.rotation.y = Math.PI / 2 - dir;
      sway.uTime.value = time * (0.7 + 0.3 * W.windMul);
      const sw = clamp((speed / 12) * W.windMul, 0.05, 1.2) * 0.5;
      sway.uWindVec.value.set(wx * sw, wz * sw);
      uniforms.uTime.value = time; uniforms.uWindDir.value.set(wx, wz); uniforms.uWindStr.value = clamp(speed / 12, 0, 1.2) * W.windMul;
      if (camera) {
        const cp = camera.position;
        if (nearTufts) nearTufts.update(cp);
        gorse.update(cp);
        if (gulls) gulls.update(time, camera);
      }
    },
    // Draw a frame. Use this instead of renderer.render(scene, camera): on medium/high it
    // runs the grade/vignette (+bloom on high) post chain; on low it is a plain render.
    // Accepts (renderer, camera) or (renderer, scene, camera).
    render(renderer, a, b) {
      const cam = b || a, scn = b ? a : scene;
      if (!post) { renderer.render(scn, cam); return; }
      const p = atm.gradeParams(post.params); p.time = time;
      post.render(renderer, scn, cam);
    },
    postProcessing: !!post,
    dispose() {
      if (post) post.dispose();
      scene.remove(root);
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      disposables.forEach((d) => d.dispose && d.dispose());
      atm.dispose();
    },
    _data: data,
    _lights: lights,
  };
  world.miniMap = createMiniMap(data, () => holes);
  world.setActiveHole(0);
  if (opts.weather) fx.set(opts.weather, true);
  if (opts.timeOfDay) fx.setTime(opts.timeOfDay, true);
  world.update(0, { dir: 0, speed: 3 }, null);
  world.timings.total = performance.now() - T0;
  progress(1);
  return world;
}

export { SID };
