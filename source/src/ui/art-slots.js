// Optional painted PNGs in public/art/ that replace the procedural art.
// The file list comes from Vite at build/dev time (import.meta.glob), so nothing is probed over the network and a
// missing PNG never logs a 404. In a production build the PNGs are inlined (data URLs) into the single index.html.
const FOUND = import.meta.glob('../../public/art/*.png', { query: '?url', import: 'default', eager: true });

export function artUrl(name) {
  const key = `../../public/art/${name}.png`;
  if (!FOUND[key]) return null;
  return import.meta.env.DEV ? `./art/${name}.png` : FOUND[key];
}

export const ART_SLOTS = ['title', 'loading', 'menu-setup', 'menu-profile', 'menu-settings',
  'mode-full18', 'mode-front9', 'mode-back9', 'mode-quick3', 'mode-range', 'mode-putting',
  'weather-sunny', 'weather-overcast', 'weather-blustery', 'round-end',
  'caddie-neutral', 'caddie-happy', 'caddie-delighted', 'caddie-thinking', 'caddie-wince', 'caddie-laughing'];

// <img> if the PNG exists, otherwise the procedural SVG string.
export function artOr(name, svg) {
  const u = artUrl(name);
  return u ? `<img class="art-png" src="${u}" alt="" draggable="false">` : svg;
}
