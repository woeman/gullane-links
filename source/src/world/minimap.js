// Overhead 2D map of a hole for the HUD. Tee at the bottom, green at the top.
import { SID } from './terrain-core.js';

const COL = [];
COL[SID.OOB] = [150, 160, 120]; COL[SID.WATER] = [70, 140, 170]; COL[SID.BEACH] = [233, 220, 180]; COL[SID.DUNE] = [176, 166, 110];
COL[SID.DEEP] = [128, 135, 74]; COL[SID.GORSE] = [58, 84, 40]; COL[SID.ROUGH] = [86, 128, 56]; COL[SID.SEMI] = [98, 150, 62];
COL[SID.FAIRWAY] = [120, 184, 74]; COL[SID.TEE] = [128, 194, 82]; COL[SID.FRINGE] = [132, 196, 88]; COL[SID.GREEN] = [158, 216, 108];
COL[SID.BUNKER] = [240, 226, 178]; COL[SID.PATH] = [196, 180, 140]; COL[SID.VILLAGE] = [170, 170, 150];

function makeCanvas(w, h) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}

export function createMiniMap(data, getHoles) {
  const cache = new Map();
  function frameFor(hi, w, h) {
    const hole = getHoles()[hi];
    const t = hole._layout.path[0], g = hole._layout.green;
    let ax = g.x - t.x, az = g.z - t.z;
    const len = Math.hypot(ax, az); ax /= len; az /= len;
    const rx = -az, rz = ax; // right-hand vector on the map
    const a0 = -28, a1 = len + 38;
    // include bends / wide fairways: lateral extent of the path
    let latMax = 55;
    for (const p of hole._layout.path) latMax = Math.max(latMax, Math.abs((p.x - t.x) * rx + (p.z - t.z) * rz) + 45);
    const scale = Math.min(h / (a1 - a0), w / (2 * latMax));
    const aMid = (a0 + a1) / 2;
    return { t, ax, az, rx, rz, scale, aMid, w, h };
  }
  function toMap(f, x, z) {
    const dx = x - f.t.x, dz = z - f.t.z;
    const along = dx * f.ax + dz * f.az, lat = dx * f.rx + dz * f.rz;
    return { x: f.w / 2 + lat * f.scale, y: f.h / 2 - (along - f.aMid) * f.scale };
  }
  function toWorld(f, px, py) {
    const lat = (px - f.w / 2) / f.scale, along = (f.h / 2 - py) / f.scale + f.aMid;
    return { x: f.t.x + f.ax * along + f.rx * lat, z: f.t.z + f.az * along + f.rz * lat };
  }
  function render(hi, w, h) {
    const key = hi + ':' + w + 'x' + h;
    if (cache.has(key)) return cache.get(key);
    const f = frameFor(hi, w, h);
    const cv = makeCanvas(w, h);
    const c = cv.getContext('2d');
    const img = c.createImageData(w, h);
    const px = img.data;
    const e = 1.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = toWorld(f, x + 0.5, y + 0.5);
      const sid = data.sidAt(p.x, p.z);
      const col = COL[sid] || COL[SID.ROUGH];
      // hillshade (light from the upper left of the map)
      const hx = data.heightAt(p.x + e, p.z) - data.heightAt(p.x - e, p.z);
      const hz = data.heightAt(p.x, p.z + e) - data.heightAt(p.x, p.z - e);
      // gradient in map axes
      const gl = (hx * f.rx + hz * f.rz) / (2 * e), ga = (hx * f.ax + hz * f.az) / (2 * e);
      let sh = 1 - (gl * 0.9 - ga * 0.9) * 1.6;
      sh = sh < 0.6 ? 0.6 : sh > 1.3 ? 1.3 : sh;
      const k = (y * w + x) * 4;
      px[k] = Math.min(255, col[0] * sh); px[k + 1] = Math.min(255, col[1] * sh); px[k + 2] = Math.min(255, col[2] * sh); px[k + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const out = { cv, f };
    cache.set(key, out);
    return out;
  }
  const P = (v) => (v ? (v.pos ? v.pos : v) : null);
  return {
    drawHole(ctx, holeIndex, w, h, opts = {}) {
      w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
      const { cv, f } = render(holeIndex, w, h);
      ctx.drawImage(cv, 0, 0, w, h);
      const hole = getHoles()[holeIndex];
      const ball = P(opts.ball);
      const pin = P(opts.pin) || hole.pin;
      // aim line
      if (opts.aim != null && ball) {
        let ap = null;
        if (typeof opts.aim === 'number') ap = { x: ball.x + Math.sin(opts.aim) * 250, z: ball.z - Math.cos(opts.aim) * 250 };
        else if (opts.aim.yaw != null) { const d = opts.aim.distance ?? 250; ap = { x: ball.x + Math.sin(opts.aim.yaw) * d, z: ball.z - Math.cos(opts.aim.yaw) * d }; }
        else ap = P(opts.aim);
        if (ap) {
          const a = toMap(f, ball.x, ball.z), b = toMap(f, ap.x, ap.z);
          ctx.save();
          ctx.strokeStyle = 'rgba(255,240,120,0.95)'; ctx.lineWidth = Math.max(1.5, w / 160); ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(3, w / 60), 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }
      if (pin) {
        const p = toMap(f, pin.x, pin.z);
        const s = Math.max(6, w / 22);
        ctx.save();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.2, s / 6);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - s * 1.6); ctx.stroke();
        ctx.fillStyle = '#e8262c';
        ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 1.6); ctx.lineTo(p.x + s, p.y - s * 1.3); ctx.lineTo(p.x, p.y - s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.5, s / 5), 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (opts.players) {
        for (const pl of opts.players) {
          const pp = P(pl); if (!pp) continue;
          const q = toMap(f, pp.x, pp.z);
          ctx.fillStyle = pl.color || '#4aa3ff'; ctx.strokeStyle = '#102030'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(3, w / 50), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
      if (ball) {
        const q = toMap(f, ball.x, ball.z);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(3, w / 45), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    },
    // map pixel <-> world helpers (e.g. tap-to-aim on the map)
    project(holeIndex, w, h, pos) { return toMap(frameFor(holeIndex, w, h), pos.x, pos.z); },
    unproject(holeIndex, w, h, px, py) { return toWorld(frameFor(holeIndex, w, h), px, py); },
    clearCache() { cache.clear(); },
  };
}
