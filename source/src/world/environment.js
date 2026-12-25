// Sky dome, sea, far hills, lights, fog, and the atmosphere controller that drives them from the
// weather + time-of-day blend. See ART-DIRECTION.md.
import * as THREE from 'three';
import { mulberry32, fbm2 } from './noise.js';
import { createWeatherFx } from './weather.js';

export const ATMOS = {
  horizon: new THREE.Color('#c6d8e7'),
  zenith: new THREE.Color('#2a62ad'),
  fog: new THREE.Color('#c9d9e5'),
  sunColor: new THREE.Color('#ffe2b8'),
};

export function sunDirFrom(az, el, out = new THREE.Vector3()) {
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

export function makeLights(scene, quality) {
  const hemi = new THREE.HemisphereLight(0xa8c4ea, 0x7d7148, 0.62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 4.6);
  const sunDir = sunDirFrom(3.95, 0.46);
  sun.position.copy(sunDir).multiplyScalar(400);
  sun.castShadow = quality !== 'low';
  const sm = quality === 'high' ? 2048 : 1536;
  sun.shadow.mapSize.set(sm, sm);
  const ext = quality === 'high' ? 70 : 58;
  const sc = sun.shadow.camera;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 10; sc.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.08;
  sun.shadow.radius = 3;
  scene.add(sun); scene.add(sun.target);
  return { hemi, sun, sunDir };
}

// 256x256 random RGBA, sampled with a smoothstepped single tap = value noise (see n2() in the shaders).
let _cloudNoise = null;
export function cloudNoiseTexture() {
  if (_cloudNoise) return _cloudNoise;
  const N = 256, rng = mulberry32(2024);
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < px.length; i++) px[i] = Math.floor(rng() * 256);
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  _cloudNoise = t;
  return t;
}

