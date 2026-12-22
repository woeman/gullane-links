// Procedural menu artwork: inline SVG strings (no files, no network). Kept deliberately simple so phones stay smooth:
// big static layers + a few small animated bits; large moving layers are whole <svg> elements moved with CSS
// transforms (composited, no repaint). Every scene can be replaced by a PNG (see art-slots.js).
import { artUrl } from './art-slots.js';
import { activeTheme, titleArtUrl } from './themes.js';

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const svg = (vb, body, cls = '', par = 'xMidYMid slice') => `<svg class="${cls}" viewBox="${vb}" preserveAspectRatio="${par}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;
const lg = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, op = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`).join('')}</linearGradient>`;
let uid = 0; const U = (p) => `${p}${++uid}`;

// ---------- reusable bits ----------
function gorse(r, cx, cy, s = 1, n = 6) {
  let o = '';
  for (let i = 0; i < n; i++) { const x = cx + (r() - 0.5) * 60 * s, y = cy + (r() - 0.5) * 14 * s; o += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(9 + r() * 9) * s}" fill="${r() > 0.5 ? '#3d5222' : '#4a6128'}"/>`; }
  for (let i = 0; i < n * 2; i++) { const x = cx + (r() - 0.5) * 66 * s, y = cy - 4 * s + (r() - 0.5) * 18 * s; o += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.6 + r() * 1.8) * s}" fill="#f2c230"/>`; }
  return o;
}
function marram(r, x0, x1, yAt, n, col = ['#c9bb78', '#a8a35c', '#8f9a4c'], len = 40, w = 3) {
  let o = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i + r() * 0.8) / n; const y = yAt(x); const l = len * (0.6 + r() * 0.7); const lean = (r() - 0.35) * l * 0.6;
    o += `<path d="M${x.toFixed(1)} ${y.toFixed(1)} q${(lean * 0.3).toFixed(1)} ${(-l * 0.6).toFixed(1)} ${lean.toFixed(1)} ${(-l).toFixed(1)}" stroke="${col[i % col.length]}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  }
  return o;
}
function flag(x, y, h, w, color = '#d6262f', cls = 'flutter') {
  return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}" stroke="#f4f0e0" stroke-width="${Math.max(1.5, h / 40)}" stroke-linecap="round"/>
<path class="${cls}" d="M${x} ${y - h} L${x + w} ${y - h + w * 0.2} L${x} ${y - h + w * 0.45}Z" fill="${color}"/>
<ellipse cx="${x}" cy="${y}" rx="${w * 0.12}" ry="${w * 0.04}" fill="#1b2a14"/>`;
}
function potBunker(cx, cy, rx) {
  const ry = rx * 0.26;
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#edd6a0"/>
<path d="M${cx - rx} ${cy - 1} Q${cx} ${cy - ry * 2.6} ${cx + rx} ${cy - 1} L${cx + rx * 0.92} ${cy - ry * 0.4} Q${cx} ${cy - ry * 1.9} ${cx - rx * 0.92} ${cy - ry * 0.4}Z" fill="#5b5230"/>
${[0.3, 0.6, 0.9].map((k) => `<path d="M${cx - rx * 0.9} ${cy - ry * (0.4 + k * 0.9)} Q${cx} ${cy - ry * (1.6 + k * 0.8)} ${cx + rx * 0.9} ${cy - ry * (0.4 + k * 0.9)}" stroke="#7d7040" stroke-width="${Math.max(1, rx / 30)}" fill="none"/>`).join('')}`;
}
function cloud(cx, cy, s, fill, op) {
  return `<g opacity="${op}" fill="${fill}"><ellipse cx="${cx}" cy="${cy}" rx="${90 * s}" ry="${22 * s}"/><ellipse cx="${cx - 40 * s}" cy="${cy - 12 * s}" rx="${42 * s}" ry="${22 * s}"/><ellipse cx="${cx + 25 * s}" cy="${cy - 18 * s}" rx="${50 * s}" ry="${28 * s}"/></g>`;
}
function gull(x, y, s, cls) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><g class="gull ${cls}"><path class="wing" d="M-16 0 Q-8 -8 0 0 Q8 -8 16 0" stroke="#2b2433" stroke-width="3" fill="none" stroke-linecap="round"/></g></g>`;
}
function clubhouse(x, y, s, { lit = true, smoke = true, palette = 'day' } = {}) {
  const wall = palette === 'sunset' ? '#b08a78' : '#cbb79a', roof = palette === 'sunset' ? '#3a3a52' : '#4a5568', win = lit ? '#ffd27a' : '#6c7a8c';
  const S = (v) => (v * s).toFixed(1);
  let o = `<g transform="translate(${x} ${y})">`;
  o += `<rect x="${S(-110)}" y="${S(-60)}" width="${S(220)}" height="${S(60)}" fill="${wall}"/>`;
  o += `<path d="M${S(-120)} ${S(-60)} L${S(-80)} ${S(-100)} L${S(80)} ${S(-100)} L${S(120)} ${S(-60)}Z" fill="${roof}"/>`;
  o += `<rect x="${S(-40)}" y="${S(-92)}" width="${S(80)}" height="${S(32)}" fill="${wall}"/><path d="M${S(-48)} ${S(-90)} L${S(0)} ${S(-122)} L${S(48)} ${S(-90)}Z" fill="${roof}"/>`;
  o += `<rect x="${S(60)}" y="${S(-122)}" width="${S(14)}" height="${S(30)}" fill="#8f7a64"/><rect x="${S(-78)}" y="${S(-116)}" width="${S(12)}" height="${S(24)}" fill="#8f7a64"/>`;
  for (let i = 0; i < 6; i++) o += `<rect x="${S(-96 + i * 34)}" y="${S(-44)}" width="${S(16)}" height="${S(20)}" rx="${S(2)}" fill="${win}"/>`;
  o += `<rect x="${S(-12)}" y="${S(-84)}" width="${S(24)}" height="${S(16)}" rx="${S(8)}" fill="${win}"/>`;
  o += `<rect x="${S(-10)}" y="${S(-26)}" width="${S(20)}" height="${S(26)}" fill="#5a3e2b"/>`;
  // flagpole with a saltire
  o += `<line x1="${S(140)}" y1="0" x2="${S(140)}" y2="${S(-130)}" stroke="#e8e4da" stroke-width="${S(2.5)}"/><g class="flutter-slow"><rect x="${S(140)}" y="${S(-130)}" width="${S(30)}" height="${S(20)}" fill="#1f5aa6"/><path d="M${S(140)} ${S(-130)} L${S(170)} ${S(-110)} M${S(170)} ${S(-130)} L${S(140)} ${S(-110)}" stroke="#fff" stroke-width="${S(3)}"/></g>`;
  if (smoke) o += `<g class="smoke" fill="#e6e2dc">${[0, 1, 2].map((i) => `<circle class="puff p${i}" cx="${S(67)}" cy="${S(-128)}" r="${S(6 + i * 2)}"/>`).join('')}</g>`;
  return o + '</g>';
}

