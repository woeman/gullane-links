// Procedural WebAudio for the Gullane golf game. No audio files: everything is synthesised.
//
//   audio.init()                       call on the first user gesture (handles the iOS unlock)
//   audio.setMuted(bool) / isMuted() / setVolume(0..1)
//   audio.setAmbience({ windSpeed /* m/s */, nearSea: 0..1, weather: 'sunny'|'overcast'|'blustery' })
//   audio.play(name, opts?)            see SOUND_NAMES; opts: { volume 0..1, power 0..1, pan -1..1 }
//
// Never throws: with no AudioContext (old browser, test runner) every call is a no-op.
// CPU: noise buffers are generated once per context; no ScriptProcessor; ambience scheduling runs on a
// light timer (a handful of nodes every few seconds). The context is suspended while muted or hidden.
//
// Every synth takes (ctx, dest, t0, opts), so it can render into an OfflineAudioContext for tests:
//   renderSound(name, opts) / renderAmbience(params, seconds) -> Promise<AudioBuffer>

export const SOUND_NAMES = [
  'swing', 'strike_driver', 'strike_iron', 'strike_wedge', 'strike_putt', 'mishit', 'land_fairway', 'land_green',
  'bunker', 'splash', 'cup', 'flag_hit', 'applause_soft', 'ui_click', 'ui_tick',
];

// ---------------------------------------------------------------------------------------------
// Shared helpers

const noiseCache = new WeakMap();

/** White, pink and brown noise buffers (2.5 s, mono), generated once per context. */
function noise(ctx) {
  let n = noiseCache.get(ctx);
  if (n) return n;
  const len = Math.floor(ctx.sampleRate * 2.5);
  const mk = () => ctx.createBuffer(1, len, ctx.sampleRate);
  const white = mk(), pink = mk(), brown = mk();
  const w = white.getChannelData(0), p = pink.getChannelData(0), b = brown.getChannelData(0);
  let seed = 22222;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const x = rnd();
    w[i] = x * 0.9;
    // Paul Kellet's pink filter
    b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852;
    b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.105; b6 = x * 0.115926;
    last = (last + 0.02 * x) / 1.02; b[i] = last * 3.2;
  }
  // Short crossfade at the loop point so looping is seamless.
  const fade = Math.floor(ctx.sampleRate * 0.05);
  for (const d of [w, p, b]) for (let i = 0; i < fade; i++) { const k = i / fade; d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k; }
  n = { white, pink, brown };
  noiseCache.set(ctx, n);
  return n;
}

function noiseSrc(ctx, kind = 'white', loop = false) {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx)[kind];
  s.loop = loop;
  return s;
}

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Percussive envelope on a GainNode: 0 -> peak in `a` seconds, exponential decay over `d` seconds. */
function perc(g, t, a, peak, d) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function gainNode(ctx, v = 1) { const g = ctx.createGain(); g.gain.value = v; return g; }
function filter(ctx, type, freq, Q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; }
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[0]; }

function panner(ctx, pan) {
  if (!pan || !ctx.createStereoPanner) return null;
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); return p;
}

/** A decaying sine partial (optionally gliding) into dest. */
function tone(ctx, dest, t, { f, f2, type = 'sine', a = 0.002, peak = 0.3, d = 0.1, glide = 0.05 }) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + glide);
  const g = ctx.createGain(); perc(g, t, a, peak, d);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + a + d + 0.05);
  return o;
}

/** A filtered noise burst into dest. */
function burst(ctx, dest, t, { kind = 'white', type = 'bandpass', f = 1000, f2, Q = 1, a = 0.002, peak = 0.3, d = 0.1, glide }) {
  const s = noiseSrc(ctx, kind);
  const fl = filter(ctx, type, f, Q);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + (glide || a + d));
  const g = ctx.createGain(); perc(g, t, a, peak, d);
  chain(s, fl, g); g.connect(dest);
  const off = Math.random() * 2;
  s.start(t, off); s.stop(t + a + d + 0.05);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Sound effects. Each returns its approximate duration in seconds.

