// localStorage wrapper: key prefix 'gullane.', every access in try/catch, in-memory fallback.
const PREFIX = 'gullane.';
const mem = new Map();
let ok = true;
try { const k = PREFIX + '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); } catch { ok = false; }

export const storage = {
  available: () => ok,
  get(key, def = null) {
    try { const v = ok ? localStorage.getItem(PREFIX + key) : mem.get(key); return v == null ? def : JSON.parse(v); } catch { const v = mem.get(key); try { return v == null ? def : JSON.parse(v); } catch { return def; } }
  },
  set(key, val) {
    const s = JSON.stringify(val); mem.set(key, s);
    try { if (ok) localStorage.setItem(PREFIX + key, s); } catch (e) { console.warn('[storage] write failed', e?.name); }
  },
  remove(key) { mem.delete(key); try { if (ok) localStorage.removeItem(PREFIX + key); } catch { /* ignore */ } },
};

export const DEFAULT_SETTINGS = { swingStyle: 'drag', sound: true, voice: true, quality: 'auto', leftHanded: false, flyover: true, theme: 'railway' };
export const loadSettings = () => ({ ...DEFAULT_SETTINGS, ...(storage.get('settings', {}) || {}) });
export const saveSettings = (s) => storage.set('settings', s);

export function loadRounds() { const r = storage.get('rounds', []); return Array.isArray(r) ? r : []; }
export function saveRound(summary) { const r = loadRounds(); r.unshift(summary); storage.set('rounds', r.slice(0, 200)); }
export const saveInProgress = (snap) => storage.set('inprogress', snap);
export const loadInProgress = () => storage.get('inprogress', null);
export const clearInProgress = () => storage.remove('inprogress');
