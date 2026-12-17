// Hamish's portrait: a stylised, friendly older Scottish caddie in flat-vector SVG.
// Tweed flat cap, ruddy cheeks, grey beard and moustache, tartan scarf, kind eyes.
// Six moods: neutral, happy, delighted, thinking, wince, laughing.
// Designed to read well small (64-120 px): bold shapes, a warm outline, high-contrast eyes and mouth.
//
// PNG art can replace the SVGs later: setPortraitImages({ neutral: 'art/caddie-neutral.png', ... })
// or call tryLoadPortraitPNGs() to swap in any public/art/caddie-<mood>.png that exists.

export const PORTRAIT_MOODS = ['neutral', 'happy', 'delighted', 'thinking', 'wince', 'laughing'];

const C = {
  outline: '#4a3226',
  skin: '#f4c9a4',
  skinShade: '#e5ad86',
  cheek: '#e9786a',
  nose: '#eb9f86',
  beard: '#eeeeea',
  beardShade: '#cfcfc8',
  brow: '#b9b9b2',
  eye: '#2a2420',
  mouth: '#6e2a2a',
  tongue: '#d9636a',
  teeth: '#ffffff',
  cap: '#8b7550',
  capDark: '#6d5a3c',
  capFleck: '#a8916a',
  jacket: '#5f6b45',
  jacketDark: '#4b5536',
  tartanRed: '#b3262e',
  tartanGreen: '#1d3b2a',
  tartanGold: '#efc85a',
  bgTop: '#cfe6ef',
  bgBottom: '#a9cf98',
  tear: '#7fc3ea',
};

let uid = 0;

// --- Per-mood features ---------------------------------------------------------------------
// Coordinates on a 120x120 canvas, face centred at (60, 63).

function eyes(mood) {
  const o = C.outline;
  const openEye = (cx, cy, r = 3.6, look = 0, lookY = 0) => `
    <ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 1.12}" fill="${C.eye}"/>
    <circle cx="${cx + 1.1 + look}" cy="${cy - 1.3 + lookY}" r="${r * 0.36}" fill="#fff"/>`;
  const crinkle = (cx, cy, dir) => `<path d="M${cx + dir * 5.5} ${cy - 1.5} l${dir * 2.6} -1.4 M${cx + dir * 5.8} ${cy + 1.2} l${dir * 2.6} 0.9"
    stroke="${o}" stroke-width="1.1" stroke-linecap="round" fill="none" opacity=".55"/>`;
  const smileEye = (cx, cy, w = 4.6, h = 3.6, sw = 2.4) =>
    `<path d="M${cx - w} ${cy + 1} Q${cx} ${cy - h * 1.4} ${cx + w} ${cy + 1}" stroke="${C.eye}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>`;
  switch (mood) {
    case 'happy':
      // Open, with cheeks pushing up a soft lower lid.
      return `${openEye(50, 61, 3.1)}${openEye(70, 61, 3.1)}
        <path d="M45.5 63.6 Q50 61.6 54.5 63.6" stroke="${C.skinShade}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <path d="M65.5 63.6 Q70 61.6 74.5 63.6" stroke="${C.skinShade}" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        ${crinkle(50, 61, -1)}${crinkle(70, 61, 1)}`;
    case 'delighted':
      // Big bright eyes with sparkles.
      return `${openEye(50, 60.5, 3.9)}${openEye(70, 60.5, 3.9)}
        <circle cx="48.6" cy="62.3" r=".9" fill="#fff"/><circle cx="68.6" cy="62.3" r=".9" fill="#fff"/>
        ${crinkle(50, 61, -1)}${crinkle(70, 61, 1)}`;
    case 'thinking':
      // Glancing up and to the side.
      return `${openEye(50, 60.5, 3.1, 0.9, -0.6)}${openEye(70, 60.5, 3.1, 0.9, -0.6)}
        <path d="M45.8 58.6 Q50 57.4 54.2 58.6" stroke="${C.skinShade}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
    case 'wince':
      // Squeezed shut: > <
      return `<path d="M45.5 57.5 L53.5 61 L45.5 64.5" stroke="${C.eye}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M74.5 57.5 L66.5 61 L74.5 64.5" stroke="${C.eye}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'laughing':
      return `${smileEye(50, 61.5, 4.8, 3.8, 2.6)}${smileEye(70, 61.5, 4.8, 3.8, 2.6)}
        <path d="M41.6 63.5 q-2.4 3.4 -0.2 5.2 q2.4 -1.2 0.2 -5.2z" fill="${C.tear}"/>
        <path d="M78.4 63.5 q2.4 3.4 0.2 5.2 q-2.4 -1.2 -0.2 -5.2z" fill="${C.tear}"/>`;
    default: // neutral: kind, open eyes with a hint of crinkle
      return `${openEye(50, 61)}${openEye(70, 61)}${crinkle(50, 61, -1)}${crinkle(70, 61, 1)}`;
  }
}