const SYNTHS = {
  swing(ctx, out, t, o) {
    const p = clamp(o.power ?? 0.8, 0.2, 1.05);
    const dur = 0.42 - p * 0.12;
    const s = noiseSrc(ctx, 'pink');
    const bp = filter(ctx, 'bandpass', 300, 1.6);
    bp.frequency.setValueAtTime(260, t);
    bp.frequency.exponentialRampToValueAtTime(900 + 1500 * p, t + dur * 0.62);
    bp.frequency.exponentialRampToValueAtTime(420, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 + 0.55 * p, t + dur * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(s, bp, g); g.connect(out);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return dur;
  },

  // Crisp, hollow 'tock' with a titanium ping.
  strike_driver(ctx, out, t, o) {
    const p = clamp(o.power ?? 0.9, 0.3, 1.05);
    const v = 0.55 + 0.45 * p;
    burst(ctx, out, t, { type: 'highpass', f: 3500, Q: 0.7, peak: 0.55 * v, d: 0.012 });           // contact click
    tone(ctx, out, t, { f: 1150, f2: 900, peak: 0.42 * v, d: 0.05, glide: 0.04 });                   // hollow body
    tone(ctx, out, t, { f: 560, f2: 380, peak: 0.3 * v, d: 0.06, glide: 0.05 });
    tone(ctx, out, t + 0.001, { f: 3480, peak: 0.1 * v, d: 0.22 });                                  // ping
    tone(ctx, out, t + 0.001, { f: 5230, peak: 0.05 * v, d: 0.16 });
    tone(ctx, out, t, { f: 140, f2: 80, peak: 0.25 * v, d: 0.06, glide: 0.05 });                      // weight
    return 0.3;
  },

  // Compressed 'click-thud' plus a brush of turf.
  strike_iron(ctx, out, t, o) {
    const p = clamp(o.power ?? 0.9, 0.3, 1.05);
    const v = 0.55 + 0.45 * p;
    burst(ctx, out, t, { type: 'highpass', f: 4200, peak: 0.6 * v, d: 0.008 });
    tone(ctx, out, t, { f: 2300, f2: 1700, peak: 0.22 * v, d: 0.018, glide: 0.015 });
    tone(ctx, out, t + 0.002, { f: 240, f2: 120, peak: 0.5 * v, d: 0.07, glide: 0.06 });
    burst(ctx, out, t + 0.004, { type: 'bandpass', f: 1200, Q: 0.9, peak: 0.25 * v, d: 0.035 });
    burst(ctx, out, t + 0.012, { kind: 'pink', type: 'bandpass', f: 2600, f2: 900, Q: 0.6, a: 0.01, peak: 0.16 * v, d: 0.12 }); // divot
    return 0.2;
  },

  strike_wedge(ctx, out, t, o) {
    const p = clamp(o.power ?? 0.7, 0.1, 1.05);
    const v = 0.45 + 0.4 * p;
    burst(ctx, out, t, { type: 'highpass', f: 3000, peak: 0.35 * v, d: 0.007 });
    tone(ctx, out, t, { f: 1500, f2: 1100, peak: 0.16 * v, d: 0.02, glide: 0.02 });
    tone(ctx, out, t + 0.002, { f: 200, f2: 110, peak: 0.42 * v, d: 0.07, glide: 0.06 });
    burst(ctx, out, t + 0.008, { kind: 'pink', type: 'bandpass', f: 1800, f2: 700, Q: 0.6, a: 0.012, peak: 0.2 * v, d: 0.16 });
    return 0.22;
  },

  // Gentle putter 'tock'.
  strike_putt(ctx, out, t, o) {
    const p = clamp(o.power ?? 0.5, 0.05, 1);
    const v = 0.35 + 0.5 * p;
    burst(ctx, out, t, { type: 'bandpass', f: 2800, Q: 1.2, peak: 0.18 * v, d: 0.006 });
    tone(ctx, out, t, { f: 920, f2: 860, peak: 0.36 * v, d: 0.05, glide: 0.03 });
    tone(ctx, out, t, { f: 1840, peak: 0.08 * v, d: 0.035 });
    tone(ctx, out, t, { f: 300, f2: 220, peak: 0.12 * v, d: 0.04 });
    return 0.12;
  },

  // Dull, buzzy, toe-of-the-club thud.
  mishit(ctx, out, t, o) {
    const v = o.power ?? 0.8;
    burst(ctx, out, t, { kind: 'pink', type: 'lowpass', f: 700, peak: 0.55 * v, d: 0.09 });
    tone(ctx, out, t, { f: 110, f2: 70, peak: 0.45 * v, d: 0.12, glide: 0.1 });
    const sq = ctx.createOscillator(); sq.type = 'square'; sq.frequency.value = 170;
    const lp = filter(ctx, 'lowpass', 900); const g = ctx.createGain(); perc(g, t, 0.003, 0.12 * v, 0.14);
    chain(sq, lp, g); g.connect(out); sq.start(t); sq.stop(t + 0.2);
    return 0.22;
  },

  land_fairway(ctx, out, t, o) {
    const v = clamp(o.power ?? 0.7, 0.1, 1);
    burst(ctx, out, t, { kind: 'pink', type: 'lowpass', f: 380, peak: 0.6 * v, d: 0.07 });
    tone(ctx, out, t, { f: 85, f2: 55, peak: 0.42 * v, d: 0.08, glide: 0.07 });
    burst(ctx, out, t + 0.005, { kind: 'pink', type: 'bandpass', f: 1400, Q: 0.7, peak: 0.07 * v, d: 0.05 }); // grass rustle
    return 0.15;
  },

  land_green(ctx, out, t, o) {
    const v = clamp(o.power ?? 0.6, 0.1, 1);
    burst(ctx, out, t, { kind: 'pink', type: 'lowpass', f: 650, peak: 0.42 * v, d: 0.045 });
    tone(ctx, out, t, { f: 160, f2: 100, peak: 0.3 * v, d: 0.05, glide: 0.04 });
    // a little second hop
    burst(ctx, out, t + 0.16, { kind: 'pink', type: 'lowpass', f: 650, peak: 0.16 * v, d: 0.035 });
    return 0.25;
  },

  // Sand 'shff'.
  bunker(ctx, out, t, o) {
    const v = clamp(o.power ?? 0.7, 0.1, 1);
    const s = noiseSrc(ctx, 'white');
    const hp = filter(ctx, 'highpass', 1800, 0.5);
    const bp = filter(ctx, 'bandpass', 4200, 0.8);
    bp.frequency.setValueAtTime(5200, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.3);
    const g = ctx.createGain(); perc(g, t, 0.012, 0.6 * v, 0.3);
    // grain: amplitude flutter
    const grain = ctx.createGain(); grain.gain.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 37;
    const lfoG = gainNode(ctx, 0.3); lfo.connect(lfoG); lfoG.connect(grain.gain);
    chain(s, hp, bp, grain, g); g.connect(out);
    s.start(t, Math.random()); s.stop(t + 0.4); lfo.start(t); lfo.stop(t + 0.4);
    burst(ctx, out, t, { kind: 'brown', type: 'lowpass', f: 300, peak: 0.35 * v, d: 0.08 });
    return 0.4;
  },

  splash(ctx, out, t, o) {
    const v = clamp(o.power ?? 0.8, 0.1, 1);
    tone(ctx, out, t, { f: 180, f2: 60, peak: 0.5 * v, d: 0.18, glide: 0.15 });                     // plop
    burst(ctx, out, t, { kind: 'white', type: 'lowpass', f: 6000, f2: 500, Q: 0.8, a: 0.005, peak: 0.5 * v, d: 0.7, glide: 0.6 });
    burst(ctx, out, t + 0.02, { kind: 'pink', type: 'bandpass', f: 1200, Q: 0.6, a: 0.02, peak: 0.25 * v, d: 0.45 });
    for (let i = 0; i < 7; i++) {                                                                    // bubbles
      const tt = t + 0.12 + Math.random() * 0.6, f = rand(500, 1300);
      tone(ctx, out, tt, { f, f2: f * rand(1.4, 1.9), peak: rand(0.03, 0.08) * v, d: 0.04, glide: 0.03 });
    }
    return 0.9;
  },

  // The best sound in golf: clunk, rattle, rattle, settle.
  cup(ctx, out, t, o) {
    const v = clamp(o.volume ?? 1, 0.1, 1);
    // Hollow plastic cup: inharmonic resonances.
    const ping = (tt, amp) => {
      tone(ctx, out, tt, { f: 1960, peak: 0.22 * amp, d: 0.05 });
      tone(ctx, out, tt, { f: 3150, peak: 0.13 * amp, d: 0.04 });
      tone(ctx, out, tt, { f: 4720, peak: 0.06 * amp, d: 0.03 });
      tone(ctx, out, tt, { f: 640, f2: 520, peak: 0.25 * amp, d: 0.06, glide: 0.05 });
      burst(ctx, out, tt, { type: 'bandpass', f: 2500, Q: 3, peak: 0.25 * amp, d: 0.012 });
    };
    // Lip and drop: soft clunk on entry.
    tone(ctx, out, t, { f: 300, f2: 170, peak: 0.45 * v, d: 0.09, glide: 0.07 });
    burst(ctx, out, t, { kind: 'pink', type: 'lowpass', f: 900, peak: 0.3 * v, d: 0.05 });
    // Bounces, each closer and quieter.
    let tt = t + 0.11, gap = 0.1, amp = 1.0 * v;
    for (let i = 0; i < 6; i++) { ping(tt, amp); tt += gap; gap *= 0.68; amp *= 0.62; }
    // Settle roll.
    burst(ctx, out, tt, { kind: 'pink', type: 'bandpass', f: 1300, Q: 2, a: 0.02, peak: 0.07 * v, d: 0.18 });
    return tt - t + 0.25;
  },

  // Ball hits the flagstick: metallic clank.
  flag_hit(ctx, out, t, o) {
    const v = clamp(o.power ?? 0.8, 0.1, 1);
    burst(ctx, out, t, { type: 'highpass', f: 3000, peak: 0.35 * v, d: 0.01 });
    const partials = [[523, 0.22, 0.5], [1312, 0.16, 0.35], [2207, 0.1, 0.25], [3390, 0.07, 0.18], [4810, 0.04, 0.12]];
    for (const [f, a, d] of partials) tone(ctx, out, t, { f, peak: a * v, d });
    // flag fabric flap
    burst(ctx, out, t + 0.03, { kind: 'pink', type: 'bandpass', f: 800, Q: 0.7, a: 0.02, peak: 0.06 * v, d: 0.2 });
    return 0.6;
  },

  // Small gallery, polite golf claps.
  applause_soft(ctx, out, t, o) {
    const v = clamp(o.volume ?? 1, 0.1, 1);
    const dur = o.duration || 2.6;
    const people = 9;
    for (let k = 0; k < people; k++) {
      const pan = rand(-0.8, 0.8);
      const pn = panner(ctx, pan);
      const dest = pn ? (pn.connect(out), pn) : out;
      const start = t + rand(0, 0.35);
      const end = t + dur * rand(0.6, 1);
      const rate = rand(3.2, 4.6);           // claps per second
      const f = rand(1100, 2400);
      const loud = rand(0.06, 0.12);
      for (let tt = start; tt < end; tt += 1 / rate * rand(0.85, 1.15)) {
        const fadeIn = clamp((tt - t) / 0.4, 0.2, 1), fadeOut = clamp((end - tt) / 0.7, 0, 1);
        burst(ctx, dest, tt, { type: 'bandpass', f: f * rand(0.9, 1.1), Q: 1.1, a: 0.0015, peak: loud * fadeIn * fadeOut * v, d: 0.035 });
      }
    }
    return dur + 0.2;
  },

  ui_click(ctx, out, t, o) {
    const v = clamp(o.volume ?? 1, 0.1, 1);
    tone(ctx, out, t, { f: 1500, f2: 1100, peak: 0.18 * v, d: 0.03, glide: 0.02 });
    burst(ctx, out, t, { type: 'highpass', f: 4000, peak: 0.1 * v, d: 0.005 });
    return 0.06;
  },

  ui_tick(ctx, out, t, o) {
    const v = clamp(o.volume ?? 1, 0.1, 1);
    tone(ctx, out, t, { f: 2800, peak: 0.08 * v, d: 0.012 });
    return 0.03;
  },
};

const CLUB_SOUND = (id) => {
  const c = String(id || '').toUpperCase();
  if (c === 'PT') return 'strike_putt';
  if (c === 'DR' || /^\dW$/.test(c) || /^\dH$/.test(c)) return 'strike_driver';
  if (/^(PW|GW|AW|SW|LW)$/.test(c)) return 'strike_wedge';
  return 'strike_iron';
};

/** Map a BAG club (or id) to its strike sound name. */
export function strikeSoundFor(club) { return CLUB_SOUND(club && typeof club === 'object' ? club.id : club); }

// Per-sound level trims, balanced from offline renders (raw peaks around 0.3-0.7, nothing near clipping).
const TRIM = { swing: 2.6, strike_driver: 0.62, strike_wedge: 1.3, applause_soft: 5, ui_tick: 1.4, land_green: 1.2 };

/** Low-level: synthesise a sound into any context/destination at time t. Returns duration (s), or 0 if unknown. */
export function synth(name, ctx, dest, t = ctx.currentTime, opts = {}) {
  if (name === 'strike') name = strikeSoundFor(opts.club);
  const fn = SYNTHS[name];
  if (!fn) return 0;
  const pn = panner(ctx, opts.pan);
  const vol = opts.volume === undefined || name === 'cup' || name === 'applause_soft' || name.startsWith('ui_') ? 1 : clamp(opts.volume, 0, 1);
  const g = gainNode(ctx, vol * (TRIM[name] || 1));
  if (pn) { g.connect(pn); pn.connect(dest); } else g.connect(dest);
  return fn(ctx, g, t, opts);
}

// ---------------------------------------------------------------------------------------------
// Ambience: wind, sea, birds. Built on any context; schedule(untilTime) fills in gusts, swells and
// bird calls up to that time. Realtime calls it on a timer, offline calls it once.

export class Ambience {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.out = gainNode(ctx, 1);
    this.out.connect(dest);
    this.params = { windSpeed: 3, nearSea: 0.3, weather: 'sunny' };
    this.nextGust = 0; this.nextSwell = 0; this.nextGull = 0; this.nextLark = 0;

    // Wind bed: pink noise -> bandpass -> gain (gusts are automation on this gain + filter).
    const n = noise(ctx);
    this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = n.pink; this.windSrc.loop = true;
    this.windBP = filter(ctx, 'bandpass', 500, 0.6);
    this.windLP = filter(ctx, 'lowpass', 1800, 0.5);
    this.windGain = gainNode(ctx, 0.0001);
    chain(this.windSrc, this.windBP, this.windLP, this.windGain); this.windGain.connect(this.out);
    // Whistle: narrow resonance that sings in strong wind (over the marram grass and flagpoles).
    this.whistleBP = filter(ctx, 'bandpass', 900, 18);
    this.whistleGain = gainNode(ctx, 0.0001);
    this.windSrc.connect(this.whistleBP); chain(this.whistleBP, this.whistleGain); this.whistleGain.connect(this.out);

    // Sea: brown noise bed + swells.
    this.seaSrc = ctx.createBufferSource(); this.seaSrc.buffer = n.brown; this.seaSrc.loop = true;
    this.seaLP = filter(ctx, 'lowpass', 500, 0.5);
    this.seaGain = gainNode(ctx, 0.0001);
    chain(this.seaSrc, this.seaLP, this.seaGain); this.seaGain.connect(this.out);
    this.surfSrc = ctx.createBufferSource(); this.surfSrc.buffer = n.white; this.surfSrc.loop = true;
    this.surfBP = filter(ctx, 'bandpass', 900, 0.4);
    this.surfGain = gainNode(ctx, 0.0001);
    chain(this.surfSrc, this.surfBP, this.surfGain); this.surfGain.connect(this.out);

    const t = ctx.currentTime;
    this.windSrc.start(t, Math.random() * 2); this.seaSrc.start(t, Math.random() * 2); this.surfSrc.start(t, Math.random() * 2);
    this.nextGust = this.nextSwell = t;
    this.nextGull = t + rand(1.5, 5); this.nextLark = t + rand(2, 6);
  }

  set(params = {}) {
    Object.assign(this.params, params);
    const { nearSea } = this.params;
    const t = this.ctx.currentTime;
    this.seaGain.gain.setTargetAtTime(0.0001 + 0.2 * clamp(nearSea, 0, 1), t, 1.5);
    // Re-plan gusts soon so a weather change is heard within a second.
    this.nextGust = Math.min(this.nextGust, t + 0.3);
  }

  windLevel() {
    const { windSpeed, weather } = this.params;
    const w = clamp(windSpeed / 13, 0, 1.2);
    return (0.04 + 0.26 * w) * (weather === 'blustery' ? 1.35 : 1);
  }

  schedule(until) {
    const ctx = this.ctx;
    const { windSpeed, nearSea, weather } = this.params;
    const blustery = weather === 'blustery';
    const base = this.windLevel();
    const w = clamp(windSpeed / 13, 0, 1.2);

    // Gusts: random targets for gain and filter, smoother when calm, bigger swings when blustery.
    while (this.nextGust < until) {
      const t = this.nextGust;
      const gustiness = 0.25 + 0.5 * w + (blustery ? 0.35 : 0);
      const lvl = base * clamp(1 + rand(-0.6, 1) * gustiness, 0.25, 2.4);
      const tc = rand(0.4, 1.4) / (blustery ? 1.6 : 1);
      this.windGain.gain.setTargetAtTime(lvl, t, tc);
      this.windBP.frequency.setTargetAtTime(280 + 900 * (lvl / Math.max(base, 0.01)) * (0.35 + 0.5 * w), t, tc);
      this.whistleGain.gain.setTargetAtTime(w > 0.55 ? (lvl - base * 0.8 > 0 ? (lvl - base * 0.8) * 0.5 : 0.0001) : 0.0001, t, tc);
      this.whistleBP.frequency.setTargetAtTime(rand(700, 1300), t, tc * 2);
      this.nextGust = t + rand(0.8, 2.6) / (blustery ? 1.5 : 1);
    }

    // Sea swells: rise, break, recede.
    while (this.nextSwell < until) {
      const t = this.nextSwell;
      const s = clamp(nearSea, 0, 1);
      const amp = s * rand(0.18, 0.36) * (blustery ? 1.3 : 1);
      const rise = rand(1.8, 3.2), fall = rand(2.5, 4.5);
      const g = this.surfGain.gain, f = this.surfBP.frequency;
      g.setTargetAtTime(0.0001 + amp, t, rise / 3);
      g.setTargetAtTime(0.0001 + amp * 0.08, t + rise, fall / 3);
      f.setTargetAtTime(rand(1400, 2400), t, rise / 3);
      f.setTargetAtTime(600, t + rise, fall / 3);
      this.nextSwell = t + rise + fall + rand(0.5, 3);
    }

    // Gulls: more near the sea, fewer in blustery weather.
    while (this.nextGull < until) {
      const t = this.nextGull;
      const density = (0.35 + 0.9 * clamp(nearSea, 0, 1)) * (blustery ? 0.4 : weather === 'overcast' ? 0.8 : 1);
      if (Math.random() < 0.85) gullCall(ctx, this.out, t, { distance: rand(0.3, 1) });
      this.nextGull = t + rand(5, 14) / density;
    }

    // Skylarks: inland warbling, mostly on fine days.
    while (this.nextLark < until) {
      const t = this.nextLark;
      const density = (1.1 - 0.7 * clamp(nearSea, 0, 1)) * (blustery ? 0.15 : weather === 'overcast' ? 0.6 : 1);
      if (density > 0.1) skylark(ctx, this.out, t, { duration: rand(2.2, 4.5), distance: rand(0.5, 1) });
      this.nextLark = t + rand(8, 18) / Math.max(density, 0.1);
    }
  }

  stop() {
    try { this.windSrc.stop(); this.seaSrc.stop(); this.surfSrc.stop(); this.out.disconnect(); } catch (e) { /* ignore */ }
  }
}

