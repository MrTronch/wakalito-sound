import { decodeFloatWav } from './jungle-bank.js?v=percussion-67';
import { createBandDetector } from './vj-detector.js?v=detector-60';
import { audioFrame } from './jungle-audio.js?v=vj-36';

const idle = { high: 0, snare: 0, hat: 0, bpm: 0, kickOnset: false, bass: 0, flash: 0, kick: 0, frame: 1, blur: 0, level: 0, onset: false };

export function estimateTempo(pulses) {
  if (pulses.length < 4) return 0;
  const scores = new Float32Array(201);
  for (let i = 1; i < pulses.length; i++) {
    for (let lag = 1; lag <= Math.min(3, i); lag++) {
      const interval = pulses[i] - pulses[i - lag];
      if (interval < 0.12 || interval > 3) continue;
      let bpm = 60 * lag / interval;
      let weight = 1 / lag;
      while (bpm > 200) { bpm /= 2; weight *= 0.75; }
      while (bpm < 75) { bpm *= 2; weight *= 0.75; }
      const center = Math.round(bpm);
      for (let offset = -2; offset <= 2; offset++) {
        if (center + offset >= 75 && center + offset <= 200) {
          scores[center + offset] += weight * (1 - Math.abs(offset) / 3);
        }
      }
    }
  }
  let best = 75;
  for (let bpm = 76; bpm <= 200; bpm++) if (scores[bpm] > scores[best]) best = bpm;
  return scores[best] >= 2.3 ? best : 0;
}

export function createVJAudio(report) {
  let session, generation = 0, sensitivity = 1;
  const detector = createBandDetector();
  const setThreshold = detector.setThreshold;
  const setWeight = detector.setWeight;

  function stop(message = 'Captura detenida. Selecciona una entrada de audio.') {
    generation++;
    detector.reset();
    if (session) {
      session.fileSource?.stop();
      session.source?.disconnect();
      session.stream?.getTracks().forEach(track => track.stop());
      session.context.close().catch(() => {});
      session = null;
    }
    report(message, false);
  }

  async function start(kind) {
    const sharing = kind === 'share';
    const devices = navigator.mediaDevices;
    if (!(sharing ? devices?.getDisplayMedia : devices?.getUserMedia)) {
      stop(sharing ? 'Este navegador no permite compartir audio.' : 'La entrada de audio requiere un navegador compatible y una página segura.');
      return;
    }

    stop('Esperando permiso de captura...');
    const request = generation;
    report('Esperando permiso de captura...', true);
    try {
      const context = new AudioContext();
      session = { context };
      const ready = context.resume().then(() => true, () => false);
      const stream = await (sharing
        ? devices.getDisplayMedia({ video: true, audio: true })
        : devices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }));
      if (request !== generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      const [track] = stream.getAudioTracks();
      if (!track) {
        stop('La fuente compartida no incluye audio. Activa la opción de compartir audio al seleccionarla.');
        return;
      }
      if (!await ready) throw new Error('El navegador no pudo iniciar el análisis.');
      if (request !== generation) return;

      attachAnalysis(context, context.createMediaStreamSource(stream));
      for (const input of stream.getTracks()) {
        input.addEventListener('ended', () => {
          if (request === generation) stop('La fuente de audio se desconectó.');
        }, { once: true });
      }
      if (track.readyState === 'ended') {
        stop('La fuente de audio se desconectó.');
        return;
      }
      report(track.label ? 'Escuchando: ' + track.label : 'Analizando audio externo.', true);
    } catch (error) {
      if (request === generation) stop(error.name === 'NotAllowedError'
        ? 'Captura cancelada o permiso denegado.'
        : 'No se pudo abrir el audio externo: ' + error.message);
    }
  }

  function attachAnalysis(context, source) {
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      analyser.minDecibels = -80;
      analyser.maxDecibels = -12;
      analyser.smoothingTimeConstant = 0;
      const inputGain = context.createGain();
      inputGain.gain.value = sensitivity;
      source.connect(inputGain).connect(analyser);
      Object.assign(session, {
        analyser, source, inputGain,
        spectrum: new Uint8Array(analyser.frequencyBinCount),
        decibels: new Float32Array(analyser.frequencyBinCount),
        waveform: new Float32Array(analyser.fftSize),
        bass: 0, flash: 0, kick: 0, priorLevel: 0, priorLow: 0, mid: 0, high: 0, snare: 0, hat: 0, BPM: 0, pulses: [], cooldown: 0
      });
  }
  async function startFile(file) {
    if (!file) return;
    stop('Cargando audio…');
    const request = generation;
    try {
      const context = new AudioContext({ latencyHint: 'interactive' });
      session = { context };
      const ready = context.resume().then(() => true, () => false);
      const bytes = await file.arrayBuffer();
      if (request !== generation) return;
      const buffer = decodeFloatWav(context, bytes) || await context.decodeAudioData(bytes);
      if (!await ready) throw new Error('Pulsa Cargar audio otra vez para activar el sonido');
      if (request !== generation) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      session.fileSource = source;
      attachAnalysis(context, source);
      source.connect(context.destination);
      source.start();
      report('Reproduciendo: ' + file.name, true);
    } catch (error) {
      if (request === generation) stop('No se pudo cargar el audio: ' + error.message);
    }
  }

  function read(seconds) {
    if (!session?.analyser || session.context.state !== 'running') return idle;
    const { analyser, spectrum, waveform, context } = session;
    analyser.getFloatTimeDomainData(waveform);
    analyser.getByteFrequencyData(spectrum);
    let power = 0;
    for (const sample of waveform) power += sample * sample;
    const rms = Math.sqrt(power / waveform.length);
    const level = Math.min(1, rms * 3);
    const hzPerBin = context.sampleRate / analyser.fftSize;
    const frame = rms > 0.008 ? audioFrame(spectrum, hzPerBin) : 1;
    analyser.getFloatFrequencyData(session.decibels);
    const { values, levels, onsets } = detector.read(session.decibels, hzPerBin, seconds);
    const kickOnset = onsets.kick;
    const onset = kickOnset || onsets.snare || onsets.hat;
    const now = context.currentTime;
    if (kickOnset || onsets.snare) {
      if (now - (session.pulses.at(-1) ?? -Infinity) > 2) session.pulses.length = 0;
      if (now - (session.pulses.at(-1) ?? -Infinity) > .12) {
        session.pulses.push(now);
        if (session.pulses.length > 18) session.pulses.shift();
        session.BPM = estimateTempo(session.pulses);
      }
    }
    if (now - (session.pulses.at(-1) ?? -Infinity) > 3) session.BPM = 0;
    session.flash = Math.max(onset ? Math.max(values.kick, values.snare, values.hat) : 0, session.flash * Math.exp(-seconds / .1));
    return { ...values, levels, bpm: session.BPM, kickOnset, flash: session.flash,
      frame, blur: values.kick * .7, level, onset };
  }

  function setSensitivity(value) {
    sensitivity = value;
    if (session?.inputGain) session.inputGain.gain.setTargetAtTime(value, session.context.currentTime, 0.04);
  }

  return { start, startFile, stop, read, setSensitivity, setThreshold, setWeight };
}
