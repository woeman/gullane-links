// Weather: wind model + lighting hints. Wind dir = yaw the wind blows TOWARD (contract), speed m/s.
export const WEATHER = {
  sunny: { label: 'Sunny', blurb: 'Light breeze, bright skies', min: 2, max: 4, gust: 0 },
  overcast: { label: 'Overcast', blurb: 'Grey skies, steady wind', min: 4, max: 7, gust: 0.5 },
  blustery: { label: 'Blustery', blurb: 'Proper links wind, gusting', min: 8, max: 13, gust: 4 },
};
export const LIGHTING = {
  sunny: { sky: [0x4f9fe0, 0xcfe7f7], sun: 3.0, sunColor: 0xfff1d6, hemi: 1.0, fog: 0xcfe2ef, fogNear: 600, fogFar: 2600, cloudSpeed: 4, cloudCover: 0.15, exposure: 1.0 },
  overcast: { sky: [0x8995a0, 0xc6ccd0], sun: 1.0, sunColor: 0xe6e9ec, hemi: 1.25, fog: 0xb9c0c5, fogNear: 250, fogFar: 1500, cloudSpeed: 6, cloudCover: 0.85, exposure: 0.95 },
  blustery: { sky: [0x5f7f9e, 0xb9c8d4], sun: 2.2, sunColor: 0xfff4e6, hemi: 1.1, fog: 0xbccbd6, fogNear: 400, fogFar: 2000, cloudSpeed: 22, cloudCover: 0.55, exposure: 1.0 },
};

export function createWeather(kind = 'sunny', rng = Math.random) {
  const w = WEATHER[kind] || WEATHER.sunny;
  const state = {
    kind, label: w.label, lighting: LIGHTING[kind] || LIGHTING.sunny,
    baseDir: rng() * Math.PI * 2, baseSpeed: w.min + rng() * (w.max - w.min),
    t: 0, gust: 0, gustTarget: 0, dirWobble: 0,
    // Current wind (what the flag shows and what a shot is simulated with).
    get wind() { return { dir: this.baseDir + this.dirWobble, speed: Math.max(0, this.baseSpeed + this.gust) }; },
    // Small shift between holes so every hole feels a bit different.
    newHole() { this.baseDir += (rng() - 0.5) * 0.5; this.baseSpeed = Math.min(w.max, Math.max(w.min, this.baseSpeed + (rng() - 0.5) * 1.5)); },
    update(dt) {
      this.t += dt;
      if (w.gust > 0) {
        if (rng() < dt * 0.25) this.gustTarget = rng() < 0.5 ? 0 : rng() * w.gust;
        this.gust += (this.gustTarget - this.gust) * Math.min(1, dt * 0.8);
        this.dirWobble = Math.sin(this.t * 0.13) * 0.12 * (w.gust / 4);
      }
    },
    toJSON() { return { kind, baseDir: this.baseDir, baseSpeed: this.baseSpeed }; },
  };
  return state;
}
export function restoreWeather(json) { const s = createWeather(json.kind); s.baseDir = json.baseDir; s.baseSpeed = json.baseSpeed; return s; }
export const MPH = 2.23694;