/** Herring-gull-ish 'kee-ow' calls: a few glides with a rasp from FM. */
export function gullCall(ctx, dest, t, { distance = 0.6, calls } = {}) {
  const n = calls || 2 + Math.floor(Math.random() * 3);
  const amp = 0.17 * (1.1 - distance * 0.7);
  const pn = panner(ctx, rand(-0.9, 0.9));
  const bp = filter(ctx, 'bandpass', 1800, 0.9);
  const lp = filter(ctx, 'lowpass', 4500 - distance * 2000, 0.5);
  chain(bp, lp); if (pn) { lp.connect(pn); pn.connect(dest); } else lp.connect(dest);
  let tt = t;
  const pitch = rand(0.85, 1.15);
  for (let i = 0; i < n; i++) {
    const d = rand(0.22, 0.4);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 1500 * pitch, f1 = 2100 * pitch, f2 = 950 * pitch;
    o.frequency.setValueAtTime(f0, tt);
    o.frequency.linearRampToValueAtTime(f1, tt + d * 0.25);
    o.frequency.exponentialRampToValueAtTime(f2, tt + d);
    const m = ctx.createOscillator(); m.frequency.value = rand(60, 110);
    const mg = gainNode(ctx, rand(120, 260)); m.connect(mg); mg.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, tt);
    g.gain.linearRampToValueAtTime(amp, tt + 0.03);
    g.gain.setValueAtTime(amp * 0.8, tt + d * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, tt + d);
    chain(o, g, bp);
    o.start(tt); o.stop(tt + d + 0.02); m.start(tt); m.stop(tt + d + 0.02);
    tt += d + rand(0.06, 0.18);
  }
  return tt - t;
}

