import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getCourse } from '../src/courses/index.js';
import { buildCourseWorld, configureRenderer } from '../src/world/course-world.js';
import { buildRangeWorld, buildPuttingGreenWorld } from '../src/world/practice-worlds.js';

const qs = new URLSearchParams(location.search);
const quality = qs.get('q') || 'high';
const kind = qs.get('world') || 'course';
const manual = qs.get('manual') === '1';
const renderer = new THREE.WebGLRenderer({ antialias: !manual, preserveDrawingBuffer: manual });
renderer.info.autoReset = false;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
configureRenderer(renderer, quality);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 20000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const t0 = performance.now();
const builder = kind === 'range' ? buildRangeWorld : kind === 'putting' ? buildPuttingGreenWorld : null;
const world = builder ? await builder(scene, { quality, onProgress: (f) => (document.getElementById('pct').textContent = Math.round(f * 100) + '%') })
  : await buildCourseWorld(getCourse(qs.get('course') || 'gullane-1'), scene, { quality, terrainShadow: qs.get('tshadow') !== '0', onProgress: (f) => (document.getElementById('pct').textContent = Math.round(f * 100) + '%') });
const genMs = performance.now() - t0;
document.getElementById('load').remove();
window.__world = world; window.__THREE = THREE; window.__renderer = renderer; window.__camera = camera;
window.__gen = { genMs, timings: world.timings };

const wind = { dir: 0.8, speed: +(qs.get('wind') || 5) };
let hole = Math.max(0, (parseInt(qs.get('hole') || '1', 10) || 1) - 1);
let mode = qs.get('view') || 'golfer';
let teeSet = qs.get('tee') || world.holes[0].backSet || Object.keys(world.holes[0].tees)[0];
let ball = null;

function setView(h, m = mode, opts = {}) {
  hole = h; mode = m;
  world.setActiveHole(hole);
  const H = world.holes[hole];
  const tee = H.tees[teeSet] || Object.values(H.tees)[0];
  ball = opts.ball ? new THREE.Vector3(opts.ball.x, world.heightAt(opts.ball.x, opts.ball.z), opts.ball.z) : tee.clone();
  let yaw = opts.yaw ?? (opts.ball ? Math.atan2(H.pin.x - ball.x, -(H.pin.z - ball.z)) : (H.teeYaws?.[teeSet] ?? H.teeYaw));
  const dx = Math.sin(yaw), dz = -Math.cos(yaw);
  if (m === 'golfer') {
    const back = opts.back ?? 6, up = opts.up ?? 2;
    camera.position.set(ball.x - dx * back, world.heightAt(ball.x - dx * back, ball.z - dz * back) + up, ball.z - dz * back);
    const ahead = opts.ahead ?? 140;
    const tx = ball.x + dx * ahead, tz = ball.z + dz * ahead;
    controls.target.set(tx, Math.max(world.heightAt(tx, tz), 0) + 1.5, tz);
  } else if (m === 'green') {
    const g = H.pin;
    camera.position.set(g.x - dx * 14, g.y + 3.5, g.z - dz * 14);
    controls.target.copy(g);
  } else {
    const c = H.green.center.clone().lerp(tee, 0.5);
    camera.position.set(c.x - dx * 120 + 160, c.y + 260, c.z - dz * 120 + 160);
    controls.target.copy(c);
  }
  camera.lookAt(controls.target);
  controls.update();
}
window.__setView = setView;
if (qs.get('weather')) world.setWeather(qs.get('weather'), { instant: true });
window.__setWeather = (k) => world.setWeather(k, { instant: true });
window.__setWind = (d, s) => { wind.dir = d; wind.speed = s; };

const bar = document.getElementById('bar');
world.holes.forEach((h, i) => { const b = document.createElement('button'); b.textContent = h.number; b.onclick = () => setView(i); bar.appendChild(b); });
for (const m of ['golfer', 'orbit', 'green']) { const b = document.createElement('button'); b.textContent = m; b.onclick = () => setView(hole, m); bar.appendChild(b); }

const info = document.getElementById('info');
const map = document.getElementById('map');
const mctx = map.getContext('2d');
const clock = new THREE.Clock();
let frames = 0, acc = 0, fps = 0;
window.__frameTimes = [];
function loop() {
  const dt = Math.min(0.05, clock.getDelta());
  controls.update();
  world.update(dt, wind, camera);
  const t1 = performance.now();
  renderer.info.reset(); world.render(renderer, camera);
  window.__frameTimes.push(performance.now() - t1);
  if (window.__frameTimes.length > 300) window.__frameTimes.shift();
  acc += dt; frames++;
  if (acc > 0.5) { fps = frames / acc; frames = 0; acc = 0; drawHud(); }
  requestAnimationFrame(loop);
}
function drawHud() {
  {
    const t = controls.target, H = world.holes[hole];
    info.textContent = `Hole ${H.number} ${H.name}  par ${H.par}  ${Math.round(H.lengthYds[teeSet] || 0)} yds (${teeSet})\n` +
      `gen ${genMs.toFixed(0)} ms  fps ${fps.toFixed(0)}  calls ${renderer.info.render.calls} tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k\n` +
      `target ${t.x.toFixed(1)}, ${t.z.toFixed(1)}  h ${world.heightAt(t.x, t.z).toFixed(2)}  ${world.surfaceAt(t.x, t.z)}  expo ${world.windExposureAt(t.x, t.z).toFixed(2)}`;
    mctx.clearRect(0, 0, map.width, map.height);
    world.miniMap.drawHole(mctx, hole, map.width, map.height, { ball, pin: H.pin, aim: H.landingZone || H.pin, players: [] });
  }
}
setView(hole, mode);
window.__render = (n = 1, dt = 1 / 60) => { const ts = []; for (let i = 0; i < n; i++) { controls.update(); world.update(dt, wind, camera); const a = performance.now(); renderer.info.reset(); world.render(renderer, camera); renderer.getContext().finish(); ts.push(performance.now() - a); } drawHud(); return { ms: ts, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
if (!manual) loop();
window.__ready = true;