const NOISE_GLSL = /* glsl */`
uniform sampler2D uCN;
float n2(vec2 x) { vec2 p = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return texture2D(uCN, (p + f + 0.5) / 256.0).x; }
const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);
float fbm3(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * n2(p); p = ROT * p * 2.03 + 1.7; a *= 0.5; } return s / 0.875; }
float fbmN(vec2 p) { float s = 0.0, a = 0.5, w = 0.0; for (int i = 0; i < SKY_OCT; i++) { s += a * n2(p); w += a; p = ROT * p * 2.07 + 3.1; a *= 0.5; } return s / w; }
`;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FRAG = /* glsl */`
uniform vec3 uHorizon, uHorizonSun, uZenith, uSunDir, uSunColor; uniform float uTime; uniform vec2 uWind; uniform float uCloud;
uniform vec2 uDrift; uniform float uOvercast, uSunVis, uCloudDark, uCirrus, uCumulus, uBank, uTorn;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  float mu = dot(d, uSunDir);
  float mup = max(mu, 0.0);
  float yh = max(d.y, 0.0);
  vec2 sxz = normalize(uSunDir.xz + 1e-5);
  float azc = dot(normalize(d.xz + 1e-5), sxz) * 0.5 + 0.5;
  float lowSun = 1.0 - smoothstep(0.05, 0.75, uSunDir.y);
  // horizon warms toward the sun's azimuth (Mie forward scatter), more when the sun is low
  vec3 hor = mix(uHorizon, uHorizonSun, pow(azc, 2.2 + 2.0 * (1.0 - lowSun)) * uSunVis * (0.65 + 0.45 * lowSun));
  // analytic gradient: optical depth falls off with elevation; darkest about 90 degrees from the sun
  // per-channel falloff: red leaves the gradient first, so warm horizons blend into blue without going purple
  vec3 tt = 1.0 - exp(-yh * vec3(5.6, 4.0, 3.1));
  float t = tt.g;
  vec3 col = mix(hor, uZenith, tt);
  col *= 1.0 - 0.1 * (1.0 - azc) * t * uSunVis;
  // narrow bright band right on the horizon (multiple scattering) + subtle Belt of Venus opposite a low sun
  col = mix(col, hor * 1.05, exp(-yh * 28.0) * 0.58);
  float antiSun = pow(1.0 - azc, 2.0) * lowSun * lowSun * uSunVis;
  float belt = smoothstep(0.01, 0.08, yh) * (1.0 - smoothstep(0.11, 0.28, yh));
  col = mix(col, mix(uHorizon, vec3(0.95, 0.72, 0.74), 0.45), belt * antiSun * 0.34);
  // sun halo, aureole and disc
  float halo = pow(mup, 8.0) * 0.14 + pow(mup, 70.0) * 0.42 + pow(mup, 1100.0) * 1.8;
  col += uSunColor * halo * uSunVis * (0.68 + 0.85 * lowSun);
  float disc = smoothstep(0.99988, 0.99995, mu);
  col += uSunColor * disc * 15.0 * uSunVis;
  if (d.y > -0.03) {
    float up = smoothstep(-0.02, 0.1, d.y);
    vec2 wd = normalize(uWind + vec2(1e-4)), wp = vec2(-wd.y, wd.x);
    vec2 sunW = vec2(dot(sxz, wd), dot(sxz, wp));
    float hazeK = 1.0 - smoothstep(0.0, 0.32, d.y);
    // ---- far cumulus banks sitting on the horizon (over Fife and the Lammermuirs) ----
    if (uBank > 0.01) {
      vec2 az = normalize(d.xz + 1e-5) * 7.0;
      float prof = fbm3(az + 13.0) * 0.75 + n2(az * 3.1 - 5.0) * 0.25;
      float hb = uBank * (0.012 + 0.085 * pow(max(prof - 0.3, 0.0) * 1.6, 2.0));
      float bd = smoothstep(hb, hb - 0.012 - hb * 0.4, d.y) * smoothstep(-0.03, 0.0, d.y);
      bd *= smoothstep(0.25, 0.55, fbm3(vec2(az.x * 2.0, d.y * 40.0) + az.y));
      float topK = smoothstep(hb * 0.3, hb, d.y);
      vec3 bc = mix(mix(uHorizon, vec3(0.78, 0.8, 0.84), 0.5), vec3(1.0, 0.98, 0.95) + uSunColor * 0.25 * uSunVis, topK * (0.4 + 0.6 * azc));
      bc = mix(bc, hor, 0.35);
      col = mix(col, bc, bd * (1.0 - uOvercast));
    }
    // ---- high cirrus: streaks along the wind on a higher layer ----
    if (uCirrus > 0.01) {
      vec2 cb = d.xz / (d.y + 0.4) * 0.9 + uDrift * 0.3;
      vec2 cr = vec2(dot(cb, wd) * 0.8, dot(cb, wp) * 2.6);
      float ci = fbm3(cr + 11.0) * fbm3(cb * 1.6 + 3.0 + uDrift * 0.2);
      ci = smoothstep(0.22, 0.42, ci) * uCirrus * (0.55 + 0.45 * n2(cr * vec2(1.0, 4.0) + 5.0));
      vec3 cic = mix(vec3(1.0, 0.99, 0.97), hor, hazeK * 0.6) + uSunColor * pow(mup, 5.0) * 0.6 * uSunVis;
      col = mix(col, cic, ci * up * 0.5 * smoothstep(0.03, 0.25, d.y));
    }
    // ---- cumulus: domain-warped, self-shadowed toward the sun, silver edges ----
    vec2 base = d.xz / (d.y + 0.16);
    vec2 uv = base * (0.95 + 0.55 * uTorn) + uDrift * (1.0 + 0.5 * uTorn);
    uv = vec2(dot(uv, wd) * (1.0 - 0.25 * uTorn), dot(uv, wp));
#ifdef SKY_LQ
    vec2 warp = vec2(n2(uv * 0.7 + 3.1), n2(uv * 0.7 - 7.3)) - 0.5;
#else
    vec2 warp = vec2(fbm3(uv * 0.6 + 3.1), fbm3(uv * 0.6 - 7.3)) - 0.5;
#endif
    vec2 cu = uv + warp * (0.55 + 0.25 * uTorn);
    float c = fbmN(cu);
    float thr = mix(0.7, 0.5, uCumulus) - uCloud * 0.04 + hazeK * 0.05;
    float soft = mix(0.07, 0.05, uTorn);
    float dens = smoothstep(thr, thr + soft, c);
    // torn, ragged edges when it's blowing
    dens *= 1.0 - uTorn * 0.9 * smoothstep(0.4, 0.75, n2(cu * 5.0 + vec2(uTime * 0.04, 0.0)) * 0.6 + n2(cu * 13.0) * 0.4) * (1.0 - smoothstep(thr + 0.04, thr + 0.22, c));
#ifdef SKY_LQ
    float lit = clamp(0.62 + (c - n2(cu * 2.0 + sunW * 0.4)) * 0.8 - (c - thr) * 1.5, 0.0, 1.0);
#else
    float cs = fbmN(cu + sunW * 0.06);
    float lit = clamp(0.5 + (c - cs) * 9.0, 0.0, 1.0);
#endif
    float thick = smoothstep(thr, thr + 0.2, c);
    vec3 cLit = mix(vec3(1.0, 0.985, 0.96) * (1.0 + 0.12 * uSunVis) + uSunColor * 0.18 * uSunVis, uSunColor * 1.38 + vec3(0.08, 0.04, 0.02), lowSun * lowSun * 0.85 * uSunVis);
    vec3 cShade = mix(vec3(0.48, 0.54, 0.66), vec3(0.38, 0.42, 0.50), uCloudDark);
    cShade = mix(cShade, cShade * vec3(1.10, 0.96, 0.92), azc * uSunVis * 0.45);
    cShade = mix(cShade, uZenith * 0.62 + uSunColor * 0.24, lowSun * lowSun * 0.65 * uSunVis);
    float L = clamp(lit * 0.85 + 0.22 - thick * 0.55 + (1.0 - thick) * 0.2, 0.0, 1.0);
    vec3 cc = mix(cShade, cLit, L);
    // we see the flat bases from below: thick middles are cool slate-blue, low-sun undersides catch rose-gold
    cc = mix(cc, cShade * 0.9, smoothstep(thr + 0.04, thr + 0.32, c) * (1.0 - lit * 0.6) * 0.55);
    cc += uSunColor * vec3(1.0, 0.84, 0.72) * lowSun * lowSun * (0.35 + 0.65 * azc) * (1.0 - thick * 0.5) * 0.26 * uSunVis;
    // silver/golden lining: thin cloud near the sun glows
    cc += uSunColor * (1.0 - thick) * pow(mup, 4.5) * (1.7 + 0.9 * lowSun) * uSunVis;
    // far clouds take on the horizon haze
    cc = mix(cc, hor * 1.02, hazeK * 0.75);
    col = mix(col, cc, dens * up * (1.0 - uOvercast * 0.7));
    // ---- overcast deck: low stratocumulus with rolls and lighter breaks ----
    if (uOvercast > 0.01) {
      vec2 ou = base * 0.3 + uDrift * 0.7;
      float o1 = fbmN(ou + warp * 0.6);
      float rolls = n2(vec2(dot(ou, wd) * 0.9, dot(ou, wp) * 3.2) + o1);
      float dd = o1 * 0.72 + rolls * 0.28;
      vec3 dark = uZenith * 0.78 * (1.0 - 0.12 * uCloudDark), light = uHorizon * 1.06;
      vec3 deck = mix(dark, light, smoothstep(0.32, 0.72, dd));
      deck = mix(deck, deck * 0.86, smoothstep(0.55, 0.75, n2(ou * 4.0 + 2.0)) * (1.0 - hazeK) * 0.6);
      deck += vec3(0.09, 0.09, 0.08) * pow(mu * 0.5 + 0.5, 6.0);
      deck = mix(deck, hor, hazeK * 0.85);
      col = mix(col, deck, uOvercast * smoothstep(-0.04, 0.06, d.y));
    }
  }
  // below the horizon: haze over the sea
  col = mix(col, hor * 0.97, smoothstep(0.0, -0.06, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky(sunDir, quality = 'medium') {
  const geo = new THREE.SphereGeometry(1, 48, 24);
  const defines = { SKY_OCT: quality === 'low' ? 4 : 5 };
  if (quality === 'low') defines.SKY_LQ = 1;
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, defines, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    uniforms: {
      uHorizon: { value: ATMOS.horizon.clone() }, uHorizonSun: { value: new THREE.Color('#f2e2c4') }, uZenith: { value: ATMOS.zenith.clone() },
      uSunDir: { value: sunDir.clone() }, uSunColor: { value: ATMOS.sunColor.clone() }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
      uCloud: { value: 0.5 }, uDrift: { value: new THREE.Vector2() }, uOvercast: { value: 0 }, uSunVis: { value: 1 }, uCloudDark: { value: 0 },
      uCirrus: { value: 0.5 }, uCumulus: { value: 0.5 }, uBank: { value: 0.6 }, uTorn: { value: 0 }, uCN: { value: cloudNoiseTexture() },
    },
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = 4; m.name = 'sky'; // last of the opaque objects (DRAW_ORDER in terrain-mesh.js): sits on the far plane, so hidden sky is never shaded
  return m;
}

const SEA_VERT = /* glsl */`
varying vec3 vWPos;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SEA_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uSunDir, uSunColor, uHorizon, uHorizonSun, uZenith; uniform sampler2D uCoast; uniform vec4 uCoastRect; uniform float uHasCoast;
uniform vec3 uDeep, uMid, uShallow, uFoam, uSand; uniform vec2 uWind; uniform float uChop, uFoamAmt, uSunVis, uCloudShadow, uOvercast;
uniform vec2 uShadowDrift; uniform sampler2D uTN;
varying vec3 vWPos;
#define SKY_OCT 3
${NOISE_GLSL}
#include <fog_pars_fragment>
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float coastD(vec2 p) {
  vec2 cuv = (p - uCoastRect.xy) * uCoastRect.zw;
  if (uHasCoast < 0.5 || cuv.x <= 0.0 || cuv.y <= 0.0 || cuv.x >= 1.0 || cuv.y >= 1.0) return -300.0;
  return (texture2D(uCoast, cuv).r - 0.5) * 400.0;
}
void main() {
  vec2 p = vWPos.xz;
  float t = uTime;
  float dist = length(cameraPosition.xz - p);
  vec3 v = normalize(cameraPosition - vWPos);
  float cd = coastD(p);
  // shore normal (points inland)
  vec2 sn = vec2(coastD(p + vec2(4.0, 0.0)) - coastD(p - vec2(4.0, 0.0)), coastD(p + vec2(0.0, 4.0)) - coastD(p - vec2(0.0, 4.0)));
  sn = length(sn) > 1e-3 ? normalize(sn) : vec2(0.0, -1.0);
  float surfZ = smoothstep(-160.0, -30.0, cd) * (1.0 - smoothstep(-2.0, 1.0, cd));
  vec2 wd = normalize(uWind + vec2(1e-4));
  float ts = t * (0.85 + 0.2 * uChop);
  // ---- wave slope: open-water swell + wind chop, plus shore-parallel rollers in the surf zone ----
  vec2 g = vec2(0.0);
  vec2 sw1 = normalize(vec2(-0.55, 0.83)), sw2 = normalize(vec2(-0.85, 0.5));
  g += sw1 * cos(dot(p, sw1) * 0.11 - ts * 0.9) * 0.05;
  g += sw2 * cos(dot(p, sw2) * 0.19 - ts * 1.25 + 1.3) * 0.035;
  g += wd * cos(dot(p, wd) * 0.42 - ts * 1.9) * 0.03 * uChop;
  float cn = n2(p * 0.12 + wd * t * 0.25), cx = n2(p * 0.12 + vec2(0.3, 0.0) + wd * t * 0.25), cz = n2(p * 0.12 + vec2(0.0, 0.3) + wd * t * 0.25);
  g += vec2(cx - cn, cz - cn) * 0.35 * uChop;
  float fineK = 1.0 - smoothstep(30.0, 380.0, dist);
  vec2 q = p * 0.85 + wd * t * 0.9;
  float f0 = n2(q), fx = n2(q + vec2(0.2, 0.0)), fz = n2(q + vec2(0.0, 0.2));
  g += vec2(fx - f0, fz - f0) * 0.45 * fineK * (0.55 + 0.45 * uChop);
  // wind lanes: long streaks of smoother and rougher water
  float lane = n2(vec2(dot(p, wd) * 0.004, dot(p, vec2(-wd.y, wd.x)) * 0.03) + 3.0);
  // rollers: phase increases toward the shore, so the crests travel in
  float jag = fbm3(p * 0.018) * 7.0;
  float ph = cd * 0.055 - t * 0.42 + jag;
  float roll = fract(ph);
  float face = smoothstep(0.0, 0.18, roll) * (1.0 - smoothstep(0.18, 0.6, roll));
  g += sn * (smoothstep(0.0, 0.2, roll) - smoothstep(0.2, 1.0, roll)) * 0.32 * surfZ;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  // a calmer normal for the reflection/Fresnel, so the sky reflection reads as broad bands, not marbling
  vec3 nR = normalize(vec3(-g.x * 0.35, 1.0, -g.y * 0.35));
  // ---- water body: deep slate offshore, teal, turquoise over the sand ----
  float sh = smoothstep(-200.0, -10.0, cd);
  vec3 water = mix(uDeep, uMid, smoothstep(0.0, 0.5, sh));
  water = mix(water, uShallow, smoothstep(0.55, 0.95, sh));
  water = mix(water, uSand * 0.8, smoothstep(-5.0, 0.5, cd) * 0.35);
  water *= 0.88 + 0.2 * n2(p * 0.004 + 7.0);
  water *= 0.92 + 0.12 * lane;
  // the steep face in front of each roller is darker and greener
  water = mix(water, uShallow * 0.7, face * surfZ * 0.35);
  // over the sand at the very edge: a thin film of water on wet sand
  float film = smoothstep(-1.5, 1.5, cd);
  water = mix(water, uSand * 0.62, film);
  // light: sun-lit body, darker in the troughs of the rollers
  water *= (0.55 + 0.45 * uSunVis) * (0.95 + 0.25 * clamp(dot(n, uSunDir), 0.0, 1.0));
  // cloud shadows race across the water on broken days (two-octave match with terrain)
  float cshRaw = texture2D(uTN, p * 0.00105 + uShadowDrift).a * 0.72 + texture2D(uTN, p * 0.0026 + uShadowDrift * 1.18 + 0.31).r * 0.28;
  float csh = smoothstep(0.45, 0.65, cshRaw);
  // ---- sky reflection with Fresnel ----
  float NdV = max(dot(nR, v), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 r = reflect(-v, nR); r.y = abs(r.y);
  vec3 rS = reflect(-v, n); rS.y = abs(rS.y);
  vec2 sxz = normalize(uSunDir.xz + 1e-5);
  float azc = dot(normalize(r.xz + 1e-5), sxz) * 0.5 + 0.5;
  float lowSunS = 1.0 - smoothstep(0.05, 0.55, uSunDir.y);
  vec3 hor = mix(uHorizon, uHorizonSun, pow(azc, 2.5) * uSunVis);
  vec3 sky = mix(hor, uZenith, 1.0 - exp(-r.y * 6.0)) * 0.86;
  vec3 col = mix(water, sky, clamp(fres * 0.5 + 0.05 + film * 0.3, 0.0, 1.0));
  col = mix(col, col * vec3(0.68, 0.74, 0.86), uCloudShadow * csh * 0.68);
  // ---- sun: tight highlight near, broad golden glitter path across the Firth when low ----
  float rs = max(dot(rS, uSunDir), 0.0);
  float rough = smoothstep(40.0, 3500.0, dist);
  float pw = mix(1300.0, 72.0, rough);
  float spec = pow(rs, pw) * mix(14.0, 2.1, rough) + pow(rs, 16.0) * (0.14 + 0.24 * lowSunS);
  vec2 gc = floor(p * 1.7 + wd * t * 1.5);
  float sp = h21(gc + floor(t * 7.0) * 0.137);
  spec += step(0.93, sp) * pow(rs, 7.0) * (5.2 + 3.5 * lowSunS) * (1.0 - smoothstep(150.0, 2600.0, dist));
  col += uSunColor * spec * uSunVis * (1.0 - csh * uCloudShadow * 1.15);
  // ---- foam: breaking crests and their trailing wake, swash at the waterline ----
  float zoneF = smoothstep(-70.0, -14.0, cd);
  float crest = smoothstep(0.0, 0.04, roll) * (1.0 - smoothstep(0.06, 0.5, roll));
  float brk = smoothstep(0.45, 0.75, n2(p * 0.04 + vec2(t * 0.05, 0.0)) * 0.75 + zoneF * 0.45);
  float foam = crest * zoneF * brk * (0.6 + 0.4 * n2(p * 0.7 + t * 0.6));
  // lacy trailing foam behind each crest
  float lace = smoothstep(0.55, 0.85, fbm3(p * 0.45 + sn * t * 0.5)) * (1.0 - smoothstep(0.05, 0.75, roll)) * zoneF;
  foam += lace * 0.3;
  // swash: foamy sheet right at the waterline
  float swash = 0.5 + 0.5 * sin(t * 0.7 + fbm3(p * 0.03) * 6.0);
  float edge = smoothstep(-2.5 - 3.0 * swash, -0.5, cd) * (1.0 - smoothstep(0.2 + swash * 1.2, 1.8 + swash * 1.2, cd));
  foam += edge * smoothstep(0.3, 0.65, n2(p * 0.7 + t * 0.8) * 0.6 + 0.4 * swash);
  foam *= uFoamAmt;
  // white horses offshore when it's blowing
  float wcN = n2(p * 0.09 + wd * t * 0.6);
  float wc = smoothstep(0.86 - 0.04 * uChop, 0.96, wcN) * n2(p * 0.8 + t) * max(0.0, uChop - 1.0) * 0.9;
  foam += wc * (1.0 - smoothstep(1500.0, 4500.0, dist));
  vec3 fc = uFoam * (0.62 + 0.38 * uSunVis) * (0.9 + 0.25 * clamp(dot(n, uSunDir), 0.0, 1.0));
  col = mix(col, fc, clamp(foam, 0.0, 0.95));
  // sea mist lying on the horizon
  float mist = smoothstep(1800.0, 11000.0, dist) * (0.6 + 0.2 * n2(p * 0.0007 + t * 0.01));
  col = mix(col, hor * 1.0, mist);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function makeSea(sunDir, coastTex, noiseTex) {
  const geo = new THREE.CircleGeometry(1, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: sunDir.clone() }, uSunColor: { value: ATMOS.sunColor.clone() },
      uHorizon: { value: ATMOS.horizon.clone() }, uHorizonSun: { value: new THREE.Color('#f2e2c4') }, uZenith: { value: ATMOS.zenith.clone() },
      uCoast: { value: null }, uCoastRect: { value: new THREE.Vector4() }, uHasCoast: { value: 0 },
      uDeep: { value: new THREE.Color('#1d4c63') }, uMid: { value: new THREE.Color('#2a7188') }, uShallow: { value: new THREE.Color('#56b0a6') },
      uFoam: { value: new THREE.Color('#f5f7f2') }, uSand: { value: new THREE.Color('#cdbb8e') },
      uWind: { value: new THREE.Vector2(1, 0) }, uChop: { value: 1 }, uFoamAmt: { value: 1 }, uSunVis: { value: 1 }, uOvercast: { value: 0 },
      uCloudShadow: { value: 0 }, uShadowDrift: { value: new THREE.Vector2() }, uTN: { value: null }, uCN: { value: null },
    }]),
  });
  // textures must not go through UniformsUtils.merge (it clones them)
  mat.uniforms.uCN.value = cloudNoiseTexture();
  mat.uniforms.uTN.value = noiseTex || cloudNoiseTexture();
  if (coastTex && coastTex.tex) { mat.uniforms.uCoast.value = coastTex.tex; mat.uniforms.uCoastRect.value = coastTex.rect; mat.uniforms.uHasCoast.value = 1; }
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0;
  m.frustumCulled = false; m.name = 'sea';
  m.renderOrder = 3; // after the ground, see DRAW_ORDER in terrain-mesh.js
  return m;
}

