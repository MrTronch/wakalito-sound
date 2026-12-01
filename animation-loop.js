export function createAnimationLoop() {
  let previousAction = null, signature = '', anchor = 0;
  return function apply(action, state, rate) {
    if (!action || !state) { previousAction = null; signature = ''; return false; }
    const duration = action.getClip().duration;
    if (!(duration > 0)) return false;
    const nextSignature = [state.effect, state.version, state.duration].join(':');
    const span = state.duration * rate;
    if (previousAction !== action || signature !== nextSignature) {
      // Preserve the current pose when capturing a stutter slice; retrigger starts at zero.
      anchor = state.effect === 'stutter' ? action.time - state.progress * span : 0;
      previousAction = action; signature = nextSignature;
    }
    action.time = ((anchor + state.progress * span) % duration + duration) % duration;
    action.timeScale = 0;
    return true;
  };
}
