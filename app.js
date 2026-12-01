import { createChopWave } from './chop-wave.js?v=wave-66';
import { updateControllerGuide } from './controller-guide.js?v=modulation-88';
import {
  axisValue, midiValue, glideCC, orbitStep, clamp, cameraLimits, buttons, createButtonReader,
  createPerformanceButtons, junglePerformance, junglePerformanceCombos, createTapTempo, tempoLimits, createPadBurst, touchCoordinates, createAudioFraming, dualShockTouch, dualShockClick
} from './controls.js?v=modulation-88';
import { createJungleAudio, effectValues } from './jungle-audio.js?v=av-89';
import { bankTempo, samples, sourceName, hits, defaultHit } from './jungle-bank.js?v=percussion-67';

import { createVJAudio } from './vj-audio.js?v=mobile-76';
import { createRunner, runnerFall, createUfoEncounter, hitSpeed, hitDuration, damageSpeed, boulderDamagePhase } from './runner.js?v=chase-54';

const $ = id => document.getElementById(id);
const initialTempo = bankTempo;
const xyMinTempo = tempoLimits.min;
const morphs = ['bighead', 'horns', 'bignose', 'lil head', 'wow 1', 'wow 2'];
const clips = ['roll', 'swim', 'dance', 'running final', 'damage', 'mutant idle', 'jump', 'hit', 'idle', 'fall'];
const names = [...morphs, ...clips];
const oldMappings = ['0', '2', '3', '1', '5', '7', '4', '6', '12', '15', '13', '14', '10', '11', '10+14', '10+15'];
const mappings = ['0', '2', '3', '1', '10', '11', '4', '6', '12', '15', '13', '14', '5', '7', '0+12', '0+13'];
const isHit = pad => morphs.includes(pad.name);
const defaultChop = name => Math.max(0, names.indexOf(name) - morphs.length);
const soundName = pad => isHit(pad) ? hits[pad.hit] : samples[pad.chop];
const morphEnvelope = { hold: 180, decay: 220 };
const morphPeaks = { bighead: 4, horns: 2, bignose: 1.25, 'lil head': 1.5, 'wow 1': 0.45, 'wow 2': 0.45 };
const maxMorphWeight = name => morphPeaks[name] ?? 2;
const preset = () => ({
  pads: names.map((name, index) => ({
    name, key: mappings[index], note: 60 + index, hit: defaultHit(name), chop: defaultChop(name),
    attack: name === 'bighead' ? 15 : 25, peak: maxMorphWeight(name), ...morphEnvelope
  })),
  axes: Array.from({ length: 4 }, (_, index) => ({ cc: 20 + index, deadZone: 0.14, invert: false })),
  morphCC: {},
  camera: { horizontal: 65, vertical: 34, fisheye: 48, reaction: 35 },
  clipSpeed: 1.65,
  wireGlow: 20,
  renderScale: 100,
  jungleInput: 'gamepad',
  midiInput: 'gamepad',
  mobileEffects: [0, 0, 0, 0],
  jungleMidiCC: [20, 21, 22, 23],
  jungleMidiExtraCC: [24, 25, 26],
  vjMorphSensitivity: 100,
  vjThresholds: { bass: 35, high: 35, kick: 35, snare: 35, hat: 35 },
  vjWeights: { bass: 100, high: 100, kick: 100, snare: 100, hat: 100 },
  leftMidi: true,
  touchpad: '17',
  touchCC: [24, 25],
  volume: 75,
  strobe: true,
  audioCamera: true,
  rhythmVideos: true,
  strobeCount: 4,
  strobeWindow: 600,
  jungleVersion: 13
});
let config = preset();
try {
  const stored = JSON.parse(localStorage.getItem('wakalito-midi-v1'));
  if (stored?.pads?.length === 16 && stored?.axes?.length === 4) {
    config = { ...config, ...stored, camera: { ...config.camera, ...stored.camera } };
    if ((stored.jungleVersion ?? 0) < 3 && config.clipSpeed === 1.15) config.clipSpeed = 1.5;
    if ((stored.jungleVersion ?? 0) < 5 &&
        (config.camera.fisheye === 65 || ((stored.jungleVersion ?? 0) < 4 && config.camera.fisheye === 20))) {
      config.camera.fisheye = 32;
    }
    if ((stored.jungleVersion ?? 0) < 10) {
      if (config.camera.horizontal === 45) config.camera.horizontal = 65;
      if (config.camera.vertical === 20) config.camera.vertical = 34;
      if (config.camera.fisheye === 32) config.camera.fisheye = 48;
    }
    if ((stored.jungleVersion ?? 0) < 12 && config.clipSpeed === 1.5) config.clipSpeed = 1.65;
    config.jungleVersion = 13;
    config.pads = stored.pads.map((pad, index) => {
      const updated = { peak: maxMorphWeight(pad.name), ...morphEnvelope, hit: defaultHit(pad.name), chop: defaultChop(pad.name), ...pad };
      if (!hits[updated.hit]) updated.hit = 0;
      if (!samples[updated.chop]) updated.chop = defaultChop(pad.name);
      if ((stored.jungleVersion ?? 0) < 2 && pad.key === oldMappings[index]) updated.key = mappings[index];
      if (!stored.jungleVersion && pad.name === 'bighead' && pad.attack === 25) updated.attack = 15;
      if ((stored.jungleVersion ?? 0) < 9) {
        if (isHit(pad)) Object.assign(updated, morphEnvelope, { peak: maxMorphWeight(pad.name) });
        if (pad.name === 'idle' || pad.name === 'damage') {
          updated.name = pad.name === 'idle' ? 'damage' : 'idle';
          if (pad.chop === undefined) updated.chop = defaultChop(updated.name);
        }
      }
      if ((stored.jungleVersion ?? 0) < 10) {
        if (updated.chop === 8 && updated.key === '9+12') updated.key = '0+12';
        if (updated.chop === 9 && updated.key === '9+13') updated.key = '0+13';
      }
      if ((stored.jungleVersion ?? 0) < 11 &&
          ['wow 1', 'wow 2'].includes(updated.name) && updated.peak === 1.5) {
        updated.peak = maxMorphWeight(updated.name);
      }
      if ((stored.jungleVersion ?? 0) < 13 && isHit(updated) && updated.hit === 0) updated.hit = defaultHit(updated.name);
      if (isHit(updated)) updated.peak = clamp(updated.peak, 0, maxMorphWeight(updated.name));
      return updated;
    });
    for (const axis of Object.keys(cameraLimits)) {
      const value = config.camera[axis];
      config.camera[axis] = Number.isFinite(value) ? clamp(value, 0, cameraLimits[axis]) : preset().camera[axis];
    }
  }
} catch { /* Settings can be unavailable in private browsing. */ }
const save = () => {
  try { localStorage.setItem('wakalito-midi-v1', JSON.stringify(config)); } catch { /* Use in-memory settings. */ }
};
const stage = $('viewport').parentElement;
const mobileLayout = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
let mobileOrbitX = 0, mobileOrbitY = 0, mobileOrbitUntil = 0;
let mobileGesture = null;
stage.addEventListener('pointerdown', event => {
  if (!mobileLayout.matches || mode !== 'jungle' || event.target.closest('button, input, label, .mobile-faders, [role=slider]')) return;
  mobileGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, orbitX: mobileOrbitX, orbitY: mobileOrbitY };
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', event => {
  if (!mobileGesture || event.pointerId !== mobileGesture.id) return;
  mobileOrbitX = clamp(mobileGesture.orbitX + (event.clientX - mobileGesture.x) / Math.max(1, stage.clientWidth) * 2, -1, 1);
  mobileOrbitY = clamp(mobileGesture.orbitY + (event.clientY - mobileGesture.y) / Math.max(1, stage.clientHeight) * 2, -1, 1);
  mobileOrbitUntil = performance.now() + 1800;
});
const finishMobileGesture = event => {
  if (mobileGesture?.id === event.pointerId) mobileGesture = null;
};
stage.addEventListener('pointerup', finishMobileGesture);
stage.addEventListener('pointercancel', finishMobileGesture);
stage.addEventListener('lostpointercapture', finishMobileGesture);
config.mobileEffects = Array.from({ length: 4 }, (_, index) => Number.isFinite(config.mobileEffects?.[index]) ? clamp(config.mobileEffects[index], 0, 1) : 0);
for (let index = 0; index < 4; index++) {
  const slider = $('mobile-fx-' + index), output = $('mobile-fx-' + index + '-value');
  slider.value = Math.round(config.mobileEffects[index] * 100);
  output.textContent = slider.value;
  slider.oninput = () => {
    config.mobileEffects[index] = slider.valueAsNumber / 100;
    output.textContent = slider.value;
    save();
  };
}
$('mobile-pause').onclick = async () => {
  try {
    if (!jungle.getBank()) await activateAudio();
    else await jungle.togglePause();
  } catch (error) { $('audio-status').textContent = 'No se pudo cambiar la pausa · ' + error.message; }
};
function applyMobileLayout() {
  document.documentElement.classList.toggle('mobile-jungle', mobileLayout.matches);
  $('mode').parentElement.hidden = mobileLayout.matches;
  for (const option of $('mode').options) option.disabled = mobileLayout.matches && option.value !== 'jungle';
  if (mobileLayout.matches && mode !== 'jungle') {
    $('mode').value = 'jungle';
    $('mode').onchange?.({ target: $('mode') });
  }
  if ($('mode').onchange) { updatePerformanceInput(); refreshPads(); }
}
mobileLayout.addEventListener('change', applyMobileLayout);

