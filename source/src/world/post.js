// Optional post-processing for medium/high. Low (and any failure) falls back to a plain renderer.render().
// Chain: MSAA HalfFloat scene render -> (high: half-res bloom) -> one final pass that does the filmic grade,
// split tone, sun glow and ghosts, vignette, ACES tone mapping (respects renderer.toneMappingExposure),
// sRGB output and a tiny dither (no banding in the big sky gradients).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uWarm: { value: 0.5 }, uLift: { value: 0 },
    uVignette: { value: 0.3 }, uAspect: { value: 1.7 }, uExposure: { value: 1.0 }, uTime: { value: 0 },
    uSunUV: { value: new THREE.Vector2(0.5, 0.5) }, uSunOn: { value: 0 }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
    uFlare: { value: 1 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uSat, uContrast, uWarm, uLift, uVignette, uAspect, uExposure, uTime, uSunOn, uFlare;
    uniform vec2 uSunUV; uniform vec3 uSunCol;
    varying vec2 vUv;
    vec3 gRRTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c) {
      const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      c = I * (c / 0.6); c = gRRTFit(c); return clamp(O * c, 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) { return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
    float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure;
      // sun glow and faint lens ghosts, only while the sun disc itself is visible in the frame
      if (uSunOn > 0.001) {
        float vis = 0.0;
        for (int i = 0; i < 5; i++) {
          float a = float(i) * 1.2566;
          vec2 o = i == 0 ? vec2(0.0) : vec2(cos(a), sin(a)) * vec2(0.006 / uAspect, 0.006);
          vis += smoothstep(2.5, 7.0, lum(texture2D(tDiffuse, uSunUV + o).rgb));
        }
        vis *= 0.2 * uSunOn;
        vec2 asp = vec2(uAspect, 1.0);
        float r = length((vUv - uSunUV) * asp);
        vec3 glow = uSunCol * (exp(-r * 5.0) * 0.18 + exp(-r * 18.0) * 0.35);
        vec2 axis = vec2(0.5) - uSunUV;
        float g1 = smoothstep(0.07, 0.03, length((vUv - (uSunUV + axis * 1.45)) * asp));
        float g2 = smoothstep(0.035, 0.012, length((vUv - (uSunUV + axis * 1.9)) * asp));
        float g3 = smoothstep(0.16, 0.1, length((vUv - (uSunUV + axis * 0.65)) * asp)) * smoothstep(0.06, 0.13, length((vUv - (uSunUV + axis * 0.65)) * asp));
        vec3 ghosts = vec3(1.0, 0.75, 0.45) * g1 * 0.035 + vec3(0.5, 0.8, 1.0) * g2 * 0.05 + vec3(0.7, 0.9, 0.8) * g3 * 0.02;
        c += (glow + ghosts * uFlare) * vis;
      }
      // contrast around mid-grey in log space keeps highlights intact
      vec3 lc = log2(max(c, 1e-5));
      lc = (lc + 2.47) * uContrast - 2.47;
      c = exp2(lc);
      float l = lum(c);
      c = mix(vec3(l), c, uSat);
      // split tone: cool blue-violet shadows, warm cream highlights
      float hl = smoothstep(0.03, 0.8, l);
      c *= mix(vec3(0.94, 0.98, 1.07), vec3(1.0 + 0.06 * uWarm, 1.0 + 0.015 * uWarm, 1.0 - 0.06 * uWarm), hl);
      c += uLift * vec3(0.9, 0.95, 1.0);
      // vignette
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      c *= 1.0 - uVignette * smoothstep(0.4, 1.2, length(q));
      c = toSRGB(aces(c));
      // dither: half an 8-bit step of triangular noise
      float n = h12(gl_FragCoord.xy + fract(uTime) * 61.0) + h12(gl_FragCoord.yx * 1.31 + 7.0) - 1.0;
      c += n / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createPost(quality) {
  if (quality === 'low') return null;
  let composer = null, fin = null, bloom = null, failed = false, w = 0, h = 0, pr = 0, sceneRef = null, camRef = null, renderPass = null;
  const size = new THREE.Vector2();
  const sp = new THREE.Vector3(), cd = new THREE.Vector3();
  function init(renderer, scene, camera) {
    renderer.getSize(size);
    pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), {
      type: THREE.HalfFloatType, samples: !renderer.capabilities.isWebGL2 ? 0 : (quality === 'medium' && pr > 1.5 ? 2 : 4),
    });
    composer = new EffectComposer(renderer, rt);
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    if (quality === 'high') {
      bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.25, 0.55, 1.1);
      composer.addPass(bloom);
    }
    fin = new ShaderPass(FinalShader);
    composer.addPass(fin);
    w = size.x; h = size.y; sceneRef = scene; camRef = camera;
  }
  return {
    params: { sat: 1.08, contrast: 1.06, warm: 0.5, lift: 0, vignette: 0.3, bloom: 0.25, sunDir: null, sunVis: 1, sunColor: null, time: 0 },
    render(renderer, scene, camera) {
      if (failed) { renderer.render(scene, camera); return; }
      try {
        if (!composer) init(renderer, scene, camera);
        renderer.getSize(size);
        const npr = renderer.getPixelRatio();
        if (size.x !== w || size.y !== h || npr !== pr) {
          w = size.x; h = size.y; pr = npr;
          composer.setPixelRatio(pr); composer.setSize(w, h);
        }
        if (scene !== sceneRef) { renderPass.scene = scene; sceneRef = scene; }
        if (camera !== camRef) { renderPass.camera = camera; camRef = camera; }
        const u = fin.uniforms, p = this.params;
        u.uSat.value = p.sat; u.uContrast.value = p.contrast; u.uWarm.value = p.warm; u.uVignette.value = p.vignette; u.uLift.value = p.lift || 0;
        u.uAspect.value = w / Math.max(1, h);
        u.uExposure.value = renderer.toneMappingExposure ?? 1;
        u.uTime.value = p.time || 0;
        if (bloom) bloom.strength = p.bloom ?? 0.25;
        // project the sun into the frame
        u.uSunOn.value = 0;
        if (p.sunDir && p.sunVis > 0.01) {
          camera.getWorldDirection(cd);
          const facing = cd.dot(p.sunDir);
          if (facing > 0.2) {
            sp.copy(camera.position).addScaledVector(p.sunDir, 1000).project(camera);
            const x = sp.x * 0.5 + 0.5, y = sp.y * 0.5 + 0.5;
            const edge = Math.min(x, 1 - x, y, 1 - y);
            u.uSunUV.value.set(x, y);
            u.uSunOn.value = p.sunVis * THREE.MathUtils.smoothstep(edge, -0.02, 0.08) * THREE.MathUtils.smoothstep(facing, 0.2, 0.5);
            if (p.sunColor) u.uSunCol.value.copy(p.sunColor);
          }
        }
        composer.render();
      } catch (e) {
        console.warn('[world] post-processing disabled:', e);
        failed = true;
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      }
    },
    dispose() { if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.passes.forEach((p) => p.dispose && p.dispose()); } },
  };
}