// ---------- emblem: crossed clubs and a thistle (generic, not any club's crest) ----------
export function emblem(cls = 'emblem') {
  return svg('0 0 100 100', `<circle cx="50" cy="50" r="46" fill="#123d2e" stroke="#d9b56a" stroke-width="4"/><circle cx="50" cy="50" r="38" fill="none" stroke="#d9b56a" stroke-width="1.2" opacity=".7"/>
<g stroke="#f3e6c4" stroke-width="4" stroke-linecap="round"><line x1="30" y1="24" x2="68" y2="76"/><line x1="70" y1="24" x2="32" y2="76"/></g>
<path d="M62 74 q8 2 10 -4 l-3 -2 q-3 4 -9 3z M38 74 q-8 2 -10 -4 l3 -2 q3 4 9 3z" fill="#f3e6c4"/>
<path d="M50 72 V50" stroke="#5f9a4a" stroke-width="3"/><path d="M50 64 q-12 -2 -15 -10 q8 0 15 6z M50 60 q12 -2 15 -10 q-8 0 -15 6z" fill="#5f9a4a"/>
<ellipse cx="50" cy="46" rx="8" ry="7" fill="#6e8f3a"/><path d="M42 43 l2 -3 l2 3 l2 -3 l2 3 l2 -3 l2 3 l2 -3 l2 3" stroke="#6e8f3a" stroke-width="1.5" fill="none"/>
<path d="M43 40 Q50 22 57 40Z" fill="#8e6c9b"/><path d="M45 34 l-3 -6 M50 32 v-8 M55 34 l3 -6 M47 30 l-2 -5 M53 30 l2 -5" stroke="#b28fc0" stroke-width="1.6" stroke-linecap="round"/>`, cls, 'xMidYMid meet');
}

