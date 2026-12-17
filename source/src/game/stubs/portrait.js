// STUB caddie portrait (contract: src/caddie/portrait.js).
const MOUTH = { neutral: 'M38 66 Q50 70 62 66', happy: 'M36 64 Q50 76 64 64', delighted: 'M34 62 Q50 82 66 62 Z',
  thinking: 'M40 68 L60 66', wince: 'M38 70 Q50 62 62 70', laughing: 'M34 62 Q50 84 66 62 Z' };
export function caddiePortraitSVG(mood = 'neutral') {
  const m = MOUTH[mood] || MOUTH.neutral;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="#9fc3a8"/>
<ellipse cx="50" cy="58" rx="27" ry="30" fill="#f1c6a4"/><circle cx="33" cy="62" r="6" fill="#e99a86" opacity=".7"/><circle cx="67" cy="62" r="6" fill="#e99a86" opacity=".7"/>
<path d="M22 70 Q50 106 78 70 Q72 88 50 92 Q28 88 22 70Z" fill="#b8673e"/>
<path d="M18 40 Q50 12 84 38 L86 44 Q50 34 16 46Z" fill="#6d5a45"/><path d="M16 46 Q50 34 86 44 L90 47 Q50 40 14 50Z" fill="#544434"/>
<circle cx="40" cy="54" r="3" fill="#2b2b2b"/><circle cx="60" cy="54" r="3" fill="#2b2b2b"/>
<path d="${m}" stroke="#5a2b1c" stroke-width="3" fill="${m.endsWith('Z') ? '#5a2b1c' : 'none'}" stroke-linecap="round"/></svg>`;
}
export function setPortraitImages() {}
export function getPortrait(m) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(caddiePortraitSVG(m)); }
export function tryLoadPortraitPNGs() { return Promise.resolve([]); }
