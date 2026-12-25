(() => {
  const w = window.__world, d = w._data, out = []; let fails = 0;
  w.holes.forEach((h, i) => {
    const L = h._layout, g = L.green;
    const issues = [];
    for (const s of Object.keys(h.tees)) {
      const t = h.tees[s];
      const sf = w.surfaceAt(t.x, t.z);
      if (sf !== 'tee') issues.push(`${s} tee on ${sf}`);
      const dy = Math.abs(h.lengthYds[s] - h.yards[s]);
      // Tees sit where they really are on the ground, so a set can be up to about 12 yds off the printed card.
      if (dy > 12) issues.push(`${s} length ${h.lengthYds[s].toFixed(1)} vs ${h.yards[s]}`);
    }
    const ps = w.surfaceAt(h.pin.x, h.pin.z);
    if (ps !== 'green') issues.push('pin on ' + ps);
    // green slope stats
    let n = 0, sum = 0, mx = 0, jump = 0, mism = 0;
    const R = g.R * g.elong + 3;
    for (let z = g.z - R; z <= g.z + R; z += 1) for (let x = g.x - R; x <= g.x + R; x += 1) {
      if (w.surfaceAt(x, z) !== 'green') continue;
      const nn = w.normalAt(x, z);
      const sl = Math.hypot(nn.x, nn.z) / nn.y;
      sum += sl; n++; mx = Math.max(mx, sl);
      const a = w.heightAt(x, z), b = w.heightAt(x + 0.25, z), c = w.heightAt(x, z + 0.25);
      jump = Math.max(jump, Math.abs(a - b), Math.abs(a - c));
      mism = Math.max(mism, Math.abs(w.heightAt(x + 0.37, z + 0.21) - d.heightF(x + 0.37, z + 0.21)));
    }
    const avg = sum / Math.max(1, n);
    if (avg > 0.04) issues.push(`green avg slope ${(avg * 100).toFixed(1)}%`);
    if (jump > 0.05) issues.push(`green height jump ${jump.toFixed(3)} m per 25 cm`);
    if (mism > 0.05) issues.push(`mesh/analytic mismatch ${mism.toFixed(3)} m`);
    // launch corridor: ground straight down the tee line rises less than 12% of distance over the first 40 m
    let worstRise = 0;
    for (const s of Object.keys(h.tees)) {
      const t = h.tees[s];
      const aim = h.par === 3 ? Math.atan2(h.pin.x - t.x, -(h.pin.z - t.z)) : (h.teeYaws?.[s] ?? h.teeYaw);
      let mr = 0;
      for (let dd = 3; dd <= 40; dd += 1) { const x = t.x + Math.sin(aim) * dd, z = t.z - Math.cos(aim) * dd; mr = Math.max(mr, (w.heightAt(x, z) - t.y) / dd); }
      worstRise = Math.max(worstRise, mr);
      if (mr > 0.12) issues.push(`${s} tee bank ahead ${(mr * 100).toFixed(0)}%`);
    }
    issues.rise = worstRise;
    if (issues.length) fails++;
    out.push(`H${h.number} par${h.par} green ${n} m2 avg ${(avg * 100).toFixed(1)}% max ${(mx * 100).toFixed(1)}% jump ${(jump * 100).toFixed(1)}cm mismatch ${(mism * 100).toFixed(1)}cm bunkers ${h.bunkers.length} ` +
      Object.keys(h.tees).map((s) => `${s[0]}:${h.lengthYds[s].toFixed(0)}/${h.yards[s]}`).join(' ') + ` rise40 ${(worstRise * 100).toFixed(0)}%` + (issues.length ? '  FAIL: ' + issues.join('; ') : '  ok'));
  });
  // timing of queries
  let t0 = performance.now(), acc = 0;
  for (let k = 0; k < 200000; k++) { const x = -1800 + (k % 1000) * 1.4, z = -300 + Math.floor(k / 1000) * 3; acc += w.heightAt(x, z); }
  const th = (performance.now() - t0) / 200;
  t0 = performance.now(); let c = 0;
  for (let k = 0; k < 200000; k++) { const x = -1800 + (k % 1000) * 1.4, z = -300 + Math.floor(k / 1000) * 3; if (w.surfaceAt(x, z) === 'fairway') c++; }
  const ts = (performance.now() - t0) / 200;
  out.push(`fails: ${fails}/18   heightAt ${(th * 1000).toFixed(0)} ns/call, surfaceAt ${(ts * 1000).toFixed(0)} ns/call`);
  // dropPoint sanity
  const sea = { x: -1500, z: -300 }; // north, in the sea
  const dp = w.dropPointFor(sea, { x: -1500, z: 0 }, 10);
  out.push(`drop from sea ${w.surfaceAt(sea.x, sea.z)} -> ${dp.x.toFixed(0)},${dp.z.toFixed(0)} ${w.surfaceAt(dp.x, dp.z)}`);
  return out.join('\n');
})()
