// Single source of truth for the three live-swappable interface themes.
// Every theme keeps its metadata, title artwork slot, browser chrome colour, and canvas gauge styling here;
// all visual CSS tokens live under [data-theme="..."] in src/style.css so one shared DOM layout picks up any theme.
import { artUrl } from './art-slots.js';

export const DEFAULT_THEME = 'railway';
export const THEME_ORDER = ['railway', 'yardage', 'coastal'];

export const THEMES = {
  railway: {
    id: 'railway',
    label: 'Railway Poster',
    sub: '1930s LNER lithograph',
    titleArt: 'title',
    themeColor: '#153f2f',
    swatch: ['#f5ecd6', '#153f2f', '#c43b2b', '#e3a72f'],
    canvas: {
      font: '"Gill Sans", "Trebuchet MS", system-ui, sans-serif',
      uppercase: true,
      barBg: 'rgba(21, 63, 47, 0.94)',
      barBorder: '#f5ecd6',
      barShadow: '#12281e',
      trackBg: 'rgba(245, 236, 214, 0.18)',
      fillStops: ['#79b963', '#e3a72f', '#d97834'],
      overFill: '#c43b2b',
      overZone: 'rgba(196, 59, 43, 0.28)',
      sweetColor: '#79b963',
      markColor: '#f5ecd6',
      pillBg: '#f5ecd6',
      pillBorder: '#153f2f',
      pillText: '#153f2f',
      statBg: '#153f2f',
      statBorder: '#f5ecd6',
      statText: '#f5ecd6',
      cancelBg: '#e3a72f',
      cancelText: '#153f2f',
      overBg: '#c43b2b',
      overBorder: '#f5ecd6',
      overText: '#f5ecd6',
      radius: 5,
      hardShadow: true,
    },
  },
  yardage: {
    id: 'yardage',
    label: 'Yardage Book',
    sub: 'Clubhouse leather & paper',
    titleArt: 'title-yardage',
    themeColor: '#152e23',
    swatch: ['#f6efe0', '#152e23', '#c9a050', '#872c32'],
    canvas: {
      font: 'Georgia, "Palatino Linotype", serif',
      uppercase: false,
      barBg: 'rgba(18, 38, 28, 0.9)',
      barBorder: 'rgba(201, 160, 80, 0.88)',
      barShadow: 'rgba(0, 0, 0, 0.45)',
      trackBg: 'rgba(246, 239, 224, 0.14)',
      fillStops: ['#8bc978', '#e5c579', '#d99a4a'],
      overFill: '#c44b42',
      overZone: 'rgba(196, 75, 66, 0.28)',
      sweetColor: '#8bc978',
      markColor: '#f6efe0',
      pillBg: 'rgba(21, 46, 35, 0.94)',
      pillBorder: '#c9a050',
      pillText: '#f6efe0',
      statBg: 'rgba(21, 46, 35, 0.92)',
      statBorder: 'rgba(201, 160, 80, 0.78)',
      statText: '#ecd292',
      cancelBg: '#c9a050',
      cancelText: '#152e23',
      overBg: 'rgba(135, 44, 50, 0.94)',
      overBorder: '#ecd292',
      overText: '#f6efe0',
      radius: 10,
      hardShadow: false,
    },
  },
  coastal: {
    id: 'coastal',
    label: 'Coastal Minimal',
    sub: 'Airy sea-glass links',
    titleArt: 'title-coastal',
    themeColor: '#162e3a',
    swatch: ['#f4f2ec', '#162e3a', '#2c7a4b', '#ebb834'],
    canvas: {
      font: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      uppercase: false,
      barBg: 'rgba(16, 33, 42, 0.82)',
      barBorder: 'rgba(255, 255, 255, 0.34)',
      barShadow: 'rgba(0, 0, 0, 0.32)',
      trackBg: 'rgba(255, 255, 255, 0.16)',
      fillStops: ['#8be09e', '#f2dd84', '#f2a44b'],
      overFill: '#f06458',
      overZone: 'rgba(240, 100, 88, 0.26)',
      sweetColor: '#7cf29a',
      markColor: '#ffffff',
      pillBg: 'rgba(16, 33, 42, 0.92)',
      pillBorder: '#ebb834',
      pillText: '#ffffff',
      statBg: 'rgba(16, 33, 42, 0.86)',
      statBorder: 'rgba(255, 255, 255, 0.28)',
      statText: '#f5f2eb',
      cancelBg: '#ebb834',
      cancelText: '#162e3a',
      overBg: 'rgba(155, 36, 30, 0.92)',
      overBorder: '#ff9c94',
      overText: '#ffffff',
      radius: 999,
      hardShadow: false,
    },
  },
};

let currentId = DEFAULT_THEME;

export function resolveTheme(id) {
  return THEMES[id] ? id : DEFAULT_THEME;
}

export function getTheme(id) {
  return THEMES[resolveTheme(id)];
}

export function activeTheme() {
  return THEMES[currentId] || THEMES[DEFAULT_THEME];
}

export function titleArtUrl(id = currentId) {
  const t = getTheme(id);
  return artUrl(t.titleArt) || artUrl('title');
}

export function applyTheme(id) {
  const tid = resolveTheme(id);
  currentId = tid;
  const t = THEMES[tid];
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = tid;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.themeColor);
    // Live-swap any mounted title artwork immediately
    const url = titleArtUrl(tid);
    if (url) {
      document.querySelectorAll('.title-art-img').forEach((img) => { img.src = url; });
    }
  }
  return t;
}

// Small illustrated preview card for Settings -> Theme
export function themePreviewArt(id) {
  const t = getTheme(id);
  const url = titleArtUrl(id);
  const [c0, c1, c2, c3] = t.swatch;
  const art = url
    ? `<img class="art-png theme-thumb-img" src="${url}" alt="" draggable="false">`
    : `<svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg"><rect width="160" height="90" fill="${c0}"/><rect y="50" width="160" height="40" fill="${c1}"/><circle cx="122" cy="24" r="10" fill="${c3}"/></svg>`;
  return `<span class="theme-thumb theme-thumb-${t.id}">${art}<span class="theme-swatches"><i style="background:${c0}"></i><i style="background:${c1}"></i><i style="background:${c2}"></i><i style="background:${c3}"></i></span></span>`;
}