// ---------- title: links at golden hour (layers) ----------
export function titleScene(themeId) {
  const r = rng(7); const g = U('t');
  const back = svg('0 0 1600 1000', `<defs>${lg(`${g}s`, [[0, '#1f3058'], [0.32, '#54477a'], [0.5, '#a8677a'], [0.62, '#e08f66'], [0.7, '#f7b56a'], [0.75, '#ffd893']])}
${lg(`${g}w`, [[0, '#f0b07a'], [0.25, '#b27a80'], [1, '#2f4c6c']])}<radialGradient id="${g}g" cx="760" cy="560" r="330" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff0c0" stop-opacity=".9"/><stop offset="1" stop-color="#ffc070" stop-opacity="0"/></radialGradient></defs>
<rect width="1600" height="620" fill="url(#${g}s)"/><circle cx="760" cy="560" r="330" fill="url(#${g}g)"/><circle cx="760" cy="566" r="44" fill="#fff3c8"/>
<path d="M0 586 C160 560 330 574 470 562 C640 548 760 570 900 560 C1080 548 1260 572 1600 556 L1600 620 L0 620Z" fill="#8a6688" opacity=".75"/>
<path d="M0 598 C200 584 420 596 600 590 C820 582 1000 598 1250 588 C1400 584 1500 592 1600 588 L1600 620 L0 620Z" fill="#6e5378" opacity=".85"/>
<path d="M948 604 Q962 580 982 576 Q1004 578 1016 604Z" fill="#4e3d5e"/>
<rect y="602" width="1600" height="140" fill="url(#${g}w)"/>
${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${760 - (60 - i * 7)}" y="${612 + i * 14}" width="${(60 - i * 7) * 2}" height="4" rx="2" fill="#ffe2a8" opacity="${0.75 - i * 0.08}"/>`).join('')}`, 'layer back');
  const sky = svg('0 0 1600 1000', `${cloud(420, 210, 1.6, '#ffd7c4', 0.55)}${cloud(1130, 150, 1.2, '#ffd0bc', 0.5)}${cloud(860, 330, 1.0, '#ffc9a6', 0.45)}${cloud(250, 410, 0.9, '#f6b393', 0.4)}${cloud(1380, 390, 1.1, '#f3ad8f', 0.4)}
${gull(650, 300, 1.4, 'g1')}${gull(720, 270, 1.0, 'g2')}${gull(950, 360, 1.2, 'g3')}`, 'layer clouds');
  let waves = '';
  for (let i = 0; i < 9; i++) { const y = 616 + i * 13; let d = `M-60 ${y}`; for (let x = -60; x < 1700; x += 80) d += ` q20 -4 40 0 t40 0`; waves += `<path d="${d}" stroke="#ffe6c4" stroke-opacity="${0.28 - i * 0.02}" stroke-width="2" fill="none"/>`; }
  let glints = ''; for (let i = 0; i < 14; i++) glints += `<circle class="glint gl${i % 4}" cx="${(700 + r() * 130).toFixed(0)}" cy="${(612 + r() * 90).toFixed(0)}" r="${(1.5 + r() * 2).toFixed(1)}" fill="#fff6d8"/>`;
  const sea = svg('0 0 1600 1000', waves + glints, 'layer sea');
  const land = svg('0 0 1600 1000', `<path d="M0 708 C140 672 300 700 450 680 C600 662 700 700 830 690 C980 676 1100 702 1250 684 C1400 670 1500 696 1600 690 L1600 1000 L0 1000Z" fill="#8a8350"/>
<path d="M0 772 C250 732 480 758 700 748 C900 738 1150 770 1600 744 L1600 1000 L0 1000Z" fill="#557f3a"/>
<path d="M380 800 C520 770 640 772 760 770 C900 768 1020 790 1180 780 L1240 840 C1000 820 860 820 700 822 C560 824 460 840 330 850Z" fill="#6f9a45"/>
<ellipse cx="720" cy="784" rx="118" ry="22" fill="#8cc35a"/><ellipse cx="720" cy="784" rx="92" ry="15" fill="#9bcf66" opacity=".6"/>
${flag(742, 784, 118, 56)}
${potBunker(880, 820, 46)}${potBunker(585, 812, 30)}
${gorse(r, 600, 752, 1.1, 7)}${gorse(r, 1010, 748, 1.2, 7)}${gorse(r, 460, 770, 1, 6)}${gorse(r, 1160, 765, 1, 6)}`, 'layer land');
  const dune = (x) => 905 - Math.sin(x / 180) * 22 - Math.cos(x / 70) * 6;
  let dpath = 'M0 1000 L0 905'; for (let x = 0; x <= 1600; x += 40) dpath += ` L${x} ${dune(x).toFixed(1)}`; dpath += ' L1600 1000Z';
  const fore = svg('0 0 1600 1000', `<path d="${dpath}" fill="#a3965a"/><path d="M0 1000 L0 960 C300 940 600 975 900 955 C1200 940 1400 965 1600 950 L1600 1000Z" fill="#7c7b42"/>