/** Skylark-like warble: rapid, high, liquid chirps. */
export function skylark(ctx, dest, t, { duration = 3, distance = 0.7 } = {}) {
  const amp = 0.065 * (1.1 - distance * 0.6);
  const pn = panner(ctx, rand(-0.7, 0.7));
  const out = gainNode(ctx, 1);
  const lp = filter(ctx, 'lowpass', 7500, 0.5);
  chain(out, lp); if (pn) { lp.connect(pn); pn.connect(dest); } else lp.connect(dest);
  // One oscillator, with frequency and gain automated for the whole phrase (cheap).
  const o = ctx.createOscillator(); o.type = 'sine';
  const vib = ctx.createOscillator(); vib.frequency.value = rand(22, 34);
  const vg = gainNode(ctx, rand(120, 260)); vib.connect(vg); vg.connect(o.frequency);
  const g = ctx.createGain(); g.gain.value = 0.0001;
  chain(o, g, out);
  let tt = t;
  o.frequency.setValueAtTime(3500, t);
  while (tt < t + duration) {
    const d = rand(0.03, 0.1);
    const f = rand(2800, 5200);
    o.frequency.setValueAtTime(f, tt);
    o.frequency.linearRampToValueAtTime(f * rand(0.8, 1.3), tt + d);
    g.gain.setValueAtTime(0.0001, tt);
    g.gain.linearRampToValueAtTime(amp * rand(0.5, 1), tt + d * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, tt + d);
    tt += d + (Math.random() < 0.12 ? rand(0.12, 0.3) : rand(0.005, 0.03));
  }
  o.start(t); o.stop(tt + 0.05); vib.start(t); vib.stop(tt + 0.05);
  return tt - t;
}