function brows(mood) {
  const b = (d) => `<path transform="translate(0 1.5)" d="${d}" stroke="${C.outline}" stroke-width="5.6" stroke-linecap="round" fill="none" opacity=".55"/>
    <path transform="translate(0 1.5)" d="${d}" stroke="${C.brow}" stroke-width="4" stroke-linecap="round" fill="none"/>`;
  switch (mood) {
    case 'happy': return b('M44 54 Q50 51 56 53.5') + b('M64 53.5 Q70 51 76 54');
    case 'delighted': return b('M44 52 Q50 48 56 51') + b('M64 51 Q70 48 76 52');
    case 'thinking': return b('M44 51.5 Q50 48 56 50.5') + b('M64 55 Q70 54.5 76 56');
    case 'wince': return b('M44 55 Q50 54 56 51') + b('M64 51 Q70 54 76 55');
    case 'laughing': return b('M44 52 Q50 48.5 56 51.5') + b('M64 51.5 Q70 48.5 76 52');
    default: return b('M44 54.5 Q50 52 56 54') + b('M64 54 Q70 52 76 54.5');
  }
}

function mouth(mood) {
  const o = C.outline;
  switch (mood) {
    case 'happy':
      return `<path d="M50 82.5 Q60 94 70 82.5 Q60 85 50 82.5Z" fill="${C.mouth}" stroke="${o}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M52.5 83.4 Q60 85.4 67.5 83.4 Q66.5 86 60 86.4 Q53.5 86 52.5 83.4Z" fill="${C.teeth}"/>`;
    case 'delighted':
      return `<path d="M49.5 81.5 Q60 98 70.5 81.5Z" fill="${C.mouth}" stroke="${o}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M51.5 82 L68.5 82 Q67.5 85 60 85.3 Q52.5 85 51.5 82Z" fill="${C.teeth}"/>
        <ellipse cx="60" cy="90.5" rx="5" ry="2.6" fill="${C.tongue}"/>`;
    case 'thinking':
      return `<path d="M55.5 86 Q61 87 66 84.6" stroke="${C.mouth}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    case 'wince':
      return `<path d="M50 82.5 Q60 80.5 70 82.5 L68.5 89 Q60 87.5 51.5 89Z" fill="${C.teeth}" stroke="${o}" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M51 85.7 Q60 84.3 69 85.7 M55.5 81.8 L55.6 88.6 M60 81.4 L60 88 M64.5 81.8 L64.4 88.6" stroke="${o}" stroke-width=".9" fill="none" opacity=".7"/>`;
    case 'laughing':
      return `<path d="M47.5 80.5 Q60 103 72.5 80.5Z" fill="${C.mouth}" stroke="${o}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M50 81 L70 81 Q68.5 84.4 60 84.7 Q51.5 84.4 50 81Z" fill="${C.teeth}"/>
        <ellipse cx="60" cy="93.5" rx="6.4" ry="3.6" fill="${C.tongue}"/>`;
    default:
      return `<path d="M53.5 84 Q60 88.2 66.5 84" stroke="${C.mouth}" stroke-width="2.3" fill="none" stroke-linecap="round"/>`;
  }
}

function extras(mood) {
  if (mood === 'thinking') {
    return `<g fill="#ffffff" stroke="${C.outline}" stroke-width="1.2"><circle cx="99" cy="60" r="2.2"/><circle cx="104" cy="51" r="3"/><circle cx="107" cy="40" r="4"/></g>`;
  }
  if (mood === 'delighted') {
    const star = (x, y, s) => `<path d="M${x} ${y - s} L${x + s * 0.28} ${y - s * 0.28} L${x + s} ${y} L${x + s * 0.28} ${y + s * 0.28} L${x} ${y + s} L${x - s * 0.28} ${y + s * 0.28} L${x - s} ${y} L${x - s * 0.28} ${y - s * 0.28}Z" fill="#ffd34d" stroke="${C.outline}" stroke-width=".8"/>`;
    return star(13, 66, 5.5) + star(107, 70, 4.5) + star(16, 47, 3.4);
  }
  return '';
}

// --- Assembly ------------------------------------------------------------------------------