// Distant hills on several bearings: the Fife coast and the Lomonds across the Firth (north), Bass Rock crag (ENE),
// North Berwick Law (east), the Lammermuirs inland (south), and the Pentlands / Arthur's Seat hills to the west.
// Includes layered heather/moorland shading, drifting cloud shadows, sunlit flanks, and distant coastal villages.
const HILL_VERT = /* glsl */`
attribute float aH; attribute float aSlope;
varying float vH; varying float vSlope; varying vec3 vW; varying vec3 vL;
void main() {
  vH = aH; vSlope = aSlope; vL = position;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HILL_FRAG = /* glsl */`
uniform vec3 uBody, uHaze, uSunCol, uSunDir; uniform float uK, uLit, uHasVillages, uEveningGlow, uCloudShadow;
uniform vec2 uShadowDrift;
varying float vH; varying float vSlope; varying vec3 vW; varying vec3 vL;
float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  // Subtle moorland heather & sunlit flank shading across the distant slopes
  float n1 = hn(vec2(vL.x * 0.00055, vH * 3.5));
  float n2 = hn(vec2(vL.x * 0.0018 + 4.0, vH * 7.0));
  vec3 moor = mix(uBody, uBody * vec3(1.06, 0.96, 1.08), smoothstep(0.45, 0.78, n1) * smoothstep(0.25, 0.85, vH));
  // Lower slopes carry muted Scottish farmland / wooded foothill tones
  vec3 foot = mix(uBody * vec3(0.95, 1.05, 0.92), uBody * vec3(1.12, 1.08, 0.88), smoothstep(0.35, 0.72, n2));
  vec3 body = mix(foot, moor, smoothstep(0.18, 0.58, vH));
  // Slope shading toward the sun + drifting cloud shadows over the hills
  vec3 dir = normalize(vW - cameraPosition);
  float sunSide = pow(max(dot(normalize(dir.xz), normalize(uSunDir.xz)), 0.0), 2.5);
  float flank = clamp(0.5 + vSlope * 1.4 * sign(uSunDir.x - dir.x), 0.0, 1.0);
  float cloud = smoothstep(0.42, 0.68, hn(vW.xz * 0.00028 + uShadowDrift * 0.45));
  body *= (0.86 + 0.24 * flank * uLit) * (1.0 - cloud * uCloudShadow * 0.28);
  // Hazy sea mist at the foot, denser colour along the ridge, warm rim on the sun side
  vec3 c = mix(uHaze, body, smoothstep(0.0, 0.88, vH) * uK);
  c += uSunCol * (sunSide * smoothstep(0.45, 1.0, vH) * 0.1 + flank * smoothstep(0.5, 0.95, vH) * 0.05) * uLit * uK;
  // Distant coastal Fife & East Lothian villages along the lower shore band
  if (uHasVillages > 0.5 && vH > 0.02 && vH < 0.26) {
    float cluster = smoothstep(0.68, 0.84, hn(vec2(vL.x * 0.00062 + 1.9, 2.4)));
    float houseCell = hh(vec2(floor(vL.x * 0.016), floor(vH * 55.0)));
    float house = cluster * step(0.76, houseCell) * (1.0 - smoothstep(0.18, 0.26, vH));
    vec3 harl = mix(vec3(0.93, 0.9, 0.84), vec3(0.76, 0.54, 0.44), step(0.88, houseCell));
    c = mix(c, mix(uHaze, harl, uK * 0.75), house * 0.55);
    // Soft warm amber village lights twinkling across the Firth at golden evening
    float lamp = cluster * step(0.89, hh(vec2(floor(vL.x * 0.022) + 7.0, floor(vH * 70.0)))) * (1.0 - smoothstep(0.16, 0.24, vH));
    c += vec3(1.0, 0.78, 0.42) * lamp * uEveningGlow * 0.75 * uK;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeFarCoast() {
  const group = new THREE.Group();
  const layers = [];
  // bearing: radians clockwise from north. dist: metres. k: how much body colour survives the haze (0..1)
  const mk = ({ bearing, dist, span, hmax, seed, segs = 240, peaks = [], k, rough = 1, cliff = 0, villages = false }) => {
    const pos = [], idx = [], hh = [], slopes = [], hs = [];
    for (let i = 0; i <= segs; i++) {
      const x = -span / 2 + (span * i) / segs;
      const env = Math.max(0, 1 - Math.pow(Math.abs(x) / (span * 0.5), 4));
      let h = (0.25 + 0.75 * (0.5 + 0.5 * fbm2(x / 3200 + seed, seed, 5))) * hmax * env;
      h += rough * hmax * 0.08 * fbm2(x / 400 + seed * 3, seed, 3);
      for (const pk of peaks) {
        const u = Math.abs(x - pk.x) / pk.w;
        if (u < 1) h = Math.max(h, pk.h * (pk.cone ? (1 - u) ** 1.25 : (1 - u * u) ** 1.6) + h * 0.3 * u);
      }
      h = Math.max(h, 8) + cliff * env;
      hs.push(h);
    }
    const dx = span / segs;
    for (let i = 0; i <= segs; i++) {
      const x = -span / 2 + (span * i) / segs;
      const h = hs[i];
      const sl = (hs[Math.min(segs, i + 1)] - hs[Math.max(0, i - 1)]) / (2 * dx) * 6;
      const z = -dist - 900 * fbm2(x / 9000, seed + 3, 2);
      pos.push(x, -40, z, x, h, z);
      hh.push(0, 1);
      slopes.push(sl, sl);
      if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1));
    g.setAttribute('aSlope', new THREE.Float32BufferAttribute(slopes, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: HILL_VERT, fragmentShader: HILL_FRAG, depthWrite: true, side: THREE.DoubleSide,
      uniforms: {
        uBody: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uK: { value: k }, uLit: { value: 1 },
        uHasVillages: { value: villages ? 1 : 0 }, uEveningGlow: { value: 0 },
        uCloudShadow: { value: 0.35 }, uShadowDrift: { value: new THREE.Vector2() },
      },
    });
    const m = new THREE.Mesh(g, mat);
    m.rotation.y = -bearing;
    m.frustumCulled = false;
    m.userData.k = k;
    layers.push(m);
    group.add(m);
    return m;
  };
  // north, back to front: the Lomonds, the Fife coast with Largo Law, a nearer coastal headland with Fife fishing villages
  mk({ bearing: -0.15, dist: 17500, span: 70000, hmax: 540, seed: 4.2, segs: 220, k: 0.36, peaks: [{ x: -9000, h: 530, w: 3600 }, { x: -5200, h: 480, w: 3000 }] });
  mk({ bearing: -0.05, dist: 14500, span: 58000, hmax: 270, seed: 1.3, segs: 260, k: 0.52, peaks: [{ x: 2500, h: 340, w: 1500, cone: true }] });
  mk({ bearing: 0.05, dist: 12200, span: 30000, hmax: 95, seed: 7.1, segs: 220, k: 0.65, cliff: 10, villages: true });
  // east-northeast: Bass Rock granite island crag out in the Firth
  mk({ bearing: 0.62, dist: 11200, span: 3400, hmax: 22, seed: 3.3, segs: 80, k: 0.7, rough: 1.2, peaks: [{ x: 0, h: 118, w: 420 }] });
  // south: the Lammermuirs, a long smooth moorland ridge, and nearer rolling East Lothian farmland hills with hamlets
  mk({ bearing: Math.PI + 0.1, dist: 16500, span: 54000, hmax: 530, seed: 2.7, segs: 200, k: 0.44, rough: 0.4 });
  mk({ bearing: Math.PI - 0.25, dist: 8800, span: 28000, hmax: 165, seed: 5.5, segs: 180, k: 0.58, rough: 0.6, villages: true, peaks: [{ x: 3000, h: 195, w: 1800 }, { x: -4600, h: 150, w: 2200 }] });
  // east: North Berwick Law volcanic cone rising out of coastal farmland
  mk({ bearing: Math.PI / 2 + 0.05, dist: 7800, span: 16000, hmax: 55, seed: 8.8, segs: 160, k: 0.65, villages: true, peaks: [{ x: 300, h: 198, w: 1120, cone: true }] });
  // west / south-west: Arthur's Seat & the Pentlands behind Edinburgh
  mk({ bearing: -Math.PI / 2 - 0.32, dist: 15800, span: 34000, hmax: 175, seed: 9.9, segs: 180, k: 0.34, villages: true, peaks: [{ x: -1500, h: 270, w: 1600 }, { x: 5200, h: 440, w: 5200 }, { x: -7200, h: 210, w: 2400 }] });
  group.name = 'farCoast';
  group.userData.layers = layers;
  return group;
}