// ---------------------------------------------------------------------------------------------
// Output chain: sfx + ambience -> master gain -> gentle limiter -> destination.

const AMB_LEVEL = 0.6;

function buildChain(ctx) {
  const master = gainNode(ctx, 1);
  const sfx = gainNode(ctx, 0.9);
  const amb = gainNode(ctx, AMB_LEVEL);
  const voice = gainNode(ctx, 1.15); // Hamish (src/caddie/voice.js)
  let last = master;
  if (ctx.createDynamicsCompressor) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.15;
    master.connect(comp); last = comp;
  }
  last.connect(ctx.destination);
  sfx.connect(master); amb.connect(master); voice.connect(master);
  return { master, sfx, amb, voice };
}

function getAudioContextClass() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

// ---------------------------------------------------------------------------------------------
// The public singleton.

let ctx = null, bus = null, ambience = null, timer = 0;
let muted = false, volume = 0.8;
let ambParams = { windSpeed: 3, nearSea: 0.3, weather: 'sunny' };
let unlockBound = false;

function applyVolume() {
  if (!ctx || !bus) return;
  const v = muted ? 0 : volume;
  try { bus.master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
}

function tick() {
  if (!ctx || !ambience || ctx.state !== 'running') return;
  try { ambience.schedule(ctx.currentTime + 3); } catch (e) { /* ignore */ }
}

function resume() {
  if (!ctx || muted) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (ctx.state !== 'running') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
}

function bindUnlock() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    resume();
    // iOS: playing a silent buffer inside the gesture fully unlocks output.
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate); const s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) { /* ignore */ }
  };
  for (const ev of ['touchend', 'pointerdown', 'mousedown', 'keydown', 'click']) window.addEventListener(ev, unlock, { capture: true, passive: true });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      try { if (document.hidden) ctx.suspend(); else resume(); } catch (e) { /* ignore */ }
    });
  }
}