${marram(r, 0, 1600, dune, 70, undefined, 56, 3.4)}`, 'layer fore');
  const png = titleArtUrl(themeId || activeTheme().id);
  return `<div class="art art-title">${back}${sky}${sea}${land}${fore}${png ? `<img class="art-png title-art-img" src="${png}" alt="">` : ''}</div>`;
}

// ---------- loading: a ball on a tee at dawn ----------
export function loadingScene() {
  const r = rng(11); const g = U('l');
  let dimples = ''; for (let yy = -3; yy <= 3; yy++) for (let xx = -3; xx <= 3; xx++) { const dx = xx * 17 + (yy % 2 ? 8 : 0), dy = yy * 15; if (dx * dx + dy * dy < 56 * 56) dimples += `<circle cx="${800 + dx}" cy="${560 + dy}" r="5" fill="#8d97a3" opacity="${0.18 - Math.hypot(dx, dy) / 600}"/>`; }
  const ground = (x) => 700 + Math.sin(x / 260) * 8;
  let sparkles = ''; for (let i = 0; i < 10; i++) { const x = 560 + r() * 480, y = 690 + r() * 120; sparkles += `<path class="glint gl${i % 4}" d="M${x} ${y - 6} L${x + 1.5} ${y - 1.5} L${x + 6} ${y} L${x + 1.5} ${y + 1.5} L${x} ${y + 6} L${x - 1.5} ${y + 1.5} L${x - 6} ${y} L${x - 1.5} ${y - 1.5}Z" fill="#fffbe8"/>`; }
  const body = `<defs>${lg(`${g}s`, [[0, '#1c2a4c'], [0.35, '#4f4a7c'], [0.55, '#b9718a'], [0.66, '#f3a27a'], [0.7, '#ffdcae']])}${lg(`${g}gr`, [[0, '#4f7d3c'], [1, '#1f3d24']])}
<radialGradient id="${g}b" cx="780" cy="540" r="80" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#eef0f2"/><stop offset="1" stop-color="#c9cdd4"/></radialGradient>
<radialGradient id="${g}g" cx="1000" cy="672" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff0c8" stop-opacity=".9"/><stop offset="1" stop-color="#ffb070" stop-opacity="0"/></radialGradient></defs>
<rect width="1600" height="700" fill="url(#${g}s)"/>${Array.from({ length: 26 }, () => `<circle cx="${(r() * 1600).toFixed(0)}" cy="${(r() * 300).toFixed(0)}" r="${(1 + r() * 1.6).toFixed(1)}" fill="#fff" opacity="${(0.3 + r() * 0.5).toFixed(2)}"/>`).join('')}<circle cx="1000" cy="672" r="300" fill="url(#${g}g)"/><path d="M940 676 A60 60 0 0 1 1060 676Z" fill="#fff1c4"/>
<path d="M0 668 C300 650 600 662 900 656 C1200 650 1400 664 1600 658 L1600 680 L0 680Z" fill="#6a5072" opacity=".8"/>
<rect y="676" width="1600" height="40" fill="#c58a7e"/><rect x="900" y="680" width="200" height="4" rx="2" fill="#ffe2a8" opacity=".6"/><rect x="940" y="692" width="120" height="3" rx="2" fill="#ffe2a8" opacity=".45"/>
<path d="M0 1000 L0 ${ground(0)} ${Array.from({ length: 41 }, (_, i) => `L${i * 40} ${ground(i * 40).toFixed(1)}`).join(' ')} L1600 1000Z" fill="url(#${g}gr)"/>
<path d="M786 612 L814 612 L806 624 L803 730 L797 730 L794 624Z" fill="#f2e6cf"/><ellipse cx="800" cy="612" rx="16" ry="4" fill="#d9ccb2"/>
<circle cx="800" cy="560" r="56" fill="url(#${g}b)"/>${dimples}
${marram(r, 520, 1080, (x) => ground(x) + 70, 48, ['#5f9a4a', '#4c8a3c', '#77ad55'], 50, 3)}${marram(r, 0, 1600, (x) => ground(x) + 160, 60, ['#3f6b35', '#4d7f3c'], 70, 4)}${sparkles}`;
  const png = artUrl('loading');
  return `<div class="art art-loading">${svg('0 0 1600 1000', body, 'layer back')}${png ? `<img class="art-png" src="${png}" alt="">` : ''}</div>`;
}

// ---------- screen headers (viewBox 800x240) ----------
function skyDefs(g, kind) {
  const P = { setup: [[0, '#5e9bd6'], [0.6, '#bfe0f2'], [1, '#e9f3f0']], settings: [[0, '#6aa2d8'], [0.6, '#cfe6f2'], [1, '#eef4ea']], profile: [[0, '#4d6fa8'], [0.55, '#e3a986'], [1, '#f7d6a2']], end: [[0, '#2f3a6c'], [0.45, '#b45f73'], [0.75, '#f39a5c'], [1, '#ffd08a']] }[kind];
  return `<defs>${lg(`${g}s`, P)}</defs><rect width="800" height="240" fill="url(#${g}s)"/>`;
}
export function headerScene(kind) {
  const r = rng(kind.length * 31); const g = U('h'); let b = skyDefs(g, kind);
  if (kind === 'setup') {
    b += `${cloud(200, 50, 0.7, '#fff', 0.8)}${cloud(620, 70, 0.55, '#fff', 0.7)}<rect y="128" width="800" height="14" fill="#4f86a8"/>
