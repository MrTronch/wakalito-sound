export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const axisValue = (raw, deadZone, invert) => {
  const value = clamp(raw || 0, -1, 1);
  const strength = Math.max(0, Math.abs(value) - deadZone) / (1 - deadZone);
  return Math.sign(value) * strength * (invert ? -1 : 1);
};
export function glideCC(current, target, seconds) {
  if (Math.abs(current - target) < 0.001) return target;
  const timeConstant = target === 0 ? 0.26 : 0.09;
  return target + (current - target) * Math.exp(-seconds / timeConstant);
}
export const midiValue = value => Math.round((value + 1) * 63.5);
export const cameraLimits = Object.freeze({ horizontal: 85, vertical: 55 });
export const orbitStep = (angle, target, seconds) => {
  const next = target + (angle - target) * Math.exp(-seconds / 0.12);
  return Math.abs(next - target) < 0.001 ? target : next;
};
export function orbitOffset(yaw, pitch, radius) {
  const h = yaw * Math.PI / 180;
  const v = pitch * Math.PI / 180;
  return [
    radius * Math.cos(v) * Math.sin(h),
    radius * Math.sin(v),
    radius * Math.cos(v) * Math.cos(h)
  ];
}
export const buttons = {
  0: 'X', 2: 'Cuadrado', 3: 'Triángulo', 1: 'Círculo',
  5: 'R1', 7: 'R2', 4: 'L1', 6: 'L2',
  12: '↑', 15: '→', 13: '↓', 14: '←', 10: 'L3', 11: 'R3',
  '10+14': 'L3 + ←', '10+15': 'L3 + →',
  '9+12': 'OPTIONS + ↑', '9+13': 'OPTIONS + ↓',
  '0+12': 'X + ↑', '0+13': 'X + ↓'
};

export function createButtonReader() {
  const pending = new Map();
  let previous = new Set();
  let active = new Set();
  let consumed = new Set();
  return function read(pressed, now, bindings = Object.keys(buttons)) {
    const next = new Set(active);
    for (const key of active) {
      if (!(!key.startsWith('9+') && key.includes('+') ? key.split('+').every(button => pressed.has(button)) : pressed.has(key))) next.delete(key);
    }
    consumed = new Set([...consumed].filter(key => pressed.has(key)));
    const combos = bindings.filter(key => key.includes('+') && !key.startsWith('9+'));
    const components = new Set(combos.flatMap(key => key.split('+')));
    const combo = combos.find(key => key.split('+').every(button => pressed.has(button)));
    if (combo && ![...next].some(key => key.includes('+'))) {
      next.add(combo);
      for (const key of combo.split('+')) {
        pending.delete(key);
        next.delete(key);
        consumed.add(key);
      }
    }
    const taps = [];
    for (const key of Object.keys(buttons).filter(key => !key.includes('+') || key.startsWith('9+'))) {
      if (consumed.has(key)) continue;
      if (pressed.has(key) && !previous.has(key)) {
        if (components.has(key)) pending.set(key, now + 65);
        else next.add(key);
      }
      if (!pending.has(key)) continue;
      if (!pressed.has(key)) {
        taps.push(key);
        pending.delete(key);
      } else if (now >= pending.get(key)) {
        next.add(key);
        pending.delete(key);
      }
    }
    previous = new Set(pressed);
    const off = [...active].filter(key => !next.has(key));
    const on = [...next].filter(key => !active.has(key));
    active = next;
    return { on, off, taps };
  };
}


export const tempoLimits = Object.freeze({ min: 90, max: 220 });
export const dottedDelay = bpm => 45 / bpm;

export function createTapTempo() {
  let times = [];
  return {
    tap(now) {
      if (times.length && now - times.at(-1) > 2000) times = [];
      times = [...times.slice(-3), now];
      if (times.length < 2 || now <= times[0]) return null;
      const bpm = 60000 * (times.length - 1) / (now - times[0]);
      return Math.round(clamp(bpm, tempoLimits.min, tempoLimits.max) * 10) / 10;
    },
    reset() { times = []; }
  };
}