export const audio = {
  init() {
    try {
      if (!ctx) {
        const AC = getAudioContextClass();
        if (!AC) return false;
        ctx = new AC({ latencyHint: 'interactive' });
        bus = buildChain(ctx);
        ambience = new Ambience(ctx, bus.amb);
        ambience.set(ambParams);
        applyVolume();
        bindUnlock();
        timer = setInterval(tick, 1000);
      }
      resume();
      // Silent buffer inside this gesture (iOS unlock).
      const b = ctx.createBuffer(1, 1, ctx.sampleRate); const s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
      tick();
      return true;
    } catch (e) {
      return false;
    }
  },

  setMuted(m) {
    muted = !!m;
    applyVolume();
    if (!ctx) return;
    try {
      if (muted) setTimeout(() => { if (muted && ctx) ctx.suspend(); }, 80); // let the fade finish, then save CPU
      else resume();
    } catch (e) { /* ignore */ }
  },
  isMuted() { return muted; },
  setVolume(v) { volume = clamp(Number(v) || 0, 0, 1); applyVolume(); },
  getVolume() { return volume; },

  setAmbience(params = {}) {
    ambParams = { ...ambParams, ...params };
    if (ambience) { try { ambience.set(ambParams); tick(); } catch (e) { /* ignore */ } }
  },

  play(name, opts = {}) {
    if (!ctx || muted || ctx.state === 'closed') return;
    if (ctx.state !== 'running' && typeof document !== 'undefined' && document.hidden) return;
    try { synth(name, ctx, bus.sfx, ctx.currentTime + 0.005, opts || {}); } catch (e) { /* ignore */ }
  },

  /** Where Hamish's voice plays, or null before init(). */
  voiceOut() { return bus ? bus.voice : null; },
  /** Bring the wind and sea down for `seconds` while he talks. */
  duck(seconds) {
    if (!ctx || !bus) return;
    try {
      const g = bus.amb.gain, t = ctx.currentTime;
      g.cancelScheduledValues(t); g.setTargetAtTime(AMB_LEVEL * 0.45, t, 0.12); g.setTargetAtTime(AMB_LEVEL, t + seconds, 0.5);
    } catch (e) { /* ignore */ }
  },

  /** For debugging / the dev page. */
  get context() { return ctx; },
};