<path d="M0 140 C200 128 400 136 800 126 L800 240 L0 240Z" fill="#7d8a4a"/><path d="M330 150 L470 150 L640 240 L160 240Z" fill="#6aa14a"/><path d="M370 150 L430 150 L470 240 L330 240Z" fill="#7cb158" opacity=".6"/>
${gorse(r, 110, 160, 0.9, 6)}${gorse(r, 700, 158, 0.9, 6)}
<path d="M210 200 L590 200 L640 240 L160 240Z" fill="#8cc35a"/><path d="M240 206 L560 206 M220 220 L580 220" stroke="#9fd06b" stroke-width="4"/>
<g><rect x="262" y="206" width="5" height="16" fill="#6b5a3a"/><circle cx="264" cy="204" r="9" fill="#ffd23f" stroke="#c9a300" stroke-width="2"/></g>
<g><rect x="532" y="206" width="5" height="16" fill="#6b5a3a"/><circle cx="534" cy="204" r="9" fill="#ffd23f" stroke="#c9a300" stroke-width="2"/></g>
<path d="M397 228 L403 228 L401.5 218 L398.5 218Z" fill="#f2e6cf"/><circle cx="400" cy="212" r="7" fill="#fff" stroke="#c9cdd4"/>
<g fill="#6b4f35"><rect x="80" y="190" width="70" height="6"/><rect x="84" y="196" width="5" height="16"/><rect x="141" y="196" width="5" height="16"/><rect x="80" y="178" width="70" height="5"/></g>${flag(420, 152, 26, 12)}`;
  } else if (kind === 'settings') {
    b += `${cloud(140, 60, 0.6, '#fff', 0.75)}${cloud(560, 45, 0.8, '#fff', 0.8)}<rect y="120" width="800" height="16" fill="#4f86a8"/>
<path d="M0 134 C120 112 220 128 330 118 C440 108 560 132 800 116 L800 240 L0 240Z" fill="#a3965a"/>${marram(r, 0, 800, (x) => 128 - Math.sin(x / 60) * 6, 40, undefined, 22, 2.4)}
<path d="M0 168 C200 150 600 156 800 150 L800 240 L0 240Z" fill="#5f8a3e"/><ellipse cx="420" cy="196" rx="270" ry="38" fill="#8cc35a"/><ellipse cx="420" cy="196" rx="220" ry="28" fill="#9bcf66" opacity=".55"/>
${potBunker(140, 196, 44)}${flag(470, 196, 92, 40)}<circle cx="380" cy="206" r="4.5" fill="#fff"/>`;
  } else if (kind === 'profile') {
    b += `${cloud(140, 50, 0.6, '#ffe8d6', 0.7)}${cloud(660, 40, 0.5, '#ffe0c8', 0.6)}<path d="M0 150 C200 138 600 146 800 138 L800 240 L0 240Z" fill="#6c8a44"/>
${clubhouse(400, 182, 0.95)}<path d="M0 182 L800 182 L800 240 L0 240Z" fill="#5f8a3e"/><path d="M0 182 C120 176 260 186 400 182 C560 178 680 188 800 182" stroke="#3e5f2b" stroke-width="10" fill="none"/>
<ellipse cx="610" cy="214" rx="130" ry="18" fill="#8cc35a"/>${flag(650, 214, 46, 20)}${gorse(r, 90, 190, 0.8, 5)}`;
  } else if (kind === 'end') {
    b += `<circle cx="560" cy="150" r="34" fill="#fff0c0" opacity=".9"/>${cloud(200, 60, 0.7, '#ffc4a8', 0.5)}${cloud(640, 50, 0.6, '#ffb898', 0.45)}
<rect y="150" width="800" height="14" fill="#c98a7a"/><path d="M0 160 C200 150 600 158 800 152 L800 240 L0 240Z" fill="#4f6a3a"/>${clubhouse(230, 178, 0.8, { palette: 'sunset' })}
<path d="M0 178 L800 178 L800 240 L0 240Z" fill="#3f6a34"/><ellipse cx="520" cy="206" rx="210" ry="26" fill="#6fa04a"/>${flag(560, 206, 70, 30)}<circle cx="500" cy="210" r="4" fill="#fff"/>`;
  }
  const png = artUrl(kind === 'end' ? 'round-end' : `menu-${kind}`);
  return `<div class="art art-hero">${svg('0 0 800 240', b, 'layer', 'xMidYMax slice')}${png ? `<img class="art-png" src="${png}" alt="">` : ''}</div>`;
}

// ---------- small card illustrations (viewBox 160x90) ----------
const card = (body, name) => { const png = artUrl(name); return png ? `<img class="art-png" src="${png}" alt="">` : svg('0 0 160 90', body, 'card-art'); };
const skyBand = (g, a, b2) => `<defs>${lg(g, [[0, a], [1, b2]])}</defs><rect width="160" height="90" fill="url(#${g})"/>`;
export function modeArt(mode) {
  const g = U('m'); const r = rng(mode.length * 13);
  const base = (top = '#8fc3e6', bot = '#e6f1ea') => skyBand(g, top, bot);
  const fl = (x, y, hgt = 16, c = '#d6262f') => flag(x, y, hgt, hgt * 0.5, c, '');
  switch (mode) {
    case 'full18': return card(`${base()}<rect y="30" width="160" height="6" fill="#4f86a8"/><path d="M0 36 C40 30 120 38 160 32 L160 90 L0 90Z" fill="#7d8a4a"/>