/** Returns a complete standalone SVG string for the given mood. */
export function caddiePortraitSVG(mood = 'neutral') {
  if (!PORTRAIT_MOODS.includes(mood)) mood = 'neutral';
  const id = `hm${(uid++).toString(36)}`;
  const o = C.outline;
  const tilt = mood === 'laughing' ? 'rotate(-6 60 66)' : mood === 'thinking' ? 'rotate(3 60 66)' : mood === 'wince' ? 'rotate(-2 60 66)' : '';
  const cheekOpacity = mood === 'laughing' || mood === 'delighted' ? 0.75 : mood === 'wince' ? 0.45 : 0.6;
  const cheekY = mood === 'happy' || mood === 'delighted' || mood === 'laughing' ? 70 : 71.5;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Hamish the caddie, ${mood}">
<defs>
  <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${C.bgTop}"/><stop offset=".62" stop-color="${C.bgTop}"/><stop offset=".63" stop-color="${C.bgBottom}"/><stop offset="1" stop-color="#8fbd7e"/>
  </linearGradient>
  <clipPath id="${id}clip"><circle cx="60" cy="60" r="58"/></clipPath>
  <pattern id="${id}tartan" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
    <rect width="12" height="12" fill="${C.tartanRed}"/>
    <rect y="3.5" width="12" height="3.6" fill="${C.tartanGreen}" opacity=".8"/>
    <rect x="3.5" width="3.6" height="12" fill="${C.tartanGreen}" opacity=".8"/>
    <rect y="9.6" width="12" height=".9" fill="${C.tartanGold}"/>
    <rect x="9.6" width=".9" height="12" fill="${C.tartanGold}"/>
  </pattern>
  <pattern id="${id}tweed" width="5" height="5" patternUnits="userSpaceOnUse">
    <rect width="5" height="5" fill="${C.cap}"/>
    <path d="M0 5 L5 0 M-1 1 L1 -1 M4 6 L6 4" stroke="${C.capDark}" stroke-width="1"/>
    <circle cx="1.2" cy="1.6" r=".55" fill="${C.capFleck}"/>
  </pattern>
  <pattern id="${id}jacket" width="6" height="6" patternUnits="userSpaceOnUse">
    <rect width="6" height="6" fill="${C.jacket}"/>
    <path d="M0 3 L3 0 M3 6 L6 3" stroke="${C.jacketDark}" stroke-width=".9"/>
  </pattern>
</defs>
<g clip-path="url(#${id}clip)">
  <rect width="120" height="120" fill="url(#${id}bg)"/>
  <path d="M-5 80 Q25 70 55 77 T125 72 L125 125 L-5 125Z" fill="#9cc78a" opacity=".7"/>
  <!-- jacket -->
  <path d="M6 124 C9 103 26 93 60 92 C94 93 111 103 114 124Z" fill="url(#${id}jacket)" stroke="${o}" stroke-width="1.6"/>
  <path d="M60 104 L50 124 M60 104 L70 124" stroke="${C.jacketDark}" stroke-width="1.6"/>
  <g transform="translate(60 68) scale(1.22) translate(-60 -68)">
  <g transform="${tilt}">
    <!-- ears -->
    <ellipse cx="36.5" cy="65" rx="5" ry="7" fill="${C.skin}" stroke="${o}" stroke-width="1.6"/>
    <ellipse cx="83.5" cy="65" rx="5" ry="7" fill="${C.skin}" stroke="${o}" stroke-width="1.6"/>
    <path d="M36 62 q2 3 0 6 M84 62 q-2 3 0 6" stroke="${C.skinShade}" stroke-width="1.4" fill="none"/>
    <!-- head -->
    <path d="M38 58 C38 40 48 36 60 36 C72 36 82 40 82 58 C82 74 76 88 60 89 C44 88 38 74 38 58Z" fill="${C.skin}" stroke="${o}" stroke-width="1.6"/>
    <!-- side hair -->
    <path d="M37.5 55 Q35 60 37.2 63 Q38.5 59 40.5 58.5Z M82.5 55 Q85 60 82.8 63 Q81.5 59 79.5 58.5Z" fill="${C.beard}" stroke="${o}" stroke-width="1"/>
    <!-- beard -->
    <path d="M38.5 64 C38 82 46 101 60 102 C74 101 82 82 81.5 64 C80 72 77 78 72 79.5 C67 81 63 79 60 79 C57 79 53 81 48 79.5 C43 78 40 72 38.5 64Z"
      fill="${C.beard}" stroke="${o}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M46 92 Q50 96 54 95 M66 95 Q70 96 74 92 M57 99 Q60 100 63 99" stroke="${C.beardShade}" stroke-width="1.3" fill="none" stroke-linecap="round"/>
    <!-- mouth sits in the beard -->
    ${mouth(mood)}
    <!-- cheeks -->
    <ellipse cx="45" cy="${cheekY}" rx="5.6" ry="4" fill="${C.cheek}" opacity="${cheekOpacity}"/>
    <ellipse cx="75" cy="${cheekY}" rx="5.6" ry="4" fill="${C.cheek}" opacity="${cheekOpacity}"/>
    <!-- moustache -->
    <path d="M45 83 C46 76 54 73.5 60 76.5 C66 73.5 74 76 75 83 C71 80 66 80.5 60 80.5 C54 80.5 49 80 45 83Z"
      fill="${C.beard}" stroke="${o}" stroke-width="1.4" stroke-linejoin="round"/>
    <!-- nose -->
    <path d="M55 72 C54 66 57 63 60 63 C63 63 66 66 65 72 C64.5 75.5 55.5 75.5 55 72Z" fill="${C.nose}" stroke="${o}" stroke-width="1.4"/>
    <ellipse cx="58.2" cy="67.5" rx="1.6" ry="1.2" fill="#fff" opacity=".45"/>
    ${eyes(mood)}
    ${brows(mood)}
    <!-- flat cap: wide puffed crown over a short dark peak, snap at the front -->
    <g transform="translate(0 -5)">
    <path d="M29 50.5 C26.5 42 31 34 43 31.5 C54 29.5 72 29.2 84 32.5 C93 35 96 42.5 91.5 50.5 C77 45.5 45 45.5 29 50.5Z" fill="url(#${id}tweed)" stroke="${o}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M35 37 Q60 33 86 37.5" stroke="${C.capDark}" stroke-width="1.1" fill="none" opacity=".7"/>
    <path d="M31 51 C44 44.5 76 44.5 90 51 C89 55.6 85 57.4 80.5 56.6 C68 54 52 54 39.5 56.8 C35 57.6 31.5 55.4 31 51Z" fill="${C.capDark}" stroke="${o}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M37 53.6 C50 50.6 70 50.6 84 53.2" stroke="${C.capFleck}" stroke-width=".9" fill="none" opacity=".7"/>
    <circle cx="60" cy="46.6" r="1.7" fill="${C.capDark}" stroke="${o}" stroke-width=".9"/>
    </g>
  </g>
  <!-- tartan scarf over the jacket -->
  <path d="M34 94 C44 101 76 101 86 94 L89 103 C77 111 43 111 31 103Z" fill="url(#${id}tartan)" stroke="${o}" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M63 104 L77 103 L79 124 L63 124Z" fill="url(#${id}tartan)" stroke="${o}" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M64 121 l0 3 M67 121 l0 3 M70 121 l0 3 M73 121 l0 3 M76 121 l0 3" stroke="${C.tartanGold}" stroke-width="1.1"/>
  </g>
  ${extras(mood)}
</g>
<circle cx="60" cy="60" r="58" fill="none" stroke="${o}" stroke-width="2.5"/>
</svg>`;
}

// --- Image hook ----------------------------------------------------------------------------

const overrides = {};
const dataUrlCache = {};

/** Replace mood portraits with image URLs, e.g. { neutral: 'art/caddie-neutral.png', happy: ... }. Pass null to clear one. */
export function setPortraitImages(map = {}) {
  for (const [mood, src] of Object.entries(map || {})) {
    if (src) overrides[mood] = src; else delete overrides[mood];
  }
}

/** An <img> src for a mood: the PNG override if set, else a data URL of the SVG. */
export function getPortrait(mood = 'neutral') {
  if (!PORTRAIT_MOODS.includes(mood)) mood = 'neutral';
  if (overrides[mood]) return overrides[mood];
  if (!dataUrlCache[mood]) dataUrlCache[mood] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(caddiePortraitSVG(mood));
  return dataUrlCache[mood];
}

/**
 * Optional: probe for public/art/caddie-<mood>.png (served at <basePath>caddie-<mood>.png) and use each one that loads.
 * Silent if missing or offline. Returns a Promise of the moods found.
 */
export function tryLoadPortraitPNGs(basePath = './art/') {
  if (typeof Image === 'undefined') return Promise.resolve([]);
  return Promise.all(PORTRAIT_MOODS.map((mood) => new Promise((resolve) => {
    const src = `${basePath}caddie-${mood}.png`;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth > 0) { overrides[mood] = src; resolve(mood); } else resolve(null); };
    img.onerror = () => resolve(null);
    img.src = src;
  }))).then((list) => list.filter(Boolean));
}
