// Signed distance to mapped outlines (greens, fairways, bunkers), sampled from a small grid so lookups are cheap.
// Outlines are flat arrays [x0, z0, x1, z1, ...] in world metres.

// exact signed distance to one outline (negative inside)
export function outlineDistance(p, x, z) {
  let best = 1e18, inside = false;
  const n = p.length;
  let ax = p[n - 2], az = p[n - 1];
  for (let i = 0; i < n; i += 2) {
    const bx = p[i], bz = p[i + 1];
    const ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
    let t = (px * ex + pz * ez) / (ex * ex + ez * ez || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - ex * t, qz = pz - ez * t, d2 = qx * qx + qz * qz;
    if (d2 < best) best = d2;
    if ((az > z) !== (bz > z) && x < ax + ex * (z - az) / ez) inside = !inside;
    ax = bx; az = bz;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

export function insideOutline(p, x, z) {
  let inside = false;
  const n = p.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const az = p[j + 1], bz = p[i + 1];
    if ((az > z) !== (bz > z) && x < p[j] + (p[i] - p[j]) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}

export function outlineBounds(polys) {
  const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  for (const p of polys) for (let i = 0; i < p.length; i += 2) {
    if (p[i] < b.x0) b.x0 = p[i]; if (p[i] > b.x1) b.x1 = p[i];
    if (p[i + 1] < b.z0) b.z0 = p[i + 1]; if (p[i + 1] > b.z1) b.z1 = p[i + 1];
  }
  return b;
}

// Distance to the union of outlines. Exact on a grid that reaches `margin` past them, bilinear in between; further out
// it returns margin + the distance to that box, which never overstates how close the shape is by more than the margin.
export function makeOutlineField(polys, cell = 1, margin = 20) {
  const b = outlineBounds(polys);
  const x0 = b.x0 - margin, z0 = b.z0 - margin;
  const nx = Math.ceil((b.x1 - b.x0 + 2 * margin) / cell) + 1, nz = Math.ceil((b.z1 - b.z0 + 2 * margin) / cell) + 1;
  const x1 = x0 + (nx - 1) * cell, z1 = z0 + (nz - 1) * cell;
  const d = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let v = 1e9;
    for (const p of polys) v = Math.min(v, outlineDistance(p, x0 + i * cell, z0 + j * cell));
    d[j * nx + i] = v;
  }
  const field = (x, z) => {
    const cx = x < x0 ? x0 : x > x1 ? x1 : x, cz = z < z0 ? z0 : z > z1 ? z1 : z;
    if (cx !== x || cz !== z) return margin + Math.hypot(x - cx, z - cz);
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    let i = fx | 0, j = fz | 0;
    if (i > nx - 2) i = nx - 2; if (j > nz - 2) j = nz - 2;
    const tx = fx - i, tz = fz - j, k = j * nx + i;
    const a = d[k] + (d[k + 1] - d[k]) * tx, c = d[k + nx] + (d[k + nx + 1] - d[k + nx]) * tx;
    return a + (c - a) * tz;
  };
  field.bounds = b;
  return field;
}