const fullscreenButton = $('fullscreen');
function refreshFullscreen() {
  const expanded = document.fullscreenElement === stage || stage.classList.contains('is-expanded');
  const label = expanded ? 'Salir de pantalla completa' : 'Pantalla completa';
  fullscreenButton.setAttribute('aria-label', label);
  fullscreenButton.title = label;
  fullscreenButton.setAttribute('aria-pressed', String(expanded));
}
function expandInPage(expanded) {
  stage.classList.toggle('is-expanded', expanded);
  document.documentElement.classList.toggle('stage-expanded', expanded);
  refreshFullscreen();
}
fullscreenButton.onclick = async () => {
  if (document.fullscreenElement === stage) {
    await document.exitFullscreen();
  } else if (stage.classList.contains('is-expanded')) {
    expandInPage(false);
  } else {
    try {
      if (!stage.requestFullscreen) throw new Error('Sin pantalla completa nativa');
      await stage.requestFullscreen();
    } catch {
      expandInPage(true);
    }
  }
};
document.addEventListener('fullscreenchange', refreshFullscreen);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && stage.classList.contains('is-expanded')) expandInPage(false);
});

const burst = createPadBurst();
let lastStrobe = -Infinity;

function stopStrobe() {
  stage.classList.remove('strobe-sequence', 'fall-video-flash');
  delete stage.dataset.fallVariant;
  if (stage.classList.contains('video-flash')) {
    stage.classList.remove('video-flash');
    commitBackground(-1);
  }
  burst.reset();
}

stage.addEventListener('animationend', event => {
  if (event.target === stage && event.animationName === 'pad-strobe') stopStrobe();
});

function flashBackground(now, saturated = false, falling = false) {
  if (!config.strobe || stage.classList.contains('strobe-sequence') || now - lastStrobe < (mode === 'jungle' ? 650 : 1350)) return false;
  if (!saturated && !burst.press(now, config.strobeCount, config.strobeWindow, 0)) return false;
  lastStrobe = now;
  if (config.rhythmVideos && backgroundClips.length && !document.hidden) {
    flashClip = (flashClip + 1) % backgroundClips.length;
    commitBackground(flashClip);
    stage.classList.add('video-flash');
    stage.classList.toggle('fall-video-flash', falling);
  }
  stage.classList.add('strobe-sequence');
  return true;
}

const padUsesButton = key => config.pads.some(pad => pad.key.split('+').includes(key));
if (padUsesButton(config.touchpad)) {
  config.touchpad = '17';
  save();
}

const pendingVisuals = new Map();
let avatar;
let currentClip = 'idle';
let octave = 0;
let midi;
let output;
let selectedOutput;
let outputState = '';
let input;
const active = new Map();
const playingNotes = new Map();
const ccCache = new Map();
const stickCC = [0, 0, 0, 0];
let touchTarget = null;
let touchCC = null;
const envelopes = new Map();
const ccWeights = new Map();
let padElements = [];
let editorRows = [];
let lastPad = null;
let lastPadActivity = performance.now();
let inactiveRig = false;
let padBindings = config.pads.map(pad => pad.key);
let axisOutputs = [];
let mode = 'jungle';
let startupChop = true;
let pendingPad = null;
let bitcrusherAmount = 0;
let frame = 1;
let manualFrameUntil = 0;
const audioFraming = createAudioFraming();
let tempo = initialTempo;
let touchClickSeen = false;
let touchPositionSeen = false;
let lastTouch = null;
let hidDevice;
let hidTouch = null;
let hidPressed = null;
let hidClickPending = false;
let learningTouchpad = false;
let reportedButtons = 0;
let physical = new Set();
let blockedOnModeChange = new Set();
const frameYaw = [-28, 0, 28];
const frameButtons = [...document.querySelectorAll('[data-frame]')];
const tapTempo = createTapTempo();
const backgroundClips = [...document.querySelectorAll('.rhythm-backgrounds video')];
let playingBackground = -1;
let flashClip = -1;
let videoBlur = 0;
let lastVideoBlur = 0;

function commitBackground(next) {
  if (next === playingBackground) return;
  const previous = backgroundClips[playingBackground];
  previous?.classList.remove('is-playing');
  previous?.pause();
  playingBackground = next;
  const video = backgroundClips[next];
  if (video) {
    video.classList.add('is-playing');
    video.play().catch(() => video.classList.remove('is-playing'));
  }
}

const chopWave = createChopWave();
const jungle = createJungleAudio((running, message, ready) => {
  $('activate-audio').textContent = running ? 'Audio activo' : 'Activar audio';
  $('audio-status').textContent = message;
  if (running && ready && mode === 'jungle') {
    if (pendingPad) {
      const pad = pendingPad;
      pendingPad = null;
      if (isHit(pad)) jungle.playHit(pad.hit);
      else jungle.playChop(pad.chop, pad.name);
    } else if (startupChop) {
      startupChop = false;
      jungle.playChop(defaultChop('dance'), 'dance');
    }
  }
}, (index, beats, animation) => {
  chopWave.playing(index);
  $('stop-chop').disabled = index === null;
  $('queued-chop').textContent = '';
  if (animation && mode === 'jungle' && !inactiveRig) clip(animation);
  $('active-chop').textContent = index === null ? 'Sin chop activo' :
    samples[index].replace(/ · \d+T$/, '') + ' · ' + beats + 'T';
}, (index, beats) => {
  chopWave.waiting(index);
  $('queued-chop').textContent = 'En espera · ' + samples[index].replace(/ · \d+T$/, '') + ' · ' + beats + 'T';
});

function selectFrame(index, automatic = false) {
  frame = (index + frameYaw.length) % frameYaw.length;
  if (!automatic) {
    manualFrameUntil = performance.now() + 1800;
    audioFraming.reset(frame);
  }
  frameButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === frame)));
}
frameButtons.forEach((button, i) => { button.onclick = () => selectFrame(i); });

function setTempo(value) {
  tempo = clamp(value, tempoLimits.min, tempoLimits.max);
  $('tempo').value = tempo;
  $('mobile-tempo').setAttribute('aria-valuenow', String(Math.round(tempo)));
  $('mobile-tempo-value').textContent = Math.round(tempo);
  $('mobile-tempo').style.setProperty('--knob-angle', (-135 + (tempo - tempoLimits.min) / (tempoLimits.max - tempoLimits.min) * 270) + 'deg');
  updateTempoPad();
  jungle.setTempo(tempo);
}

let tempoGesture = null;
const tempoKnob = $('mobile-tempo');
tempoKnob.onpointerdown = event => {
  event.preventDefault();
  tempoGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, tempo };
  tempoKnob.setPointerCapture(event.pointerId);
};
tempoKnob.onpointermove = event => {
  if (tempoGesture?.id !== event.pointerId) return;
  setTempo(Math.round(tempoGesture.tempo + (event.clientX - tempoGesture.x - event.clientY + tempoGesture.y) * .6));
};
tempoKnob.onpointerup = tempoKnob.onpointercancel = tempoKnob.onlostpointercapture = () => { tempoGesture = null; };
tempoKnob.onkeydown = event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const delta = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
  if (delta !== undefined || event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    setTempo(event.key === 'Home' ? tempoLimits.min : event.key === 'End' ? tempoLimits.max : tempo + delta);
  }
};
$('crusher-amount').oninput = event => { bitcrusherAmount = event.target.valueAsNumber / 100; updateTempoPad(); };
$('mobile-crusher').oninput = event => { bitcrusherAmount = event.target.valueAsNumber / 100; updateTempoPad(); };
const tempoPad = $('xy-pad');
const touchCCInputs = [$('touch-cc-x'), $('touch-cc-y')];
touchCCInputs.forEach((input, index) => {
  input.value = config.touchCC[index];
  input.onchange = () => {
    config.touchCC[index] = clamp(Math.round(Number(input.value)), 0, 127);
    input.value = config.touchCC[index];
    ccCache.delete(index + 4);
    save();
  };
});
function updateTempoPad() {
  if (mode === 'midi') {
    const [x, y] = touchTarget ?? [0, 0];
    tempoPad.style.setProperty('--xy-x', 100 * x + '%');
    tempoPad.style.setProperty('--xy-y', 100 * (1 - y) + '%');
    tempoPad.setAttribute('aria-valuenow', String(Math.round(x * 127)));
    tempoPad.setAttribute('aria-valuetext', 'X ' + Math.round(x * 127) + ', Y ' + Math.round(y * 127));
    $('touch-cc-values').textContent = Math.round(x * 127) + ' / ' + Math.round(y * 127);
    return;
  }
  const position = clamp((tempo - xyMinTempo) / (tempoLimits.max - xyMinTempo), 0, 1);
  tempoPad.style.setProperty('--xy-x', 100 * position + '%');
  tempoPad.setAttribute('aria-valuenow', String(clamp(tempo, xyMinTempo, tempoLimits.max)));
  tempoPad.setAttribute('aria-valuetext', tempo + ' BPM');
  tempoPad.style.setProperty('--xy-y', 100 * (1 - bitcrusherAmount) + '%');
  $('pad-crusher').textContent = Math.round(bitcrusherAmount * 100) + ' %';
  $('crusher-amount').value = Math.round(bitcrusherAmount * 100);
  $('crusher-amount-value').textContent = Math.round(bitcrusherAmount * 100) + ' %';
  $('mobile-crusher').value = Math.round(bitcrusherAmount * 100);
  $('mobile-crusher-value').textContent = Math.round(bitcrusherAmount * 100);
}

function performPadPosition(x, y) {
  tapTempo.reset();
  if (mode === 'midi') {
    touchTarget = [x, 1 - y];
    updateTempoPad();
    return;
  }
  bitcrusherAmount = 1 - y;
  setTempo(Math.round(xyMinTempo + (tempoLimits.max - xyMinTempo) * x));
}