<path d="M10 90 C40 70 30 58 70 52 C100 48 120 44 140 38 L150 42 C130 50 110 58 90 62 C60 68 70 80 50 90Z" fill="#7cb158"/>${fl(140, 40, 12)}${fl(70, 54, 12, '#ffd23f')}${fl(40, 80, 14, '#3fa7ff')}${gorse(r, 120, 70, 0.4, 5)}`, 'mode-full18');
    case 'front9': return card(`${base('#7fb4e0', '#f4e6c8')}<circle cx="120" cy="30" r="10" fill="#fff1b0"/><rect y="34" width="160" height="10" fill="#4f86a8"/><path d="M0 44 C40 40 120 46 160 42 L160 90 L0 90Z" fill="#a3965a"/>
<path d="M60 90 L90 50 L104 50 L110 90Z" fill="#7cb158"/>${fl(98, 52, 14)}${marram(r, 0, 50, () => 86, 10, undefined, 14, 1.6)}${marram(r, 120, 160, () => 86, 8, undefined, 14, 1.6)}`, 'mode-front9');
    case 'back9': return card(`${base('#90b8e0', '#f6dcc0')}<path d="M0 46 C40 40 120 48 160 42 L160 90 L0 90Z" fill="#6c8a44"/>${clubhouse(110, 50, 0.22, { smoke: false })}
<path d="M30 90 L70 52 L82 52 L90 90Z" fill="#7cb158"/>${fl(78, 54, 12)}${gorse(r, 20, 60, 0.35, 5)}`, 'mode-back9');
    case 'quick3': return card(`${base()}<path d="M0 40 C50 34 110 42 160 36 L160 90 L0 90Z" fill="#6c8a44"/>
<ellipse cx="34" cy="70" rx="24" ry="7" fill="#8cc35a"/><ellipse cx="82" cy="58" rx="22" ry="6" fill="#8cc35a"/><ellipse cx="128" cy="74" rx="24" ry="7" fill="#8cc35a"/>
${fl(36, 70, 20, '#d6262f')}${fl(84, 58, 18, '#ffd23f')}${fl(130, 74, 20, '#3fa7ff')}`, 'mode-quick3');
    case 'range': return card(`${base()}<path d="M0 36 L160 36 L160 90 L0 90Z" fill="#6aa14a"/><path d="M0 36 L160 36 L160 40 L0 40Z" fill="#7d8a4a"/>
${[[30, 42, '#ffd23f'], [70, 40, '#3fa7ff'], [110, 41, '#d6262f'], [140, 39, '#fff']].map(([x, y, c]) => `<rect x="${x - 0.7}" y="${y - 10}" width="1.4" height="10" fill="#eee"/><circle cx="${x}" cy="${y - 11}" r="4" fill="${c}" stroke="#333" stroke-width=".6"/>`).join('')}
<path d="M40 90 L60 66 L100 66 L120 90Z" fill="#3c7a3c"/><path d="M50 84 L64 70 L96 70 L110 84Z" fill="#2f6a33"/>
<path d="M26 78 L40 78 L38 88 L28 88Z" fill="#6b4f35"/>${[0, 1, 2, 3, 4].map((i) => `<circle cx="${28 + (i % 3) * 4}" cy="${77 - Math.floor(i / 3) * 3}" r="2.4" fill="#fff"/>`).join('')}<circle cx="80" cy="76" r="2.6" fill="#fff"/>`, 'mode-range');
    case 'putting': return card(`${base()}<path d="M0 30 L160 30 L160 90 L0 90Z" fill="#5f8a3e"/><ellipse cx="80" cy="62" rx="76" ry="24" fill="#8cc35a"/><ellipse cx="80" cy="62" rx="60" ry="17" fill="#9bcf66" opacity=".6"/>