// ---------- atmosphere controller ----------
// Owns lights, sky, sea, far hills and fog; drives them every frame from the weather + time-of-day blend.
export function createAtmosphere(root, scene, { quality = 'medium', coastTex = null, noiseTex = null, sea: wantSea = true, farCoast: wantFar = true, fogNear = 420, fogFar = 6500 } = {}) {
  const lights = makeLights(root, quality);
  const sky = makeSky(lights.sunDir, quality);
  root.add(sky);
  const sea = wantSea ? makeSea(lights.sunDir, coastTex, noiseTex) : null;
  if (sea) { sea.material.uniforms.fogColor.value.copy(ATMOS.fog); root.add(sea); }
  const far = wantFar ? makeFarCoast() : null;
  if (far) root.add(far);
  const fx = createWeatherFx();
  const drift = new THREE.Vector2(), shDrift = new THREE.Vector2();
  const prevFog = scene.fog, prevBg = scene.background;
  scene.fog = new THREE.Fog(ATMOS.fog.clone(), fogNear, fogFar);
  scene.background = ATMOS.horizon.clone();
  // scratch colours
  const C = { zen: new THREE.Color(), hor: new THREE.Color(), horS: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), hemiS: new THREE.Color(), haze: new THREE.Color(), tmp: new THREE.Color(), body: new THREE.Color() };
  const hillBody = new THREE.Color('#5d6f86');
  const fwd = new THREE.Vector3();
  let flick = 0;
  const atm = {
    lights, sky, sea, far, fx,
    get W() { return fx.cur; },
    get T() { return fx.tcur; },
    get flicker() { return flick; },
    colors: C,
    // combined values the rest of the world reads after update()
    update(dt, time, wx, wz, speed, camera, tu, heightAt) {
      fx.step(dt);
      const W = fx.cur, T = fx.tcur;
      sunDirFrom(T.sunAz, T.sunEl, lights.sunDir);
      C.zen.copy(W.zenith).multiply(T.skyTint);
      C.hor.copy(W.horizon).multiply(T.horizonTint);
      C.horS.copy(W.horizonSun).multiply(T.horizonSunTint);
      // low sun reddens the light; overcast hides it
      C.sun.copy(W.sunColor).multiply(T.sunTint);
      C.fog.copy(W.fog).multiply(T.fogTint);
      C.haze.copy(W.haze).multiply(T.fogTint);
      C.hemiS.copy(W.hemiSky).multiply(T.skyTint);
      // clouds and cloud shadows drift smoothly with the wind across the links and Firth
      const cs = (0.55 + speed * 0.28) * W.cloudSpeed * 0.0042 * dt;
      drift.x += wx * cs; drift.y += wz * cs;
      shDrift.x -= wx * cs * 2.4; shDrift.y -= wz * cs * 2.4;
      const su = sky.material.uniforms;
      su.uTime.value = time; su.uDrift.value.copy(drift); su.uWind.value.set(wx, wz);
      su.uZenith.value.copy(C.zen); su.uHorizon.value.copy(C.hor); su.uHorizonSun.value.copy(C.horS); su.uCloud.value = W.cloud;
      su.uOvercast.value = W.overcast; su.uSunVis.value = W.sunVis; su.uCloudDark.value = W.cloudDark; su.uSunColor.value.copy(C.sun);
      su.uCirrus.value = W.cirrus; su.uCumulus.value = W.cumulus; su.uBank.value = W.bank; su.uTorn.value = W.torn;
      su.uSunDir.value.copy(lights.sunDir);
      // sun breaks through broken cloud on blustery days
      flick = W.flicker > 0.001 ? W.flicker * THREE.MathUtils.clamp(0.5 + 0.9 * Math.sin(time * 0.31) * Math.sin(time * 0.17 + 1.3), 0, 1) : 0;
      const elK = THREE.MathUtils.smoothstep(lights.sunDir.y, 0.02, 0.3);
      lights.sun.intensity = W.sun * T.sunMul * (1 - flick * 0.72) * (0.7 + 0.3 * elK);
      lights.sun.color.copy(C.sun);
      lights.hemi.intensity = W.hemi * T.hemiMul * (1 + flick * 0.15);
      lights.hemi.color.copy(C.hemiS); lights.hemi.groundColor.copy(W.hemiGround);
      if (scene.fog && scene.fog.isFog) { scene.fog.color.copy(C.fog); scene.fog.near = W.fogNear; scene.fog.far = W.fogFar; }
      if (scene.background && scene.background.isColor) scene.background.copy(C.hor);
      if (far) {
        C.body.copy(hillBody).lerp(C.zen, 0.25).lerp(C.hor, W.overcast * 0.55);
        for (const m of far.userData.layers) {
          const u = m.material.uniforms;
          u.uBody.value.copy(C.body); u.uHaze.value.copy(C.hor).lerp(C.fog, 0.5);
          u.uK.value = m.userData.k * (1 - W.overcast * 0.45) * (0.75 + 0.25 * T.hazeMul);
          u.uSunCol.value.copy(C.sun); u.uSunDir.value.copy(lights.sunDir); u.uLit.value = W.sunVis;
          if (u.uEveningGlow) u.uEveningGlow.value = (T.eveningGlow || 0) * (1 - W.overcast * 0.5);
          if (u.uCloudShadow) u.uCloudShadow.value = W.cloudShadow;
          if (u.uShadowDrift) u.uShadowDrift.value.copy(shDrift);
        }
      }
      if (sea) {
        const u = sea.material.uniforms;
        u.uTime.value = time; u.uWind.value.set(wx, wz);
        u.uChop.value = W.chop; u.uFoamAmt.value = W.foam; u.uSunVis.value = W.sunVis * (1 - flick * 0.8);
        u.uDeep.value.copy(W.deep); u.uMid.value.copy(W.mid); u.uShallow.value.copy(W.shallow);
        u.uHorizon.value.copy(C.hor); u.uHorizonSun.value.copy(C.horS); u.uZenith.value.copy(C.zen); u.fogColor.value.copy(C.fog);
        u.uSunColor.value.copy(C.sun); u.uSunDir.value.copy(lights.sunDir);
        u.uCloudShadow.value = W.cloudShadow; u.uShadowDrift.value.copy(shDrift); u.uOvercast.value = W.overcast;
      }
      if (tu) {
        tu.uCloudShadow.value = W.cloudShadow; tu.uShadowDrift.value.copy(shDrift);
        tu.uSunDirW.value.copy(lights.sunDir); tu.uSunCol.value.copy(C.sun).multiplyScalar(W.sunVis * (1 - flick * 0.7) * (0.4 + 0.6 * elK));
        tu.uHaze.value.copy(C.haze); tu.uGround.value.set(W.ground.r, W.ground.g, W.ground.b, W.groundSat);
        tu.uHazeAmt.value = W.hazeAmt * T.hazeMul; tu.uSkyCol.value.copy(C.hor).lerp(C.zen, 0.3);
        if (tu.uShadowTint) tu.uShadowTint.value.copy(W.shadowTint);
        if (tu.uAOAmt) tu.uAOAmt.value = W.ao;
        if (tu.uDew) tu.uDew.value = T.dew * (1 - W.overcast * 0.85);
        if (tu.uMorningMist) tu.uMorningMist.value = (T.mist || 0) * (1 - W.overcast * 0.6);
        if (tu.uRimBoost) tu.uRimBoost.value = T.rimBoost || 1;
      }
      if (camera) {
        const cp = camera.position;
        const farP = camera.far || 20000;
        sky.position.copy(cp); sky.scale.setScalar(Math.min(1000, farP * 0.5));
        if (sea) {
          const r = Math.min(16000, farP * 0.97);
          sea.position.set(Math.round(cp.x / 64) * 64, 0, Math.round(cp.z / 64) * 64);
          sea.scale.set(r, 1, r);
        }
        if (far) {
          const s = Math.min(1, (farP * 0.85) / 17500);
          far.position.set(cp.x * (1 - s), 0, cp.z * (1 - s));
          far.scale.setScalar(s);
        }
        // shadow box follows the camera, a little ahead of it
        camera.getWorldDirection(fwd); fwd.y = 0;
        if (fwd.lengthSq() > 1e-6) fwd.normalize();
        const ext = lights.sun.shadow.camera.right;
        const tx = cp.x + fwd.x * ext * 0.6, tz = cp.z + fwd.z * ext * 0.6;
        const ty = heightAt ? heightAt(tx, tz) : 0;
        const snap = (2 * ext) / lights.sun.shadow.mapSize.x;
        const sx = Math.round(tx / snap) * snap, sz = Math.round(tz / snap) * snap;
        lights.sun.target.position.set(sx, ty, sz);
        lights.sun.position.set(sx + lights.sunDir.x * 300, ty + lights.sunDir.y * 300, sz + lights.sunDir.z * 300);
        lights.sun.target.updateMatrixWorld();
      }
    },
    // grade parameters for post.js, from the weather and the time of day
    gradeParams(p) {
      const W = fx.cur, T = fx.tcur;
      p.sat = W.grade.sat; p.contrast = W.grade.contrast; p.warm = W.grade.warm + T.warmAdd * (1 - W.overcast);
      p.lift = W.grade.lift; p.vignette = W.grade.vignette; p.bloom = W.grade.bloom * (1 + T.warmAdd * 0.4 * W.sunVis);
      p.sunDir = lights.sunDir; p.sunVis = W.sunVis * (1 - flick * 0.8); p.sunColor = C.sun;
      return p;
    },
    dispose() {
      if (lights.sun.shadow.map) lights.sun.shadow.map.dispose();
      scene.fog = prevFog; scene.background = prevBg;
    },
  };
  return atm;
}