function moveTempoPad(event) {
  const box = tempoPad.getBoundingClientRect();
  performPadPosition(clamp((event.clientX - box.left) / box.width, 0, 1),
    clamp((event.clientY - box.top) / box.height, 0, 1));
}
tempoPad.onpointerdown = event => {
  if (event.button !== 0) return;
  tempoPad.setPointerCapture(event.pointerId);
  moveTempoPad(event);
};
tempoPad.onpointermove = event => {
  if (tempoPad.hasPointerCapture(event.pointerId)) moveTempoPad(event);
};
tempoPad.onkeydown = event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  tapTempo.reset();
  if (mode === 'midi') {
    const [x, y] = touchTarget ?? [0, 0];
    const dx = event.key === 'ArrowLeft' ? -0.05 : event.key === 'ArrowRight' ? 0.05 : 0;
    const dy = event.key === 'ArrowDown' ? -0.05 : event.key === 'ArrowUp' ? 0.05 : 0;
    performPadPosition(clamp(x + dx, 0, 1), 1 - clamp(y + dy, 0, 1));
    return;
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    bitcrusherAmount = clamp(bitcrusherAmount + (event.key === 'ArrowUp' ? 0.05 : -0.05), 0, 1);
    updateTempoPad();
  } else setTempo(tempo + (event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1));
};
function stopChops() {
  pendingPad = null;
  startupChop = false;
  jungle.stop();
}
$('stop-chop').onclick = stopChops;

function tap(now) {
  const result = tapTempo.tap(now);
  if (result !== null) setTempo(result);
}

let spinStarted = -Infinity;
const jungleSpinDuration = 540;
const vjSpinDuration = 3000;

function startCameraSpin(now) {
  if (now - spinStarted >= (mode === 'vj' ? vjSpinDuration : jungleSpinDuration)) spinStarted = now;
}

function handleTouchpadClick(now) {
  if (!touchClickSeen) {
    touchClickSeen = true;
    showTouchpad();
  }
  if (mode === 'jungle') startCameraSpin(now);
  else if (!touchPositionSeen) tap(now);
}

function showTouchpad() {
  $('learn-touchpad').setAttribute('aria-pressed', String(learningTouchpad));
  $('touchpad-status').textContent = learningTouchpad
    ? 'Pulsa el touchpad físico para detectar su botón'
    : reportedButtons && Number(config.touchpad) >= reportedButtons
      ? 'El mando no expone ese botón · usa Tap o reasigna'
      : 'Botón ' + config.touchpad;
  $('touch-click').textContent = touchClickSeen ? 'Clic detectado' : 'Clic sin verificar';
  $('touch-position').textContent = touchPositionSeen ? 'Coordenadas detectadas' : 'Coordenadas sin detectar';
}

const hid = navigator.hid;
const hidButton = $('connect-touchpad');
const hidStatus = $('touch-hid');
function readHidTouch(event) {
  const pressed = dualShockClick(event.reportId, event.data);
  if (pressed === null) return;
  hidTouch = dualShockTouch(event.reportId, event.data);
  if (pressed && !hidPressed && !document.hidden) {
    hidClickPending = true;
  }
  hidPressed = pressed;
}
if (!hid) {
  hidButton.disabled = true;
  hidStatus.textContent = 'WebHID no disponible en este navegador';
} else {
  hid.addEventListener('disconnect', event => {
    if (event.device !== hidDevice) return;
    hidDevice.removeEventListener('inputreport', readHidTouch);
    hidDevice = null;
    hidTouch = hidPressed = null;
    hidClickPending = false;
    touchPositionSeen = false;
    showTouchpad();
    hidButton.disabled = false;
    hidStatus.textContent = 'Touchpad desconectado';
  });
  hidButton.onclick = async () => {
    hidButton.disabled = true;
    try {
      const filters = [0x05c4, 0x09cc, 0x0ba0].map(productId => ({ vendorId: 0x054c, productId }));
      const [device] = await hid.requestDevice({ filters });
      if (!device) return;
      if (!device.opened) await device.open();
      hidDevice = device;
      device.addEventListener('inputreport', readHidTouch);
      hidStatus.textContent = 'DualShock conectado · desliza el dedo';
    } catch (error) {
      hidStatus.textContent = 'No se pudo abrir el touchpad · ' + error.message;
    } finally {
      hidButton.disabled = Boolean(hidDevice);
    }
  };
}

function showEffects(effects) {
  const values = {
    'fx-filter': effects.filter + ' Hz',
    'fx-delay': Math.round(effects.delay * 100) + ' %',
    'fx-feedback': Math.round(effects.feedback * 100) + ' %',
    'fx-reverb': Math.round(effects.reverb * 100) + ' %'
  };
  for (const [id, value] of Object.entries(values)) {
    const output = $(id);
    if (output.textContent !== value) output.textContent = value;
  }
}

async function activateAudio(file) {
  try {
    await jungle.activate(file);
  } catch (error) {
    $('audio-status').textContent = 'Audio no disponible · ' + error.message;
  }
}
$('activate-audio').onclick = () => activateAudio();
$('bank-file').onchange = event => {
  const file = event.target.files[0];
  if (file) activateAudio(file);
};
$('tap').onclick = () => tap(performance.now());
$('tempo').onchange = event => {
  tapTempo.reset();
  setTempo(Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : tempo);
};
$('learn-touchpad').onclick = () => {
  learningTouchpad = !learningTouchpad;
  showTouchpad();
};

const channel = 1;
const velocity = 110;
const minimumNoteMs = 30;
const status = command => command | (channel - 1);

function logOutput(listId, message, limit) {
  const list = $(listId);
  const row = document.createElement('li');
  row.textContent = message;
  list.prepend(row);
  while (list.childElementCount > limit) list.lastElementChild.remove();
}

function emitControl(index, cc, value, source) {
  if (ccCache.get(index) === value) return;
  ccCache.set(index, value);
  send([status(0xb0), cc, value], source);
}

function send(data, source) {
  const [byte, code, value] = data;
  const command = byte & 0xf0;
  const isCC = command === 0xb0;
  const kind = isCC ? 'CC' : command === 0x90 && value > 0 ? 'Note On' : 'Note Off';
  const detail = isCC ? `CC ${code} · valor ${value}` : `nota ${code} · vel. ${value}`;
  const port = output ?? selectedOutput;
  const message = `${kind} · ${port?.name || 'Sin salida'} · canal ${(byte & 0xf) + 1} · ${detail} · ${source}`;
  try {
    if (output?.state !== 'connected') {
      if (!midi) return false;
      throw new Error(port ? 'Puerto de salida no disponible' : 'Selecciona un puerto de salida');
    }
    output.send(data);
  } catch (error) {
    logOutput('midi-errors', `${message} · ${error.message}`, 6);
    $('midi-error-summary').hidden = false;
    return false;
  }
  logOutput(isCC ? 'midi-cc' : 'midi-notes', message, isCC ? 6 : 16);
  return true;
}

function finishNote(note, playing) {
  clearTimeout(playing.timer);
  playingNotes.delete(note);
  send([status(0x80), note, 0], playing.source);
}

function startNote(note, source) {
  let playing = playingNotes.get(note);
  if (playing?.count === 0) {
    finishNote(note, playing);
    playing = null;
  }
  if (!send([status(0x90), note, velocity], source)) return null;
  playingNotes.set(note, { count: (playing?.count ?? 0) + 1, started: performance.now(), source });
  return note;
}

function stopNote(note, source) {
  const playing = playingNotes.get(note);
  if (!playing || --playing.count > 0) return;
  playing.source = source;
  const remaining = minimumNoteMs - (performance.now() - playing.started);
  if (remaining > 0) playing.timer = setTimeout(() => finishNote(note, playing), remaining);
  else finishNote(note, playing);
}

function flushNotes() {
  for (const [note, playing] of playingNotes) finishNote(note, playing);
}

function updateTestButton() {
  $('test-note').disabled = mode !== 'midi' || !output || active.has('test:60');
}

$('test-note').onclick = () => {
  if (mode !== 'midi' || !output || active.has('test:60')) return;
  const source = 'Prueba';
  const note = startNote(60, source);
  if (note === null) return;
  active.set('test:60', { note, source });
  updateTestButton();
  setTimeout(() => end('test:60'), 200);
};
function performanceInput() { if (mobileLayout.matches) return 'gamepad'; return mode === 'midi' ? (config.midiInput ?? 'gamepad') : config.jungleInput; }
const noteFor = pad => pad.note + 12 * octave;
function changeOctave(delta) {
  const next = octave + delta;
  if (config.pads.some(pad => pad.note + 12 * next < 0 || pad.note + 12 * next > 127)) return;
  octave = next;
  refreshPads();
}
$('down').onclick = () => changeOctave(-1);
$('up').onclick = () => changeOctave(1);