${fl(40, 58, 18)}${fl(112, 52, 16, '#ffd23f')}${fl(90, 76, 18, '#3fa7ff')}<circle cx="64" cy="70" r="2.4" fill="#fff"/><path d="M64 70 Q78 68 88 76" stroke="#fff3a0" stroke-width="1.2" fill="none" stroke-dasharray="2 2"/>`, 'mode-putting');
    default: return card(base(), `mode-${mode}`);
  }
}
export function weatherArt(kind) {
  const g = U('w');
  if (kind === 'sunny') return card(`${skyBand(g, '#4f9fe0', '#cfe7f7')}<circle cx="116" cy="30" r="15" fill="#ffe27a"/><circle cx="116" cy="30" r="22" fill="#ffe27a" opacity=".3"/>${cloud(46, 34, 0.25, '#fff', 0.9)}
<rect y="58" width="160" height="6" fill="#4f86a8"/><path d="M0 64 C60 58 100 66 160 60 L160 90 L0 90Z" fill="#6aa14a"/>${flag(60, 84, 22, 11, '#d6262f', '')}`, 'weather-sunny');
  if (kind === 'overcast') return card(`${skyBand(g, '#8995a0', '#c6ccd0')}${cloud(40, 24, 0.4, '#a7b0b8', 1)}${cloud(110, 30, 0.45, '#b9c0c6', 1)}${cloud(80, 44, 0.4, '#99a3ac', 1)}
<rect y="58" width="160" height="6" fill="#6f8796"/><path d="M0 64 C60 58 100 66 160 60 L160 90 L0 90Z" fill="#5d7f46"/>${flag(60, 84, 22, 11, '#b8323a', '')}`, 'weather-overcast');
  return card(`${skyBand(g, '#5f7f9e', '#b9c8d4')}${cloud(50, 26, 0.35, '#e9eef2', 0.9)}${cloud(126, 20, 0.3, '#dfe6ec', 0.85)}