// ---------------------------------------------------------------------------------------------
// Offline rendering (tests, dev page analysis).

function offlineCtx(seconds, sampleRate = 44100) {
  const OAC = typeof window !== 'undefined' ? (window.OfflineAudioContext || window.webkitOfflineAudioContext) : (typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null);
  if (!OAC) return null;
  return new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
}

/** Render one effect offline (raw synth output, before the master limiter). Resolves to an AudioBuffer, or null. */
export async function renderSound(name, opts = {}, { sampleRate = 44100, seconds } = {}) {
  const probe = offlineCtx(0.1, sampleRate);
  if (!probe) return null;
  const len = seconds || (name === 'applause_soft' ? 3.2 : name === 'splash' || name === 'cup' ? 1.4 : 1);
  const oc = offlineCtx(len, sampleRate);
  synth(name, oc, oc.destination, 0.01, opts);
  return oc.startRendering();
}

/** Render ambience offline for `seconds`. Resolves to an AudioBuffer, or null. */
export async function renderAmbience(params = {}, seconds = 8, { sampleRate = 44100 } = {}) {
  const oc = offlineCtx(seconds, sampleRate);
  if (!oc) return null;
  const a = new Ambience(oc, oc.destination);
  a.set({ ...params });
  // set() uses setTargetAtTime from t=0; pull the first events in quickly for a short render.
  a.nextGull = Math.min(a.nextGull, 0.5);
  a.nextLark = Math.min(a.nextLark, 1);
  a.schedule(seconds);
  return oc.startRendering();
}

/** Peak and RMS of an AudioBuffer (all channels). */
export function bufferStats(buf) {
  let peak = 0, sum = 0, n = 0, clipped = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > peak) peak = x; if (x >= 0.999) clipped++; sum += d[i] * d[i]; n++; }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, n)), clipped, duration: buf.duration };
}

export default audio;
