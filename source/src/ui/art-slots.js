// Optional painted pictures (WebP or PNG) in public/art/ that replace the procedural art.
// The file list comes from Vite at build/dev time (import.meta.glob), so nothing is probed over the network and a
// missing file never logs a 404. In a production build the pictures are inlined (data URLs) into the single index.html,
// so WebP is worth it: about a tenth of the size of a PNG with no difference you can see. If both exist, the PNG wins.
const FOUND = import.meta.glob('../../public/art/*.{webp,png}', { query: '?url', import: 'default', eager: true });

export function artUrl(name) {
  const ext = ['png', 'webp'].find((e) => FOUND[`../../public/art/${name}.${e}`]);
  if (!ext) return null;
  return import.meta.env.DEV ? `./art/${name}.${ext}` : FOUND[`../../public/art/${name}.${ext}`];
}

export const ART_SLOTS = ['title', 'loading', 'menu-setup', 'menu-profile', 'menu-settings',
  'mode-full18', 'mode-front9', 'mode-back9', 'mode-quick3', 'mode-range', 'mode-putting',
  'weather-sunny', 'weather-overcast', 'weather-blustery', 'round-end',
  'caddie-neutral', 'caddie-happy', 'caddie-delighted', 'caddie-thinking', 'caddie-wince', 'caddie-laughing'];

// <img> if the picture exists, otherwise the procedural SVG string.
export function artOr(name, svg) {
  const u = artUrl(name);
  return u ? `<img class="art-png" src="${u}" alt="" draggable="false">` : svg;
}