<g stroke="#fff" stroke-opacity=".8" stroke-width="2" stroke-linecap="round" fill="none"><path d="M10 40 h30 q8 0 8 -6"/><path d="M60 48 h40 q8 0 8 -6"/><path d="M20 54 h26"/></g>
<rect y="58" width="160" height="7" fill="#4f7896"/><path d="M8 61 l6 -2 M40 62 l6 -2 M90 61 l6 -2 M130 62 l6 -2" stroke="#fff" stroke-width="1.4"/>
<path d="M0 65 C60 59 100 67 160 61 L160 90 L0 90Z" fill="#6a9a46"/><line x1="60" y1="84" x2="60" y2="60" stroke="#f4f0e0" stroke-width="1.6"/><path d="M60 60 L88 62 L60 67Z" fill="#d6262f"/>
${marram(rng(5), 100, 160, () => 86, 10, ['#c9bb78'], 16, 1.6).replace(/q(-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/g, (m, a, b2, c) => `q${Math.abs(a) + 4} ${b2} ${Math.abs(c) + 8}`)}`, 'weather-blustery');
}
export function timeOfDayArt(kind) {
  const g = U('t');
  const land = (sea, grass) => `<rect y="58" width="160" height="6" fill="${sea}"/><path d="M0 64 C40 56 70 60 100 57 C125 55 145 60 160 58 L160 90 L0 90Z" fill="${grass}"/><path d="M0 70 C50 64 110 72 160 66 L160 90 L0 90Z" fill="${grass}" opacity=".55" style="mix-blend-mode:multiply"/>`;
  if (kind === 'morning') return card(`${skyBand(g, '#9cc7e6', '#f3e6cf')}<circle cx="30" cy="50" r="11" fill="#fff1c4"/><circle cx="30" cy="50" r="20" fill="#fff1c4" opacity=".28"/>${cloud(110, 30, 0.28, '#fff', 0.75)}
${land('#86a9bd', '#7da35a')}<rect y="60" width="160" height="10" fill="#ffffff" opacity=".22"/>${flag(112, 84, 22, 11, '#b8323a', '')}`, 'tod-morning');
  if (kind === 'evening') return card(`${skyBand(g, '#3f4f7a', '#f2a65a')}<circle cx="128" cy="54" r="12" fill="#ffd08a"/><circle cx="128" cy="54" r="24" fill="#ffb86b" opacity=".35"/>${cloud(54, 26, 0.32, '#e88a6a', 0.7)}
<rect y="58" width="160" height="6" fill="#c98a5e"/><path d="M96 60 h64 v3 h-64z" fill="#ffd9a0" opacity=".7"/><path d="M0 64 C40 56 70 60 100 57 C125 55 145 60 160 58 L160 90 L0 90Z" fill="#5e6b34"/>
<path d="M0 74 L70 70 L60 90 L0 90Z" fill="#2c321c" opacity=".45"/>${flag(40, 84, 22, 11, '#d6262f', '')}`, 'tod-evening');
  return card(`${skyBand(g, '#4f9fe0', '#cfe7f7')}<circle cx="80" cy="18" r="12" fill="#ffe27a"/><circle cx="80" cy="18" r="20" fill="#ffe27a" opacity=".3"/>${cloud(36, 36, 0.25, '#fff', 0.9)}${cloud(130, 40, 0.2, '#fff', 0.85)}
${land('#4f86a8', '#6aa14a')}${flag(60, 84, 22, 11, '#d6262f', '')}`, 'tod-afternoon');
}
export function difficultyArt(kind, portraitSrc) {
  const g = U('d');
  if (kind === 'relaxed') return card(`${skyBand(g, '#6fb0e6', '#e7f3ea')}<circle cx="128" cy="24" r="12" fill="#ffe27a"/><path d="M0 60 C60 54 100 62 160 56 L160 90 L0 90Z" fill="#7cb158"/>
<line x1="110" y1="82" x2="110" y2="56" stroke="#f4f0e0" stroke-width="1.6"/><path d="M110 56 Q114 62 111 70 L110 70Z" fill="#d6262f"/>
${portraitSrc ? `<circle cx="44" cy="46" r="31" fill="#fff" opacity=".6"/><image href="${portraitSrc}" x="16" y="18" width="56" height="56"/>` : ''}`, 'difficulty-relaxed');
  return card(`${skyBand(g, '#3f5571', '#8ea2b4')}${cloud(40, 20, 0.35, '#5d6f82', 1)}${cloud(120, 26, 0.4, '#6c7e90', 1)}
<g stroke="#e8eef2" stroke-opacity=".8" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="M8 34 h34"/><path d="M70 42 h50"/><path d="M30 50 h28"/></g>
<path d="M0 62 C60 56 100 64 160 58 L160 90 L0 90Z" fill="#4f7a3a"/><line x1="70" y1="84" x2="70" y2="44" stroke="#f4f0e0" stroke-width="2"/><path d="M70 44 L110 47 L70 54Z" fill="#d6262f"/>
${marram(rng(9), 0, 160, () => 88, 18, ['#c9bb78', '#a8a35c'], 18, 1.8).replace(/q(-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/g, (m, a, b2, c) => `q${Math.abs(a) + 3} ${b2} ${Math.abs(c) + 9}`)}`, 'difficulty-pro');
}
export const TEE_COLORS = { championship: '#2c4d8f', white: '#ffffff', yellow: '#ffd23f', red: '#d6262f' };
export function teeMarker(set) {
  const c = TEE_COLORS[set] || '#ccc';
  return svg('0 0 40 40', `<ellipse cx="20" cy="35" rx="13" ry="3" fill="#000" opacity=".2"/><rect x="18" y="22" width="4" height="13" fill="#6b4f35"/><circle cx="20" cy="17" r="11" fill="${c}" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/><circle cx="16" cy="13" r="3" fill="#fff" opacity=".55"/>`, 'tee-marker', 'xMidYMid meet');
}

// Pause animations while the tab is hidden (CSS reads .art-paused on <html>).
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('art-paused', document.hidden));

// Light parallax on pointer move for the title layers (composited transforms, rAF-throttled).
export function attachParallax(root) {
  const layers = [...root.querySelectorAll('.layer')]; const depth = { back: 0.15, clouds: 0.35, sea: 0.2, land: 0.6, fore: 1 };
  let raf = 0, tx = 0, ty = 0;
  const onMove = (e) => { tx = (e.clientX / innerWidth - 0.5); ty = (e.clientY / innerHeight - 0.5); if (!raf) raf = requestAnimationFrame(apply); };
  const apply = () => { raf = 0; layers.forEach((l) => { const k = depth[[...l.classList].find((c) => depth[c] !== undefined)] || 0; l.style.translate = `${(-tx * 16 * k).toFixed(1)}px ${(-ty * 8 * k).toFixed(1)}px`; }); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches) return () => {};
  addEventListener('pointermove', onMove);
  return () => { removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
}

// Confetti burst (canvas, ~3 s, then removes itself).
export function confetti(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; root.append(c);
  const W = (c.width = innerWidth), H = (c.height = innerHeight); const ctx = c.getContext('2d');
  const cols = ['#ffd166', '#e05a4f', '#3fa7ff', '#7cf29a', '#ffffff', '#8e6c9b'];
  const P = Array.from({ length: 110 }, () => ({ x: W / 2 + (Math.random() - 0.5) * W * 0.4, y: H * 0.35, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 10 - 3, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, s: 5 + Math.random() * 6, c: cols[(Math.random() * cols.length) | 0] }));
  const t0 = performance.now();
  const step = (now) => {
    const t = (now - t0) / 1000; ctx.clearRect(0, 0, W, H);
    P.forEach((p) => { p.vy += 0.25; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - t / 3.2); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
    if (t < 3.2) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}
