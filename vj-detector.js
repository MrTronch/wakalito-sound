const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const bands = {
  bass: { min: 35, max: 220, release: .18 },
  high: { min: 2500, max: 14000, release: .1 },
  kick: { min: 35, max: 150, release: .16, transient: true, cooldown: .15 },
  snare: { min: 180, max: 4500, release: .13, transient: true, cooldown: .11 },
  hat: { min: 6000, max: 16000, release: .075, transient: true, cooldown: .065 }
};
export function createBandDetector() {
  const settings = Object.fromEntries(Object.keys(bands).map(key => [key, { threshold: 35, weight: 1 }]));
  let states = {};
  function reset() { states = Object.fromEntries(Object.keys(bands).map(key => [key, { fast: 0, slow: 0, envelope: 0, cooldown: 0, open: false }])); }
  reset();
  function setThreshold(key, value) { if (settings[key] && Number.isFinite(value)) settings[key].threshold = clamp(value, 1, 100); }
  function setWeight(key, value) { if (settings[key] && Number.isFinite(value)) settings[key].weight = clamp(value, 0, 3); }
  function read(spectrum, hzPerBin, seconds) {
    const dt = clamp(seconds, .001, .1), levels = {}, values = {}, onsets = {};
    for (const [key, band] of Object.entries(bands)) {
      let power = 0, count = 0;
      const first = Math.max(1, Math.ceil(band.min / hzPerBin));
      const last = Math.min(spectrum.length - 1, Math.floor(band.max / hzPerBin));
      for (let bin = first; bin <= last; bin++) {
        const db = spectrum[bin];
        power += Number.isFinite(db) ? 10 ** (db / 10) : 0;
        count++;
      }
      const db = 10 * Math.log10(Math.max(1e-12, power / Math.max(1, count)));
      // A calibrated -72 to -12 dB range makes the slider consistent across channels.
      const energy = clamp((db + 72) / 60);
      levels[key] = energy;
      const state = states[key], setting = settings[key];
      const previousFast = state.fast;
      state.fast += (energy - state.fast) * (1 - Math.exp(-dt / .012));
      const floor = .03 + setting.threshold / 100 * .72;
      state.cooldown = Math.max(0, state.cooldown - dt);
      const novelty = Math.max(0, state.fast - state.slow);
      let target = 0;
      if (band.transient) {
        const contrast = .018 + setting.threshold / 100 * .19;
        onsets[key] = state.cooldown === 0 && state.fast > floor && novelty > contrast && state.fast > previousFast + .002;
        if (onsets[key]) {
          state.cooldown = band.cooldown;
          target = clamp((state.fast - floor) / Math.max(.1, 1 - floor) + novelty * 1.6);
        }
      } else {
        state.open = state.open ? state.fast > floor - .035 : state.fast > floor;
        target = state.open ? clamp((state.fast - (floor - .035)) / (1 - (floor - .035))) : 0;
        onsets[key] = false;
      }
      state.slow += (state.fast - state.slow) * (1 - Math.exp(-dt / .24));
      state.envelope = Math.max(target, state.envelope * Math.exp(-dt / band.release));
      values[key] = clamp(state.envelope * setting.weight);
      if (setting.weight === 0) onsets[key] = false;
    }
    return { values, levels, onsets };
  }
  return { read, reset, setThreshold, setWeight };
}
