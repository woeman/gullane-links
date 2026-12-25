// Hamish's spoken voice.
//
//   voice.init(audio)            after audio.init(), on the first tap
//   voice.setNames([...])        this round's player names (only "Colin" is recorded, other names are left out)
//   voice.say(text) -> ms        speak a line; returns how long until he has finished (0 = nothing will be heard)
//   voice.length(text) -> ms     how long say(text) would take, without saying it
//   voice.hush()                 let him finish the phrase he is on, then be quiet
//   voice.stop()                 quiet now
//   voice.setEnabled(bool)
//
// The recordings sit at the end of index.html as base64 (<script id="hamish-voice">, added by vite.config.js from
// voice/hamish.voice), so the game still works offline as one file, and it starts before they have finished downloading.
// Until they are there, or if anything at all goes wrong, he is silent and the speech bubbles carry on as normal.
//
// Pack: 'HMV1', u32 clip count, then per clip u32 id, u32 byte length, u32 samples at 24 kHz; then the clips back to back,
// each a run of Opus packets with a u16 length before every packet (all little-endian). Built by tools/voice/build-pack.py.
import { toClips, clipId } from './voice-script.js';

const RATE = 24000;
const PRE_SKIP = 156;       // Opus encoder delay, 312 samples at 48 kHz
const GAP = 0.16;           // breath between phrases, seconds
const HANDOVER = 0.28;      // pause before a new line when he was mid-phrase
const CACHE = 24;           // decoded clips kept

let audio = null, pack = null, decoder = null, decoderReady = null, enabled = true, names = [], turn = 0;
let playing = [];           // [{ start, end, src, timer }] in context time
const cache = new Map();

function bytesAt(b64, from, len) {
  const a = Math.floor(from / 3), bin = atob(b64.slice(a * 4, Math.ceil((from + len) / 3) * 4)), skip = from - a * 3;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i + skip);
  return out;
}

export function openPack(b64) {
  const head = bytesAt(b64, 0, 8);
  if (String.fromCharCode(...head.slice(0, 4)) !== 'HMV1') return null;
  const count = new DataView(head.buffer).getUint32(4, true);
  const table = new DataView(bytesAt(b64, 8, count * 12).buffer);
  const index = new Map(); let at = 8 + count * 12;
  for (let i = 0; i < count; i++) {
    const len = table.getUint32(i * 12 + 4, true);
    index.set(table.getUint32(i * 12, true).toString(36), { at, len, samples: table.getUint32(i * 12 + 8, true) });
    at += len;
  }
  return { b64, index };
}

function loadPack() {
  if (pack || typeof document === 'undefined') return pack;
  const el = document.getElementById('hamish-voice');
  if (!el || document.readyState === 'loading') return null; // still downloading
  try { pack = openPack(el.textContent.trim()); el.remove(); } catch (e) { console.warn('[voice] no recordings', e); }
  return pack;
}

function loadDecoder() {
  if (!decoderReady) {
    decoderReady = import('opus-decoder').then(async ({ OpusDecoder }) => {
      const d = new OpusDecoder({ sampleRate: RATE, channels: 1, streamCount: 1, coupledStreamCount: 0, channelMappingTable: [0], preSkip: 0 });
      await d.ready; decoder = d;
    }).catch((e) => { console.warn('[voice] cannot decode here', e); enabled = false; });
  }
  return decoderReady;
}

/** The Opus packets of one clip. */
export function packetsOf(p, clip) {
  const raw = bytesAt(p.b64, clip.at, clip.len), out = [];
  for (let i = 0; i < raw.length;) { const n = raw[i] | (raw[i + 1] << 8); out.push(raw.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return out;
}

function decode(ctx, id) {
  let buf = cache.get(id);
  if (buf) return buf;
  const clip = pack.index.get(id);
  const { channelData } = decoder.decodeFrames(packetsOf(pack, clip));
  const pcm = channelData[0].subarray(PRE_SKIP, PRE_SKIP + clip.samples);
  buf = ctx.createBuffer(1, Math.max(1, pcm.length), RATE);
  buf.getChannelData(0).set(pcm);
  cache.set(id, buf);
  if (cache.size > CACHE) cache.delete(cache.keys().next().value);
  return buf;
}

// Drop everything he has not started saying. Returns the context time at which he falls quiet.
function dropPending(now) {
  turn++;
  let quiet = 0;
  playing = playing.filter((c) => {
    if (c.src && c.start <= now + 0.02 && c.end > now) { quiet = Math.max(quiet, c.end); return true; }
    clearTimeout(c.timer); try { c.src?.stop(); } catch { /* not started */ }
    return false;
  });
  return quiet;
}

// Where he can be heard right now (null = muted, switched off or not loaded), and the recorded phrases for a line.
const output = () => { const out = enabled && audio && !audio.isMuted() ? audio.voiceOut?.() : null; return out && loadPack() ? out : null; };
const clipsFor = (text) => toClips(text, { names }).map(clipId).filter((id) => pack.index.has(id));

export const voice = {
  init(a) {
    audio = a;
    const go = () => { if (loadPack()) loadDecoder(); };
    if (typeof document !== 'undefined' && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  },
  setEnabled(on) { enabled = !!on; if (!enabled) this.stop(); },
  setNames(list) { names = (list || []).filter(Boolean); },

  say(text) {
    try {
      const out = output();
      if (!out) return 0;
      loadDecoder();
      const ctx = out.context, now = ctx.currentTime;
      const quiet = dropPending(now), mine = turn;
      const ids = clipsFor(text);
      if (!ids.length) return Math.max(0, quiet - now) * 1000;
      let t = quiet ? quiet + HANDOVER : now + 0.06;
      for (const id of ids) {
        const c = { start: t, end: t + pack.index.get(id).samples / RATE, src: null, timer: 0 };
        // Decode shortly before it is needed, so a long line never holds up a frame.
        const begin = async () => {
          await decoderReady;
          if (mine !== turn || !decoder) return;
          const src = ctx.createBufferSource(); src.buffer = decode(ctx, id); src.connect(out);
          const late = ctx.currentTime - c.start;
          if (late > c.end - c.start) return;
          src.start(Math.max(ctx.currentTime, c.start), 0); c.src = src;
        };
        c.timer = setTimeout(() => begin().catch((e) => console.warn('[voice]', e)), Math.max(0, (t - now - 0.35) * 1000));
        playing.push(c); t = c.end + GAP;
      }
      const end = playing[playing.length - 1].end;
      audio.duck?.(end - now);
      return (end - now) * 1000;
    } catch (e) { console.warn('[voice]', e); return 0; }
  },
  length(text) {
    try { return output() ? clipsFor(text).reduce((s, id) => s + pack.index.get(id).samples / RATE + GAP, 0) * 1000 : 0; } catch { return 0; }
  },
  hush() { const out = audio?.voiceOut?.(); if (out) dropPending(out.context.currentTime); },
  stop() {
    turn++;
    for (const c of playing) { clearTimeout(c.timer); try { c.src?.stop(); } catch { /* not started */ } }
    playing = [];
  },
  /** For tests. */
  get ready() { return !!(pack && decoder); },
  get speaking() { const o = audio?.voiceOut?.(); return !!o && playing.some((c) => c.src && c.end > o.context.currentTime); },
};