export function createPerformanceButtons() {
  let previous = new Set();
  let blocked = new Set();
  let optionAction = null;
  let optionsUsed = false;
  return function read(physical, touchpad, learning, jungle) {
    const edges = [...physical].filter(key => !previous.has(key));
    blocked = new Set([...blocked].filter(key => physical.has(key)));
    let learned = null, frameStep = 0, tap = false;
    if (learning) {
      learned = edges.find(key => key !== '9') ?? null;
      if (learned !== null) blocked.add(learned);
    } else tap = edges.includes(touchpad);
    const stop = jungle && previous.has('9') && !physical.has('9') && !optionsUsed;
    if (edges.includes('9')) optionsUsed = false;
    if (optionAction && (!physical.has('9') || !physical.has(optionAction))) optionAction = null;
    if (physical.has('9')) {
      const supported = jungle ? ['4', '5', '12', '13'] : ['12', '13'];
      const next = supported.find(key => edges.includes(key) && key !== touchpad && key !== learned);
      if (next) optionsUsed = true;
      if (next && !optionAction) {
        optionAction = next;
        if (next === '4' || next === '5') frameStep = next === '4' ? -1 : 1;
      }
      for (const key of physical) if (key !== '9') {
        blocked.add(key);
      }
    }
    previous = new Set(physical);
    const pads = new Set([...physical].filter(key => !blocked.has(key) && key !== touchpad));
    if (optionAction === '12' || optionAction === '13') pads.add('9+' + optionAction);
    return { pads, tap, learned, frameStep, stop };
  };
}

export function touchCoordinates(gamepad) {
  const contact = gamepad?.touches?.[0] ?? gamepad?.touchEvents?.[0];
  if (!contact) return null;
  const position = contact.position;
  const x = position?.x ?? position?.[0];
  const y = position?.y ?? position?.[1];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // GamepadTouch position is normalized to [-1, 1].
  return [clamp((x + 1) / 2, 0, 1), clamp((y + 1) / 2, 0, 1)];
}

export function createPadBurst() {
  const presses = [];
  let lastFlash = -Infinity;
  return {
    press(now, count, windowMs, cooldown = 650) {
      while (presses.length && now - presses[0] > windowMs) presses.shift();
      presses.push(now);
      if (presses.length > count) presses.shift();
      if (presses.length < count || now - lastFlash < cooldown) return false;
      lastFlash = now;
      return true;
    },
    reset() { presses.length = 0; }
  };
}

export function createAudioFraming() {
  let current = 1;
  let candidate = 1;
  let stable = 0;
  let cooldown = 0;
  return {
    update(target, seconds) {
      cooldown = Math.max(0, cooldown - seconds);
      if (target !== candidate) {
        candidate = target;
        stable = 0;
      }
      stable += seconds;
      if (stable < (target === 1 ? 0.3 : target === 2 ? 0.027 : 0.065) || cooldown > 0 || target === current) return null;
      current = target;
      cooldown = 0.33;
      return current;
    },
    reset(frame) {
      current = candidate = frame;
      stable = cooldown = 0;
    }
  };
}

export function dualShockTouch(reportId, data) {
  const start = reportId === 0x01 ? 34 : reportId === 0x11 ? 36 : -1;
  if (start < 0 || data.byteLength < start + 8) return null;
  for (const offset of [start, start + 4]) {
    if (data.getUint8(offset) & 0x80) continue;
    const shared = data.getUint8(offset + 2);
    const x = data.getUint8(offset + 1) | ((shared & 15) << 8);
    const y = (shared >> 4) | (data.getUint8(offset + 3) << 4);
    return [clamp(x / 1919, 0, 1), clamp(y / 943, 0, 1)];
  }
  return null;
}

export function dualShockClick(reportId, data) {
  const offset = reportId === 0x01 ? 6 : reportId === 0x11 ? 8 : -1;
  if (offset < 0 || data.byteLength < offset + 36) return null;
  return Boolean(data.getUint8(offset) & 2);
}

export const junglePerformanceCombos = ['3+13', '3+12', '0+1', '0+2', '10+11'];
export function junglePerformance(pressed, stickY = 0) {
  if (pressed.has('9')) return { speed: 1, pitch: 0, stutter: false, retrigger: false, reverse: false };
  const slow = pressed.has('3') && pressed.has('13');
  const fast = pressed.has('3') && pressed.has('12');
  const stutter = pressed.has('0') && pressed.has('1');
  const stutterBeats = stickY < -.72 ? .125 : stickY < -.25 ? .25 : stickY > .35 ? 1 : .5;
  const retriggerBeats = stutterBeats;
  return { speed: 1, pitch: slow === fast ? 0 : slow ? -7 : 7, stutter, stutterBeats, retriggerBeats,
    retrigger: !stutter && pressed.has('0') && pressed.has('2'), reverse: pressed.has('10') && pressed.has('11') };
}
