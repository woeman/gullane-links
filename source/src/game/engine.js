// Renderer, scene, weather-driven environment (sky dome with moving clouds, sun, hemisphere light, fog), resize.
import * as THREE from 'three';

export const device = (() => {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 600;
  return { coarse, phone: coarse && small, tablet: coarse && !small };
})();

// 'auto' never picks high (the real world draws ~2.8M triangles there): low on touch / small / weak devices, medium on desktop.
export function resolveQuality(q) {
  if (q && q !== 'auto') return q;
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  return device.coarse || Math.min(screen.width, screen.height) < 600 || weak ? 'low' : 'medium';
}

export function createEngine(container, quality, configureRenderer, pixelRatio = 0) {
  const q = resolveQuality(quality);
  // Phones and tablets get MSAA too: their tile-based GPUs do it cheaply, and it hides the lower pixel ratio.
  // Medium and high draw through the post chain, which has its own.
  const renderer = new THREE.WebGLRenderer({ antialias: q === 'low' ? device.coarse : !device.coarse, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = q !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Pixel ratio: where each quality starts, and the limits the governor (perf-governor.js) may move it between.
  const dpr = window.devicePixelRatio || 1;
  const [startPR, minPR, maxPR] = q === 'high' ? [2, 0.9, 2] : q === 'medium' ? [1.5, 0.75, 1.5]
    : device.phone ? [1.5, 0.8, 2] : device.tablet ? [1.25, 0.7, 2] : [1, 0.6, 1.25];
  const limits = { min: Math.min(dpr, minPR), max: Math.min(dpr, maxPR) };
  try { configureRenderer?.(renderer, q); } catch (e) { console.warn(e); }
  const clampPR = (r) => Math.max(limits.min, Math.min(limits.max, r));
  renderer.setPixelRatio(clampPR(pixelRatio || startPR));
  renderer.domElement.className = 'gl';
  container.prepend(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 20000);
  const engine = { renderer, camera, quality: q, scene: null, onResize: [], pixelRatioLimits: limits, needsFrame: true };
  function resize() {
    const w = container.clientWidth || innerWidth, hgt = container.clientHeight || innerHeight;
    renderer.setSize(w, hgt, false); engine.needsFrame = true; // resizing clears the canvas
    camera.aspect = w / hgt;
    camera.fov = w / hgt < 0.8 ? 55 : 50; // portrait phones see a bit more (art direction: keep 50-55)
    camera.updateProjectionMatrix(); engine.onResize.forEach((f) => f(w, hgt));
  }
  const turned = () => setTimeout(resize, 200);
  addEventListener('resize', resize); addEventListener('orientationchange', turned);
  engine.resize = resize; resize();
  engine.setPixelRatio = (r) => { renderer.setPixelRatio(clampPR(r)); engine.needsFrame = true; };
  engine.dispose = () => {
    removeEventListener('resize', resize); removeEventListener('orientationchange', turned);
    engine.onResize.length = 0; renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
  engine.size = () => ({ w: container.clientWidth || innerWidth, h: container.clientHeight || innerHeight });
  return engine;
}

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`;
const SKY_FRAG = `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float time; uniform float cover; uniform vec2 drift; varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
void main(){ vec3 d = normalize(vDir); float hgt = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(horizon, top, pow(hgt, 0.55));
  float sun = max(dot(d, sunDir), 0.0); col += vec3(1.0,0.92,0.75)*pow(sun, 350.0)*2.0 + vec3(1.0,0.85,0.6)*pow(sun, 8.0)*0.18;
  if (d.y > 0.0) { vec2 uv = d.xz/(d.y+0.12)*1.4 + drift; float c = fbm(uv); float m = smoothstep(1.0-cover-0.05, 1.0-cover+0.35, c);
    vec3 cc = mix(vec3(1.0), horizon*0.85, smoothstep(0.4,1.0,cover)) * (0.85 + 0.15*fbm(uv*2.0+3.0)); col = mix(col, cc, m*smoothstep(0.0,0.12,d.y)*0.95); }
  if (d.y < 0.0) col = horizon;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEnvironment(scene, engine) {
  const env = { mine: new Set() };
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x5a6b3a, 1.0);
  const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
  const sunOffset = new THREE.Vector3(-180, 260, 140); // sun in the south-west-ish afternoon
  sun.castShadow = engine.quality !== 'low';
  const sm = engine.quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm); const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 800;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target); env.mine.add(hemi); env.mine.add(sun);
  const skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: sunOffset.clone().normalize() }, time: { value: 0 }, cover: { value: 0.2 }, drift: { value: new THREE.Vector2() } } });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; sky.name = 'game-sky';
  scene.add(sky);
  const myFog = new THREE.Fog(0xcfe2ef, 600, 2600); scene.fog = myFog;
  let L = null; let worldLights = []; let worldOwnsSky = false; let worldWeatherFx = false;
  env.setLighting = (l) => {
    L = l; skyMat.uniforms.top.value.setHex(l.sky[0]); skyMat.uniforms.horizon.value.setHex(l.sky[1]); skyMat.uniforms.cover.value = l.cloudCover;
    sun.color.setHex(l.sunColor); sun.intensity = l.sun; hemi.intensity = l.hemi;
    if (scene.fog === myFog) { myFog.color.setHex(l.fog); myFog.near = l.fogNear; myFog.far = l.fogFar; }
    engine.renderer.toneMappingExposure = worldWeatherFx ? 1.0 : l.exposure; // the world's post chain grades from exposure 1.0
    worldLights.forEach(({ light, base }) => { light.intensity = base * (light.isDirectionalLight ? l.sun / 3 : l.hemi); });
  };
  // If the world brought its own lights / sky, use theirs and only apply weather scaling.
  let worldFogBase = null;
  env.adaptToWorld = (world) => {
    if (scene.fog && scene.fog !== myFog) { worldFogBase = [scene.fog.near, scene.fog.far]; }
    worldLights = []; scene.traverse((o) => { if (o.isLight && !env.mine.has(o)) worldLights.push({ light: o, base: o.intensity }); });
    const worldWeather = typeof world.setWeather === 'function'; worldWeatherFx = worldWeather;
    if (worldLights.some((w) => w.light.isDirectionalLight)) { sun.visible = false; }
    if (worldLights.some((w) => w.light.isHemisphereLight || w.light.isAmbientLight)) { hemi.visible = false; }
    const wsky = world.sky || scene.getObjectByName('sky');
    worldOwnsSky = !!wsky; sky.visible = !worldOwnsSky;
    if (worldWeather) worldLights = []; // the world animates its own lights/fog for the weather
    if (L) env.setLighting(L);
    // The world brought its own sky/fog: nudge them toward the weather (no world.setWeather in the contract yet).
    if (worldOwnsSky && typeof world.setWeather !== 'function' && L) {
      const u = wsky.material?.uniforms;
      if (u?.uCloud) u.uCloud.value = L.cloudCover;
      if (u?.uZenith && L.kind === 'overcast') { u.uZenith.value = new THREE.Color(0x8d99a5); u.uHorizon.value = new THREE.Color(0xc3cad0); }
      if (scene.fog && worldFogBase) { const k = L.kind === 'overcast' ? 0.45 : L.kind === 'blustery' ? 0.75 : 1; scene.fog.near = worldFogBase[0] * k; scene.fog.far = worldFogBase[1] * k;
        if (L.kind === 'overcast') scene.fog.color.setHex(L.fog); }
    }
    if (typeof world.setWeather === 'function') { try { world.setWeather({ ...L, kind: L.kind }); } catch (e) { console.warn('[env] world.setWeather failed', e); } }
  };
  env.update = (dt, focus, wind) => {
    if (focus) { sun.target.position.copy(focus); sun.position.copy(focus).add(sunOffset); }
    sky.position.copy(engine.camera.position);
    if (L) { const sp = (L.cloudSpeed + (wind?.speed || 0)) * 0.0006; const d = wind?.dir || 0;
      skyMat.uniforms.drift.value.x += Math.sin(d) * sp * dt * 10; skyMat.uniforms.drift.value.y += -Math.cos(d) * sp * dt * 10; }
  };
  env.dispose = () => { scene.remove(hemi, sun, sun.target, sky); sky.geometry.dispose(); skyMat.dispose(); sun.shadow.map?.dispose(); };
  return env;
}