function weight(name, now) {
  const envelope = envelopes.get(name);
  const base = ccWeights.get(name) ?? 0;
  if (!envelope) return base;
  const elapsed = now - envelope.start;
  if (elapsed < envelope.attack) return envelope.from + (envelope.peak - envelope.from) * elapsed / envelope.attack;
  const releaseAt = envelope.attack + envelope.hold;
  if (elapsed < releaseAt) return envelope.peak;
  const progress = (elapsed - releaseAt) / envelope.decay;
  if (progress >= 1) {
    envelopes.delete(name);
    return base;
  }
  return envelope.peak + (base - envelope.peak) * progress;
}
function clip(name, restart = false) {
  currentClip = name;
  avatar?.play(name, restart);
}
function trigger(pad, now) {
  if (morphs.includes(pad.name)) {
    envelopes.set(pad.name, {
      start: now, from: weight(pad.name, now), peak: pad.peak,
      attack: pad.attack, hold: pad.hold, decay: pad.decay
    });
  } else {
    clip(pad.name);
  }
}
function highlight(index) {
  const playing = [...active.values()].some(hold => hold.index === index) ||
    (pendingVisuals.get(index) ?? 0) > performance.now();
  padElements[index]?.classList.toggle('active', playing);
  editorRows[index]?.classList.toggle('active', playing);
  editorRows[index]?.classList.toggle('last-pad', index === lastPad);
}
function begin(token, index, source) {
  const pad = config.pads[index];
  const now = performance.now();
  lastPadActivity = now;
  inactiveRig = false;
  const localChop = source && mode === 'jungle' && !isHit(pad);
  if (!localChop) trigger(pad, now);
  pendingVisuals.set(index, now + 105);
  if (!active.has(token)) {
    if (source) flashBackground(now);
    if (source && mode === 'jungle') {
      const impact = $('jungle-impact');
      impact.getAnimations().forEach(animation => animation.cancel());
      impact.animate([{ opacity: .3, transform: 'scale(.98)' }, { opacity: 0, transform: 'scale(1.02)' }], { duration: isHit(pad) ? 180 : 280, easing: 'ease-out' });
    }
    if (source && mode === 'jungle') {
      startupChop = false;
      const played = isHit(pad) ? jungle.playHit(pad.hit) : jungle.playChop(pad.chop, pad.name);
      if (!played) {
        if (localChop) trigger(pad, now);
        pendingPad = pad;
        activateAudio();
      }
    }
    if (source) {
      const previous = lastPad;
      lastPad = index;
      if (previous !== null && previous !== index) highlight(previous);
      const row = editorRows[index];
      const editor = $('editor');
      if (source.startsWith('Mando') && editor.parentElement.open &&
          !editor.contains(document.activeElement) && row) {
        const box = row.getBoundingClientRect();
        if (box.top < 0 || box.bottom > innerHeight) {
          row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    }
    active.set(token, { index, source, note: source && mode === 'midi' ? startNote(noteFor(pad), source) : null });
  }
  highlight(index);
}
function end(token) {
  const hold = active.get(token);
  if (!hold) return;
  active.delete(token);
  if (hold.note !== null) stopNote(hold.note, hold.source);
  if (hold.index !== undefined) {
    lastPadActivity = performance.now();
    highlight(hold.index);
  }
  if (token === 'test:60') updateTestButton();
}
function release(prefix) {
  for (const token of active.keys()) {
    if (token.startsWith(prefix)) end(token);
  }
}
function refreshPads() {
  $('octave').textContent = octave > 0 ? '+' + octave : String(octave);
  const canShift = delta => config.pads.every(pad => {
    const note = pad.note + 12 * (octave + delta);
    return note >= 0 && note <= 127;
  });
  $('down').disabled = !canShift(-1);
  $('up').disabled = !canShift(1);
  config.pads.forEach((pad, index) => {
    const button = padElements[index];
    const midiLayout = (mode === 'midi' || mode === 'jungle') && performanceInput() === 'midi';
    $('pads').classList.toggle('midi-pad-layout', midiLayout);
    button.style.order = midiLayout ? String((3 - Math.floor(index / 4)) * 4 + index % 4) : '';
    button.dataset.type = morphs.includes(pad.name) ? 'morph' : 'clip';
    button.querySelector('.type').textContent = button.dataset.type === 'morph' ? 'Shape Key' : 'Animación';
    button.querySelector('strong').textContent = pad.name;
    button.querySelector('.mapping').textContent = (midiLayout ? 'Nota ' + noteFor(pad) : buttons[pad.key]) + ' · ' +
      (mode === 'jungle' ? soundName(pad) : 'MIDI ' + noteFor(pad));
    highlight(index);
  });
}
function buildPads() {
  padElements = config.pads.map((_, index) => {
    const button = document.createElement('button');
    button.className = 'pad';
    button.innerHTML = '<small class="type"></small><strong></strong><small class="mapping"></small>';
    button.onpointerdown = event => {
      if (event.button !== 0) return;
      // Finger drumming must not move focus or scroll the page.
      if (mobileLayout.matches) event.preventDefault();
      begin('screen:' + event.pointerId, index, 'Pad en pantalla');
      button.setPointerCapture(event.pointerId);
    };
    button.onpointerup = button.onlostpointercapture = button.onpointercancel = event => end('screen:' + event.pointerId);
    button.onkeydown = event => {
      if (![' ', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      if (!event.repeat) begin('key:' + index, index, 'Teclado');
    };
    button.onkeyup = event => {
      if (![' ', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      end('key:' + index);
    };
    button.onblur = () => end('key:' + index);
    button.onclick = event => {
      if (event.detail !== 0 || active.has('key:' + index)) return;
      begin('access:' + index, index, 'Pad en pantalla');
      setTimeout(() => end('access:' + index), 90);
    };
    return button;
  });
  $('pads').replaceChildren(...padElements);
  refreshPads();
}
function label(name, field) {
  const element = document.createElement('label');
  element.append(name + ' ', field);
  return element;
}
function select(options, value, callback) {
  const element = document.createElement('select');
  for (const [key, name] of options) element.add(new Option(name, key));
  element.value = value;
  element.onchange = () => callback(element.value);
  return element;
}
function number(value, min, max, step, callback) {
  const element = document.createElement('input');
  element.type = 'number';
  Object.assign(element, { value, min, max, step });
  element.onchange = () => {
    element.value = clamp(element.valueAsNumber || 0, min, max);
    callback(element.valueAsNumber);
  };
  return element;
}
const checkbox = (value, callback) => {
  const element = document.createElement('input');
  element.type = 'checkbox';
  element.checked = value;
  element.onchange = () => callback(element.checked);
  return element;
};
function buildSettings() {
  $('rhythm-videos').checked = config.rhythmVideos;
  $('rhythm-videos').onchange = event => {
    config.rhythmVideos = event.target.checked;
    if (!config.rhythmVideos) commitBackground(-1);
    save();
  };
  $('audio-camera').checked = config.audioCamera;
  $('audio-camera').onchange = event => {
    config.audioCamera = event.target.checked;
    audioFraming.reset(frame);
    manualFrameUntil = 0;
    save();
  };
  $('strobe').checked = config.strobe;
  $('strobe').onchange = event => {
    config.strobe = event.target.checked;
    stopStrobe();
    save();
  };
  for (const [id, key, min, max] of [
    ['strobe-count', 'strobeCount', 2, 12], ['strobe-window', 'strobeWindow', 150, 2000]
  ]) {
    const field = $(id);
    field.value = config[key];
    field.onchange = () => {
      config[key] = Math.round(clamp(field.valueAsNumber || config[key], min, max));
      field.value = config[key];
      stopStrobe();
      save();
    };
  }
  const bindRange = (id, value, onChange) => {
    const field = $(id);
    field.value = value;
    $(id + '-value').textContent = value + ' %';
    field.oninput = () => {
      $(id + '-value').textContent = field.value + ' %';
      onChange(field.valueAsNumber);
      save();
    };
  };
  bindRange('volume', config.volume, value => { config.volume = value; jungle.setVolume(value / 100); });
  jungle.setVolume(config.volume / 100);
  bindRange('fisheye', config.camera.fisheye, value => { config.camera.fisheye = value; });
  bindRange('reaction', config.camera.reaction, value => { config.camera.reaction = value; });
  config.wireGlow = Number.isFinite(config.wireGlow) ? clamp(config.wireGlow, 0, 100) : 20;
  bindRange('wire-glow', config.wireGlow, value => { config.wireGlow = value; });
  config.renderScale = Number.isFinite(config.renderScale) ? clamp(config.renderScale, 50, 100) : 100;
  bindRange('render-scale', config.renderScale, value => { config.renderScale = value; });
  $('clip-speed').value = config.clipSpeed;
  $('vj-morph-sensitivity').value = config.vjMorphSensitivity;
  $('vj-morph-sensitivity-value').textContent = config.vjMorphSensitivity + ' %';
  $('clip-speed').onchange = event => {
    config.clipSpeed = clamp(event.target.valueAsNumber || 1.65, 0.25, 3);
    event.target.value = config.clipSpeed;
    save();
  };
  $('left-midi').checked = config.leftMidi;
  $('left-midi').onchange = event => {
    config.leftMidi = event.target.checked;
    ccCache.delete(0);
    ccCache.delete(1);
    save();
  };
  showTouchpad();
  $('camera-range').replaceChildren(...[
    ['horizontal', 'Horizontal (°)'],
    ['vertical', 'Vertical (°)']
  ].map(([axis, title]) => label(title, number(config.camera[axis], 0, cameraLimits[axis], 1, value => {
    config.camera[axis] = Math.round(value);
    save();
  }))));
  axisOutputs = [];
  $('axes').replaceChildren(...config.axes.map((axis, index) => {
    const row = document.createElement('div');
    row.className = 'axis';
    const title = document.createElement('strong');
    title.textContent = ['Izq. X', 'Izq. Y', 'Der. X', 'Der. Y'][index];
    const meter = document.createElement('output');
    meter.textContent = '64';
    axisOutputs.push(meter);
    const cc = number(axis.cc, 0, 127, 1, value => {
      axis.cc = Math.round(value);
      ccCache.delete(index);
      save();
    });
    row.append(title, meter, label('CC', cc),
      label('Zona muerta', number(Math.round(axis.deadZone * 100), 0, 50, 1, value => { axis.deadZone = value / 100; save(); })),
      label('Invertir', checkbox(axis.invert, value => { axis.invert = value; save(); })));
    return row;
  }));
  editorRows = config.pads.map((pad, index) => {
    const row = document.createElement('div');
    row.className = 'edit-row';
    const change = (key, value) => {
      const previousKey = pad.key;
      pad[key] = value;
      if (key === 'key' && value !== previousKey) {
        const previousPad = config.pads.find(other => other !== pad && other.key === value);
        if (previousPad) previousPad.key = previousKey;
      }
      if (key === 'name') {
        if (isHit(pad)) pad.peak = Math.min(pad.peak, maxMorphWeight(value));
        else pad.chop = defaultChop(value);
      }
      if (key === 'key') padBindings = config.pads.map(pad => pad.key);
      if (key === 'key' && padUsesButton(config.touchpad)) {
        config.touchpad = '17';
        showTouchpad();
      }
      save();
      refreshPads();
      if (key === 'name' || key === 'key') buildSettings();
    };
    row.append(Object.assign(document.createElement('strong'), { textContent: 'Pad ' + (index + 1) + ' · ' + (isHit(pad) ? 'Shape Key · Golpe' : 'Animación · Chop') }), label('Acción', select(names.map(name => [name, name]), pad.name, value => change('name', value))),
      label('Botón', select(Object.entries(buttons), pad.key, value => change('key', value))),
      label('Nota', number(pad.note, Math.max(0, -12 * octave), Math.min(127, 127 - 12 * octave), 1, value => change('note', Math.round(value)))),
      label('Sonido', select((isHit(pad) ? hits : samples).map((name, i) => [i, name]),
        isHit(pad) ? pad.hit : pad.chop, value => change(isHit(pad) ? 'hit' : 'chop', Number(value)))));
    if (morphs.includes(pad.name)) {
      row.append(label('Peso', number(pad.peak, 0, maxMorphWeight(pad.name), 0.05, value => change('peak', value))),
        label('Ataque ms', number(pad.attack, 0, 1000, 1, value => change('attack', value))),
        label('Sostén ms', number(pad.hold, 0, 2000, 1, value => change('hold', value))),
        label('Caída ms', number(pad.decay, 1, 2000, 1, value => change('decay', value))));
    }
    return row;
  });
  $('editor').replaceChildren(...editorRows);
  editorRows.forEach((_, index) => highlight(index));
  $('morph-cc').replaceChildren(...morphs.map(name =>
    label(name, select([['', 'Sin asignar'], ...Array.from({ length: 128 }, (_, i) => [i, 'CC ' + i])],
      config.morphCC[name] ?? '', value => { config.morphCC[name] = value; ccWeights.delete(name); save(); }))
  ));
}
$('reset').onclick = () => {
  release('');
  config = preset();
  touchCCInputs.forEach((input, index) => { input.value = config.touchCC[index]; });
  padBindings = config.pads.map(pad => pad.key);
  lastPad = null;
  jungle.stop();
  stopStrobe();
  octave = 0;
  tapTempo.reset();
  setTempo(initialTempo);
  selectFrame(1);
  ccCache.clear();
  ccWeights.clear();
  save();
  refreshPads();
  buildSettings();
};
buildPads();
buildSettings();
setTempo(initialTempo);
showEffects(effectValues([0, 0, 0, 0]));
$('audio-status').textContent = 'Activa el audio para cargar ' + sourceName;

const jungleMidiValues = [0, 0, 0, 0];
config.jungleMidiCC = Array.from({ length: 4 }, (_, index) => Number.isInteger(config.jungleMidiCC?.[index]) ? clamp(config.jungleMidiCC[index], 0, 127) : 20 + index);
config.jungleMidiExtraCC = Array.from({ length: 3 }, (_, i) => Number.isInteger(config.jungleMidiExtraCC?.[i]) ? clamp(config.jungleMidiExtraCC[i], 0, 127) : 24 + i);
const ccNames = ['Reverb', 'Delay', 'Filtro', 'Feedback', 'Tempo', 'Bitcrusher', 'Volumen'];
const ccDisplayOrder = [0, 1, 2, 3, 5, 4, 6];
const getJungleCC = index => index < 4 ? config.jungleMidiCC[index] : config.jungleMidiExtraCC[index - 4];
function setJungleCC(index, value) {
  if (index < 4) { config.jungleMidiCC[index] = value; jungleMidiValues[index] = 0; }
  else config.jungleMidiExtraCC[index - 4] = value;
}
let midiMapMode = false;
let midiLearnTarget = null;
function refreshJungleCC() {
  $('jungle-midi-cc').classList.toggle('mapping-mode', midiMapMode);
  $('jungle-midi-cc').replaceChildren(...ccDisplayOrder.map(index => {
    const row = document.createElement('div');
    row.className = 'cc-mapping-control';
    const title = document.createElement('button');
    title.type = 'button';
    title.className = 'cc-mapping-name';
    title.textContent = ccNames[index] + ' · CC';
    title.disabled = !midiMapMode;
    title.setAttribute('aria-pressed', String(midiLearnTarget === index));
    title.onclick = () => {
      if (!midiMapMode) return;
      midiLearnTarget = index;
      $('midi-learn-status').textContent = ccNames[index] + ': mueve la perilla que quieres asignar';
      refreshJungleCC();
    };
    const field = number(getJungleCC(index), 0, 127, 1, value => { setJungleCC(index, Math.round(value)); save(); });
    field.setAttribute('aria-label', 'CC de ' + ccNames[index]);
    field.disabled = midiMapMode;
    row.append(title, field);
    return row;
  }));
}
refreshJungleCC();
function cancelMidiLearn(message = 'Activa el mapeo y pulsa el nombre de un CC') {
  midiMapMode = false;
  midiLearnTarget = null;
  $('midi-learn').textContent = 'Mapear CC';
  $('midi-learn').setAttribute('aria-pressed', 'false');
  $('midi-learn-status').textContent = message;
  refreshJungleCC();
}
$('midi-learn').onclick = () => {
  if (midiMapMode) { cancelMidiLearn('Mapeo terminado · controles listos para tocar'); return; }
  midiMapMode = true;
  midiLearnTarget = null;
  $('midi-learn').textContent = 'Salir del mapeo';
  $('midi-learn').setAttribute('aria-pressed', 'true');
  $('midi-learn-status').textContent = 'Pulsa el nombre de un CC y mueve su perilla';
  refreshJungleCC();
};
function learnMidi(command, code, value) {
  if (!midiMapMode || command !== 0xb0) return false;
  // During mapping, knob movements assign controls without changing the sound.
  if (midiLearnTarget === null) return true;
  const index = midiLearnTarget;
  const previous = getJungleCC(index);
  const conflict = ccNames.findIndex((_,i) => i !== index && getJungleCC(i) === code);
  if (conflict >= 0) setJungleCC(conflict, previous);
  setJungleCC(index, code);
  save();
  midiLearnTarget = null;
  $('midi-learn-status').textContent = ccNames[index] + ' → CC ' + code + ' · Elige otro CC o sal del mapeo';
  refreshJungleCC();
  return true;
}
function updatePerformanceInput() {
  const midiControl = (mode === 'midi' || mode === 'jungle') && performanceInput() === 'midi';
  $('performance-input-choice').hidden = mode === 'vj';
  $('performance-input').value = performanceInput();
  $('midi-connection').hidden = mode !== 'midi' && !midiControl;
  $('midi-output-label').hidden = mode !== 'midi';
  $('test-note').hidden = mode !== 'midi';
  $('jungle-midi-cc').hidden = mode !== 'jungle';
  $('jungle-midi-map').hidden = mode !== 'jungle';
  $('jungle-midi-tools').hidden = mode !== 'jungle';
  if (mode === 'jungle' && midiControl) $('jungle-midi-tools').append($('octave-controls'));
  else $('instrument').querySelector('.toolbar').append($('octave-controls'));
  if (mode === 'jungle' && midiControl) $('jungle-midi-cc').before($('tap-controls'));
  else $('touch-controls').prepend($('tap-controls'));
  $('gamepad').hidden = mode === 'vj' || midiControl;
  $('octave-controls').hidden = mode !== 'midi' && !midiControl;
  $('touch-controls').hidden = mode === 'vj' || midiControl;
  $('axes').hidden = mode === 'vj' || midiControl;
}
$('performance-input').onchange = event => {
  cancelMidiLearn();
  release('midi:'); release('game:');
  if (mode === 'midi') config.midiInput = event.target.value;
  else config.jungleInput = event.target.value;
  jungleMidiValues.fill(0);
  save(); updatePerformanceInput(); refreshPads();
};
function receive(event) {
  if (!['midi', 'jungle'].includes(mode) || performanceInput() !== 'midi') return;
  const [status, code, value] = event.data;
  $('received').textContent = 'Entrada · ' + Array.from(event.data).join(' ');
  const command = status & 0xf0;
  if (mode === 'jungle' && learnMidi(command, code, value)) return;
  if (command === 0xb0 && mode === 'jungle') {
    config.jungleMidiCC.forEach((cc, index) => { if (cc === code) jungleMidiValues[index] = value / 127; });
    if (config.jungleMidiExtraCC[0] === code) setTempo(Math.round(tempoLimits.min + value / 127 * (tempoLimits.max - tempoLimits.min)));
    if (config.jungleMidiExtraCC[1] === code) { bitcrusherAmount = value / 127; updateTempoPad(); }
    if (config.jungleMidiExtraCC[2] === code) {
      config.volume = Math.round(value / 127 * 100);
      jungle.setVolume(config.volume / 100);
      $('volume').value = config.volume;
      $('volume-value').textContent = config.volume + ' %';
      save();
    }
    return;
  }
  if (command === 0xb0) {
    for (const name of morphs) {
      if (config.morphCC[name] === String(code)) ccWeights.set(name, value / 127);
    }
  }
  if (![0x80, 0x90].includes(command)) return;
  const prefix = 'midi:' + (status & 0xf) + ':' + code + ':';
  if (command === 0x80 || value === 0) release(prefix);
  else config.pads.forEach((pad, index) => {
    if (noteFor(pad) === code) begin(prefix + index, index, mode === 'jungle' ? 'Entrada MIDI' : undefined);
  });
}
let preferredInput;
let preferredOutput;
function ports() {
  const refresh = (element, collection, selected, fallback, empty) => {
    const items = [...collection.values()].filter(port => port.state === 'connected');
    element.replaceChildren(new Option(empty, ''), ...items.map(port => new Option(port.name, port.id)));
    const id = selected ?? items.find(port => port.name?.includes(fallback))?.id ?? (element.id === 'midi-in' ? items[0]?.id : '') ?? '';
    element.value = items.some(port => port.id === id) ? id : '';
    return element.value ? collection.get(element.value) : null;
  };
  const nextInput = refresh($('midi-in'), midi.inputs, preferredInput, 'Live a Wakalito', 'Sin entrada');
  const nextOutput = refresh($('midi-out'), midi.outputs, preferredOutput, 'Wakalito a Live', 'Sin salida');
  if (input !== nextInput) {
    release('midi:');
    ccWeights.clear();
    if (input) input.onmidimessage = null;
    input = nextInput;
    if (input) input.onmidimessage = receive;
  }
  if (selectedOutput !== nextOutput) selectOutput(nextOutput);
  updatePortsStatus();
}

function updatePortsStatus() {
  const inputStatus = input ? 'Entrada · ' + input.name : 'Sin entrada';
  const outputStatus = output ? 'Salida · ' + output.name : outputState || 'Sin salida';
  $('midi-status').textContent = inputStatus + ' / ' + outputStatus;
  updateTestButton();
}

async function selectOutput(port) {
  flushNotes();
  for (const hold of active.values()) hold.note = null;
  output = null;
  selectedOutput = port;
  ccCache.clear();
  outputState = port ? 'Abriendo ' + port.name + '…' : '';
  if (!port) return;

  try {
    await port.open();
    if (selectedOutput !== port) return;
    if (port.state !== 'connected') throw new Error('Puerto desconectado');
    output = port;
  } catch (error) {
    if (selectedOutput !== port) return;
    outputState = 'Error al abrir ' + port.name;
    logOutput('midi-errors', `${outputState} · ${error.message}`, 6);
    $('midi-error-summary').hidden = false;
  }
  updatePortsStatus();
}
$('midi-in').onchange = event => { preferredInput = event.target.value; ports(); };
$('midi-out').onchange = event => { preferredOutput = event.target.value; ports(); };
$('enable').onclick = async () => {
  $('enable').disabled = true;
  try {
    midi = await navigator.requestMIDIAccess();
    midi.onstatechange = ports;
    ports();
  } catch (error) {
    $('midi-status').textContent = 'MIDI no disponible · ' + error.message;
    $('enable').disabled = false;
  }
};

let readButtons = createButtonReader();
let readPerformanceButtons = createPerformanceButtons();
let controller = null;
let yaw = 0;
let pitch = 0;
let lastFrame = performance.now();
let lastVJHit = -Infinity;
let vjKicks = 0;
const runner = createRunner();
const ufoEncounter = createUfoEncounter();
let damageUntil = 0;
let damageStarted = -Infinity;
const runnerInput = { lane: 0, jump: false, roll: false, hit: false };
const runnerFallMs = 4000;
const vjMorphTriggers = [
  ['bass', 'bighead', 0.38], ['snare', 'horns', 0.34], ['hat', 'bignose', 0.24],
  ['kick', 'wow 1', 0.28], ['flash', 'wow 2', 0.24]
];
const vjMorphLatches = new Set();
function triggerAudioMorphs(reaction, now, falling) {
  const sensitivity = config.vjMorphSensitivity / 100;
  if (!sensitivity) {
    vjMorphLatches.clear();
    return;
  }
  for (const [band, name, threshold] of vjMorphTriggers) {
    if (falling && band !== 'kick') {
      vjMorphLatches.delete(band);
      envelopes.delete(name);
      continue;
    }
    const strength = reaction[band] * sensitivity;
    if (strength < threshold * 0.65) vjMorphLatches.delete(band);
    if (strength < threshold || vjMorphLatches.has(band)) continue;
    vjMorphLatches.add(band);
    const pad = config.pads.find(entry => entry.name === name);
    if (pad) trigger({ ...pad, peak: Math.min(1, maxMorphWeight(name)) }, now);
  }
}
const runnerToggle = $('runner-toggle');
const chakanaCount = $('chakana-count');
let runnerRound = null, runnerRestart = 0, runnerChakanas = 0;
let runnerRollUntil = 0, runnerHitUntil = 0, runnerFallFlashes = 0;
let vjSpinQueued = false;
let runnerAutoplay = true;
let lastRunnerInput = -Infinity;
let runnerPadDirection = 0, runnerPadJump = false, runnerPadRoll = false, runnerPadHit = false, runnerRepeat = 0;
function takeRunnerControl(now = performance.now()) {
  lastRunnerInput = now;
  if (!runnerAutoplay) return;
  runnerAutoplay = false;
  $('runner-player').textContent = 'Control manual';
}
function readRunnerPad(pad, now) {
  if (pad?.buttons.some(button => button.pressed) || pad?.axes.some(axis => Math.abs(axis) > 0.42)) {
    takeRunnerControl(now);
  }
  const buttons = pad?.buttons;
  const axis = pad?.axes[0] ?? 0;
  const direction = buttons?.[14]?.pressed || axis < -0.55 ? -1 :
    buttons?.[15]?.pressed || axis > 0.55 ? 1 : 0;
  if (direction && (direction !== runnerPadDirection || now >= runnerRepeat)) {
    runnerInput.lane = direction;
    runnerRepeat = now + 280;
  }
  const jumping = Boolean(buttons?.[0]?.pressed);
  if (jumping && !runnerPadJump) runnerInput.jump = true;
  runnerPadDirection = direction;
  runnerPadJump = jumping;
  const rolling = Boolean(buttons?.[1]?.pressed);
  if (rolling && !runnerPadRoll) runnerInput.roll = true;
  runnerPadRoll = rolling;
  const hitting = Boolean(buttons?.[2]?.pressed);
  if (hitting && !runnerPadHit) runnerInput.hit = true;
  runnerPadHit = hitting;
}
function runnerEnabled() { return mode === 'vj' && runnerToggle.checked; }
function updateRunnerControls() {
  runner.reset();
  ufoEncounter.reset();
  damageUntil = 0;
  damageStarted = -Infinity;
  stage.classList.remove('ufo-damage');
  runnerAutoplay = true;
  lastRunnerInput = -Infinity;
  $('runner-player').textContent = 'Partida automática';
  runnerRound = null;
  runnerRestart = runnerChakanas = runnerRollUntil = runnerHitUntil = runnerFallFlashes = 0;
  vjSpinQueued = false;
  chakanaCount.value = '0';
  chakanaCount.parentElement.hidden = !runnerEnabled();
  runnerPadRoll = runnerPadHit = false;
  runnerInput.hit = false;
  runnerInput.roll = false;
  runnerPadDirection = 0;
  runnerPadJump = false;
  runnerInput.lane = 0;
  runnerInput.jump = false;
  $('runner-controls').hidden = !runnerEnabled();
  $('runner-player').hidden = !runnerEnabled();
}
runnerToggle.onchange = () => {
  updateRunnerControls();
  if (runnerEnabled()) stage.focus({ preventScroll: true });
};
$('runner-left').onclick = () => { takeRunnerControl(); runnerInput.lane = -1; };
$('runner-right').onclick = () => { takeRunnerControl(); runnerInput.lane = 1; };
$('runner-jump').onclick = () => { takeRunnerControl(); runnerInput.jump = true; };
$('runner-roll').onclick = () => { takeRunnerControl(); runnerInput.roll = true; };
$('runner-hit').onclick = () => { takeRunnerControl(); runnerInput.hit = true; };
document.addEventListener('keydown', event => {
  if (!runnerEnabled() || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest?.('input, select, textarea, button, [contenteditable]')) return;
  const direction = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[event.code];
  const jump = ['Space', 'ArrowUp', 'KeyW'].includes(event.code);
  const roll = event.code === 'KeyC';
  const hit = event.code === 'KeyF';
  if (!jump && !direction && !roll && !hit) return;
  event.preventDefault();
  takeRunnerControl();
  if (event.repeat) return;
  if (jump) runnerInput.jump = true;
  else if (roll) runnerInput.roll = true;
  else if (hit) runnerInput.hit = true;
  else runnerInput.lane = direction;
});
const vj = createVJAudio((message, active) => {
  $('vj-status').textContent = message;
  $('vj-stop').disabled = !active;
  if (!active) {
    vjKicks = 0;
    vjSpinQueued = false;
    vjMorphLatches.clear();
  }
});
for (const [band, fallback] of Object.entries(preset().vjThresholds)) {
  const stored = config.vjThresholds?.[band];
  const value = Number.isFinite(stored) ? clamp(stored, 1, 100) : fallback;
  config.vjThresholds = { ...config.vjThresholds, [band]: value };
  const slider = $('vj-threshold-' + band);
  const output = $('vj-threshold-' + band + '-value');
  slider.value = value;
  output.textContent = value + ' %';
  vj.setThreshold(band, value);
  const weightSlider = $('vj-weight-' + band);
  const weightOutput = $('vj-weight-' + band + '-value');
  const storedWeight = config.vjWeights?.[band];
  const weight = Number.isFinite(storedWeight) ? clamp(storedWeight, 0, 300) : 100;
  config.vjWeights = { ...config.vjWeights, [band]: weight };
  weightSlider.value = weight;
  weightOutput.textContent = weight + ' %';
  vj.setWeight(band, weight / 100);
  weightSlider.oninput = () => {
    config.vjWeights[band] = weightSlider.valueAsNumber;
    weightOutput.textContent = weightSlider.value + ' %';
    vj.setWeight(band, weightSlider.valueAsNumber / 100);
    save();
  };

  slider.oninput = () => {
    config.vjThresholds[band] = slider.valueAsNumber;
    output.textContent = slider.value + ' %';
    vj.setThreshold(band, slider.valueAsNumber);
    save();
  };
}
$('vj-input').onclick = () => vj.start('input');
$('vj-share').onclick = () => vj.start('share');
$('vj-stop').onclick = () => vj.stop();
$('vj-file').onchange = event => vj.startFile(event.target.files?.[0]);
if (!navigator.mediaDevices?.getDisplayMedia) {
  $('vj-share').disabled = true;
  $('vj-share').title = 'Usa el micrófono o carga un archivo de audio en este navegador';
  $('vj-status').textContent = 'En móvil usa el micrófono o carga un archivo de audio.';
}
if (!navigator.mediaDevices?.getUserMedia) $('vj-input').disabled = true;
if (!navigator.requestMIDIAccess) {
  $('enable').disabled = true;
  $('midi-status').textContent = 'MIDI externo no disponible en este navegador. Usa los pads en pantalla o un mando compatible.';
}

$('vj-morph-sensitivity').oninput = event => {
  config.vjMorphSensitivity = event.target.valueAsNumber;
  $('vj-morph-sensitivity-value').textContent = config.vjMorphSensitivity + ' %';
  save();
};
$('vj-sensitivity').oninput = event => {
  const sensitivity = event.target.valueAsNumber;
  vj.setSensitivity(sensitivity / 100);
  $('vj-sensitivity-value').textContent = sensitivity + ' %';
};
window.addEventListener('pagehide', () => vj.stop());
$('mode').onchange = event => {
  if (mobileLayout.matches) event.target.value = 'jungle';
  cancelMidiLearn();
  release('');
  flushNotes();
  blockedOnModeChange = new Set(physical);
  if (mode !== event.target.value) {
    pendingPad = null;
    startupChop = false;
  }
  if (mode === 'vj' && event.target.value !== 'vj') vj.stop();
  mode = event.target.value;
  spinStarted = -Infinity;
  const isJungle = mode === 'jungle';
  const isVJ = mode === 'vj';
  stage.parentElement.classList.toggle('vj-view', isVJ);
  updateRunnerControls();
  if (isVJ && runnerEnabled()) stage.focus({ preventScroll: true });
  $('gamepad').hidden = isVJ;
  for (const id of ['instrument', 'touch-controls', 'axes', 'pad-settings']) $(id).hidden = isVJ;
  $('vj-panel').hidden = !isVJ;
  $('jungle-panel').hidden = !isJungle;
  $('chop-wave-guide').hidden = !isJungle;
  $('midi-panel').hidden = mode !== 'midi';
  $('octave-controls').hidden = isJungle && config.jungleInput !== 'midi';
  updatePerformanceInput();
  $('left-midi-option').hidden = isJungle;
  $('touch-cc-settings').hidden = isJungle;
  $('touch-jungle-settings').hidden = !isJungle;
  $('tap-controls').hidden = !isJungle;
  tempoPad.querySelector('small').textContent = isJungle ? 'X · BPM / Y · Bitcrusher' : 'X / Y · MIDI CC';
  tempoPad.setAttribute('aria-label', isJungle ? 'Pad de BPM y bitcrusher' : 'Pad de CC MIDI');
  tempoPad.setAttribute('aria-valuemin', isJungle ? tempoLimits.min : 0);
  tempoPad.setAttribute('aria-valuemax', isJungle ? tempoLimits.max : 127);
  stickCC.fill(0);
  touchCC = null;
  updateTempoPad();
  jungle.setEnabled(isJungle);
  audioFraming.reset(frame);
  stopStrobe();
  tapTempo.reset();
  ccCache.clear();
  ccWeights.clear();
  learningTouchpad = false;
  showTouchpad();
  updatePerformanceInput();
  refreshPads();
  updateTestButton();
};
function poll(now) {
  const pads = document.hidden ? [] : (navigator.getGamepads?.() ?? []);
  const connectedPad = Array.from(pads).find(pad => pad?.connected && pad.mapping === 'standard');
  const gamepad = mode === 'vj' || performanceInput() === 'midi' ? null : connectedPad;
  const identifier = gamepad ? gamepad.index + ':' + gamepad.id : null;
  if (identifier !== controller) {
    release('game:');
    readButtons = createButtonReader();
    readPerformanceButtons = createPerformanceButtons();
    blockedOnModeChange.clear();
    physical.clear();
    touchClickSeen = touchPositionSeen = false;
    lastTouch = null;
    showTouchpad();
    ccCache.clear();
    stickCC.fill(0);
    controller = identifier;
    $('gamepad').textContent = gamepad ? 'Mando conectado' : 'Conecta el mando y pulsa un botón';
  }
  const isJungle = mode === 'jungle';
  if (mobileLayout.matches) {
    const pauseLabel = jungle.isPaused() ? 'Reanudar audio' : 'Pausar audio';
    const button = $('mobile-pause');
    if (button.getAttribute('aria-label') !== pauseLabel) {
      button.setAttribute('aria-label', pauseLabel); button.title = pauseLabel;
      button.querySelector('span').textContent = jungle.isPaused() ? '▷' : 'Ⅱ';
    }
  }
  const values = config.axes.map((axis, index) => {
    const axisPad = mode === 'vj' && index >= 2 ? connectedPad : gamepad;
    const modulatingRhythm = isJungle && !mobileLayout.matches && gamepad?.buttons[0]?.pressed && (gamepad?.buttons[1]?.pressed || gamepad?.buttons[2]?.pressed) && !gamepad?.buttons[9]?.pressed;
    const value = index === 1 && modulatingRhythm ? 0 : isJungle && mobileLayout.matches ? config.mobileEffects[index] : isJungle && performanceInput() === 'midi' ? jungleMidiValues[index] : axisValue(axisPad?.axes[index], axis.deadZone, axis.invert);
    const display = isJungle ? Math.abs(value).toFixed(2) : String(midiValue(value));
    if (axisOutputs[index].textContent !== display) axisOutputs[index].textContent = display;
    return value;
  });
  const seconds = clamp((now - lastFrame) / 1000, 0, 0.1);
  lastFrame = now;
  if (isJungle) showEffects(jungle.setEffects(values, bitcrusherAmount));
  if (reportedButtons !== (gamepad?.buttons.length ?? 0)) {
    reportedButtons = gamepad?.buttons.length ?? 0;
    showTouchpad();
  }
  const position = document.hidden || mode === 'vj' ? null : touchCoordinates(gamepad) ?? hidTouch;
  if (position) {
    if (!touchPositionSeen) {
      touchPositionSeen = true;
      showTouchpad();
    }
    if ((!lastTouch && !isJungle) || lastTouch && position.some((value, index) => Math.abs(value - lastTouch[index]) >= 0.015)) {
      performPadPosition(...position);
      lastTouch = position;
    }
  }
  if (!lastTouch || !position) lastTouch = position;
  if (hidClickPending) {
    hidClickPending = false;
    if (mode !== 'vj' && !learningTouchpad) handleTouchpadClick(now);
  }
  if (gamepad) {
    physical = new Set(gamepad.buttons.flatMap((button, index) => button.pressed ? [String(index)] : []));
    blockedOnModeChange = new Set([...blockedOnModeChange].filter(key => physical.has(key)));
    const eligible = new Set([...physical].filter(key => !blockedOnModeChange.has(key)));
    const controls = readPerformanceButtons(eligible, config.touchpad, learningTouchpad, isJungle);
    if (controls.learned !== null) {
      if (padUsesButton(controls.learned)) {
        $('touchpad-status').textContent = 'Ese botón ya toca un pad · pulsa el touchpad físico';
      } else {
        config.touchpad = controls.learned;
        learningTouchpad = false;
        showTouchpad();
        save();
      }
    }
    if (controls.tap && hidPressed === null) handleTouchpadClick(now);
    if (controls.stop) stopChops();
    if (controls.frameStep) selectFrame(frame + controls.frameStep);
    const performanceEnabled = isJungle && !mobileLayout.matches && !learningTouchpad;
    jungle.setPerformance(performanceEnabled ? junglePerformance(eligible, gamepad.axes[1] ?? 0) : undefined);
    const bindings = performanceEnabled ? [...padBindings, ...junglePerformanceCombos] : padBindings;
    const { on, off, taps } = readButtons(controls.pads, now, bindings);
    for (const key of off) release('game:' + key + ':');
    const presses = [...on, ...taps];
    if (isJungle && presses.includes('11')) startCameraSpin(now);
    if (!isJungle) {
      const cameraKeys = ['10', '0', '11'];
      const cameraKey = presses.includes('0') ? '0' : presses.find(key => key === '10' || key === '11');
      if (cameraKey) selectFrame(cameraKeys.indexOf(cameraKey));
    }
    for (const key of presses) {
      config.pads.forEach((pad, index) => {
        if (pad.key !== key) return;
        const token = 'game:' + key + ':' + index;
        begin(token, index, 'Mando · ' + buttons[key]);
        if (taps.includes(key)) end(token);
      });
    }
  }
  if (!gamepad || !isJungle || mobileLayout.matches || learningTouchpad) jungle.setPerformance();
  if (output && mode === 'midi') {
    if (gamepad) values.forEach((value, index) => {
      stickCC[index] = glideCC(stickCC[index], value, seconds);
      if (index >= 2 || config.leftMidi) emitControl(index, config.axes[index].cc, midiValue(stickCC[index]), 'Stick');
    });
    if (touchTarget) {
      touchCC ??= [...touchTarget];
      touchTarget.forEach((value, index) => {
        touchCC[index] = glideCC(touchCC[index], value, seconds);
        emitControl(index + 4, config.touchCC[index], Math.round(127 * touchCC[index]), 'Touchpad');
      });
    }
  }
  for (const [index, expires] of pendingVisuals) {
    if (expires <= now) {
      pendingVisuals.delete(index);
      highlight(index);
    }
  }
  if (!runnerEnabled() && (mode !== 'vj' || now - lastVJHit > 4000) && now - lastPadActivity >= 4000 &&
      ![...active.values()].some(hold => hold.index !== undefined)) {
    inactiveRig = true;
    const idleClips = ['running final', 'dance'];
    const idleIndex = Math.floor((now - lastPadActivity - 4000) / 8000) % idleClips.length;
    if (currentClip !== idleClips[idleIndex]) clip(idleClips[idleIndex]);
  }
  updateControllerGuide(mode, config.pads, buttons, soundName, new Set(connectedPad?.buttons.flatMap((button, index) => button.pressed ? [String(index)] : []) ?? []), config.touchpad, mode !== 'vj' && performanceInput() === 'midi' ? 'midi' : 'gamepad', octave);
  const isVJ = mode === 'vj';
  const reaction = isVJ ? vj.read(seconds) : jungle.reaction(seconds);
  if (isJungle) chopWave.update(jungle.getBank(), bankTempo, jungle.getPlayback());
  if (isVJ && reaction.kickOnset && ++vjKicks === 16) {
    vjKicks = 0;
    vjSpinQueued = true;
  }
  if (runnerEnabled()) {
    readRunnerPad(connectedPad, now);
    if (!runnerAutoplay && now - lastRunnerInput >= 15000) {
      runnerAutoplay = true;
      $('runner-player').textContent = 'Partida automática';
    }
    if (runnerRestart && now >= runnerRestart) {
      runner.reset();
      runnerRestart = 0;
    }
    if (!runnerRestart && !document.hidden) {
      const input = runnerAutoplay ? runner.assist(seconds, reaction.bpm, ufoEncounter.threats()) : runnerInput;
      runnerRound = runner.step(seconds, input, reaction.bpm);
      if (runnerRound.hit) runnerHitUntil = now + 1000 * hitDuration / (hitSpeed * config.clipSpeed);
      if (runnerRound.pickedUp) chakanaCount.value = String(++runnerChakanas);
      if (runnerInput.roll && runnerRound.grounded) runnerRollUntil = now + 575;
      if (runnerRound.outcome) {
        runnerRollUntil = runnerHitUntil = 0;
        runnerRestart = now + runnerFallMs;
        runnerFallFlashes = 0;
      }
    }
  }
  const run = runnerEnabled() && runnerRound?.outcome
    ? runnerFall(runnerRound, 1 - (runnerRestart - now) / runnerFallMs)
    : runnerEnabled() ? runnerRound : null;
  const ufo = run && !document.hidden ? ufoEncounter.step(seconds, run.outcome ? null : run) : null;
  if (ufo?.damaged) {
    runner.pushForward();
    damageStarted = now;
    damageUntil = now + 570 / damageSpeed;
  }
  const damaged = Boolean(run && !run.outcome && now < damageUntil);
  stage.classList.toggle('ufo-damage', damaged);
  if (run) {
    runnerInput.lane = 0;
    runnerInput.jump = false;
    runnerInput.roll = false;
    runnerInput.hit = false;
    const boulderHit = run.outcome === 'caught' && run.fallProgress < boulderDamagePhase;
    if (boulderHit && runnerRestart === now + runnerFallMs) damageStarted = now;
    const next = boulderHit ? 'damage' : run.outcome ? 'fall' : damaged ? 'damage' : !run.grounded ? 'jump' :
      now < runnerHitUntil ? 'runner hit' : now < runnerRollUntil ? 'roll' : 'running final';
    const restart = next === 'damage' ? ufo?.damaged || (boulderHit && runnerRestart === now + runnerFallMs) : run.jumped || run.hit;
    if (next !== currentClip || restart) clip(next, restart);
  }
  const falling = run?.fallProgress !== undefined;
  if (isVJ && vjSpinQueued && !falling && now - spinStarted >= vjSpinDuration) {
    startCameraSpin(now);
    vjSpinQueued = false;
  }
  if (falling && runnerFallFlashes < 3 && run.fallProgress >= runnerFallFlashes * 0.34 &&
      flashBackground(now, true, true)) {
    stage.dataset.fallVariant = String(runnerFallFlashes++);
  }
  if (isVJ) {
    triggerAudioMorphs(reaction, now, falling);
    const tempoLabel = reaction.bpm ? '~' + reaction.bpm + ' BPM' : '— BPM';
    if ($('vj-bpm').textContent !== tempoLabel) $('vj-bpm').textContent = tempoLabel;
    for (const band of ['level', 'bass', 'high', 'kick', 'snare', 'hat']) $('vj-' + band).value = reaction[band];
    if (reaction.onset) {
      if (!run && config.camera.reaction > 0 && now - lastVJHit > 850) {
        const rigs = ['running final', 'dance', 'roll'];
        clip(rigs[reaction.frame] ?? 'dance');
        lastVJHit = now;
      }
      if (!falling) flashBackground(now, true);
    }
  }
  if (isJungle && reaction.saturationOnset) flashBackground(now, true);
  const blur = isJungle || (isVJ && !run) ? (reaction.blur * Math.min(1.5, config.camera.reaction / 35) * 18).toFixed(2) : '0.00';
  const backgroundMotion = playingBackground < 0 ? 0 : Math.max(
    clamp((reaction.level - 0.17) * 4.5, 0, 1),
    reaction.blur * 0.85,
    reaction.flash * 1.2
  );
  const blurTarget = 24 * clamp(backgroundMotion, 0, 1) * Math.min(1, config.camera.reaction / 35);
  videoBlur += (blurTarget - videoBlur) * (1 - Math.exp(-seconds / (blurTarget > videoBlur ? 0.035 : 0.15)));
  const blurPixels = Math.round(videoBlur);
  if (blurPixels !== lastVideoBlur) {
    lastVideoBlur = blurPixels;
    stage.style.setProperty('--rhythm-blur', blurPixels + 'px');
  }
  const viewport = $('viewport');
  const blurFilter = Number(blur) ? 'blur(' + blur + 'px)' : '';
  if (viewport.style.filter !== blurFilter) viewport.style.filter = blurFilter;
  // MIDI CC values control effects; only the gamepad stick takes over the camera.
  const swipeActive = mobileLayout.matches && now < mobileOrbitUntil;
  const cameraX = swipeActive ? mobileOrbitX : mobileLayout.matches ? 0 : isJungle && performanceInput() === 'midi' ? 0 : values[0];
  const cameraY = swipeActive ? mobileOrbitY : mobileLayout.matches ? 0 : isJungle && performanceInput() === 'midi' ? 0 : values[1];
  if (!swipeActive && !mobileGesture) mobileOrbitX = mobileOrbitY = 0;
  const manualOrbit = isJungle && (cameraX !== 0 || cameraY !== 0);
  if (manualOrbit) audioFraming.reset(frame);
  const spinProgress = clamp((now - spinStarted) / (isVJ ? vjSpinDuration : jungleSpinDuration), 0, 1);
  const spinning = (isJungle || isVJ) && !falling && spinProgress < 1;
  const spinAngle = spinning ? 360 * spinProgress ** 2 * (3 - 2 * spinProgress) : 0;
  if ((isJungle || isVJ) && !spinning && !manualOrbit && config.audioCamera && now >= manualFrameUntil) {
    const next = audioFraming.update(reaction.frame, seconds);
    if (next !== null) selectFrame(next, true);
  }
  const horizontal = clamp(frameYaw[frame] + config.camera.horizontal * cameraX,
    -cameraLimits.horizontal, cameraLimits.horizontal);
  const vertical = clamp(-config.camera.vertical * cameraY, -cameraLimits.vertical, cameraLimits.vertical);
  yaw = orbitStep(yaw, horizontal, seconds);
  pitch = orbitStep(pitch, vertical, seconds);
  const angles = Math.round(yaw) + '° H · ' + Math.round(pitch) + '° V';
  if ($('orbit').textContent !== angles) $('orbit').textContent = angles;
  const shoulderHeld = key => {
    if (isVJ) return Boolean(connectedPad?.buttons[Number(key)]?.pressed);
    return Boolean(gamepad && !physical.has('9') && physical.has(key)) ||
    [...active].some(([token, hold]) => /^(screen|key|access):/.test(token) && config.pads[hold.index]?.key === key);
  };
  const glitch = shoulderHeld('4');
  if (isJungle) jungle.setGlitchHeld(glitch);
  const wireMode = glitch ? 'glitch' : shoulderHeld('5') ? 'wire' : 'surface';
  if (avatar) {
    const { bass, flash, kick } = reaction;
    const intensity = config.camera.reaction / 100;
    avatar.draw({
      audioPerformance: isJungle ? jungle.getVisualPerformance() : null,
      yaw, pitch, frame, seconds, manualOrbit, spinAngle, weight: name => isVJ && name === 'lil head' ? 0.35 : falling && name !== 'wow 1' ? 0 : weight(name, now), speed: config.clipSpeed,
      renderScale: config.renderScale / 100, wireGlow: config.wireGlow / 100, fisheye: config.camera.fisheye / 100, bass: manualOrbit ? 0 : bass * intensity, flash: flash * intensity,
      kick: kick * Math.min(1, intensity * 2.85),
      wireMode, damageBlink: Boolean(run && now - damageStarted < 660 && Math.floor((now - damageStarted) / 75) % 2),
      interference: Math.abs(values[2]),
      rgbDelay: Math.abs(values[3]),
      time: now / 1000, run, ufo: falling ? null : ufo, runnerAudio: isVJ ? reaction : null, roll: Boolean(run && currentClip === 'roll')
    });
  }
  requestAnimationFrame(poll);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopStrobe();
  jungle.setPerformance();
  release('game:');
  release('screen:');
  release('key:');
  readButtons = createButtonReader();
  readPerformanceButtons = createPerformanceButtons();
  controller = null;
  physical.clear();
  $('gamepad').textContent = 'Conecta el mando y pulsa un botón';
});
window.addEventListener('pagehide', () => {
  release('');
  flushNotes();
  jungle.setEnabled(false);
});
window.addEventListener('pageshow', () => jungle.setEnabled(mode === 'jungle'));
$('mode').value = mode;
$('mode').onchange({ target: $('mode') });
applyMobileLayout();
requestAnimationFrame(poll);

try {
  const { createAvatar } = await import('./scene.js?v=av-89');
  avatar = await createAvatar($('viewport'), $('clip'));
  avatar.play(currentClip);
} catch (error) {
  $('clip').textContent = 'Visor no disponible · ' + error.message;
  console.error(error);
}

