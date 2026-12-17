// Tiny DOM helpers + inline SVG icons (no external assets).
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export function icon(name, cls = '') { const s = document.createElement('span'); s.className = `ico ${cls}`; s.innerHTML = ICONS[name] || ''; return s; }
const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  card: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  map: svg('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  left: svg('<path d="M15 5 8 12l7 7"/>'),
  right: svg('<path d="m9 5 7 7-7 7"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  flag: svg('<path d="M6 21V4"/><path d="M6 4h11l-3 4 3 4H6"/>'),
  play: svg('<path d="M7 5v14l12-7z" fill="currentColor"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  next: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
};
export function segmented(options, value, onChange, cls = '') {
  const wrap = h('div', { class: `seg ${cls}`, role: 'radiogroup' });
  const render = () => { wrap.replaceChildren(...options.map((o) => h('button', { class: `seg-btn${o.value === value ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': o.value === value ? 'true' : 'false', 'data-value': o.value,
    onClick: () => { value = o.value; render(); onChange(o.value); } }, o.art ? h('span', { class: 'seg-art', html: o.art }) : null, o.badge ? h('span', { class: 'seg-badge' }, o.badge) : null, h('span', { class: 'seg-label' }, o.label), o.sub ? h('small', {}, o.sub) : null))); };
  render(); return wrap;
}
export function toggle(label, value, onChange) {
  const b = h('button', { class: `toggle${value ? ' on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(!!value) }, h('span', { class: 'toggle-label' }, label), h('span', { class: 'toggle-knob' }));
  b.addEventListener('click', () => { value = !value; b.classList.toggle('on', value); b.setAttribute('aria-checked', String(value)); onChange(value); });
  return b;
}
export const fmtVsPar = (d) => (d === 0 ? 'E' : d > 0 ? `+${d}` : `${d}`);
export const LIE_NAMES = { tee: 'Tee', fairway: 'Fairway', fringe: 'Fringe', green: 'Green', rough: 'Rough', deep_rough: 'Deep rough', bunker: 'Bunker',
  gorse: 'Gorse', dune: 'Dunes', beach: 'Beach', water: 'Sea', path: 'Path', oob: 'Out of bounds' };
export const vibrate = (ms) => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
