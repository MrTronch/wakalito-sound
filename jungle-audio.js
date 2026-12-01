import { bankTempo, sourceName, localSourceName, sliceBank, decodeFloatWav } from './jungle-bank.js?v=percussion-67';
import { dottedDelay } from './controls.js?v=limits-80';

export function effectValues([reverbX, delayY, filterX, feedbackY]) {
  return {
    delay: Math.abs(delayY) * 0.4,
    feedback: Math.abs(feedbackY) * 0.68,
    filter: Math.round(14000 * (220 / 14000) ** Math.abs(filterX)),
    reverb: Math.abs(reverbX)
  };
}

export function audioFrame(spectrum, hzPerBin) {
  let low = 0, high = 0;
  for (let i = 1; i < spectrum.length; i++) {
    const hz = i * hzPerBin;
    if (hz > 8500) break;
    const magnitude = spectrum[i] ? 10 ** ((-80 + spectrum[i] * 68 / 255) / 20) : 0;
    if (hz <= 230) low = Math.max(low, magnitude);
    if (hz >= 750) high = Math.max(high, magnitude);
  }
  if (Math.max(low, high) < 0.005) return 1;
  if (high > low * 0.72) return 2;
  if (low > high * 2.3) return 0;
  return 1;
}

export function createJungleAudio(report, onChop, onQueued, onBeat) {
  let context, master, analyser, spectrum, impulse, graph, bank, bankName;
  let volume = 0.75, bpm = bankTempo, enabled = false;
  let effects = effectValues([0, 0, 0, 0]);
  let loading = 0, busy = false, bankError = '', bass = 0, flash = 0, prior = 0;
  let phraseNode, preparePhrase, glitchNoise, glitchVoice, glitchStopTimer;
  let glitchHeld = false;
  let playback = null;
  let performance = { speed: 1, pitch: 0, stutter: false, retrigger: false, reverse: false };
  let kick = 0, priorLow = 0, kickCooldown = 0;
  let saturationMeter, waveform, saturated = false;
  let blur = 0, deepBass = false, phraseEpoch = 0;
  const voices = new Set();

  function createGraph() {
    const filter = context.createBiquadFilter();
    const delay = context.createDelay(2);
    const feedback = context.createGain();
    const delayMix = context.createGain();
    const reverb = context.createConvolver();
    const reverbMix = context.createGain();
    const dryMix = context.createGain();
    const mix = context.createGain();
    const crusher = new AudioWorkletNode(context, 'jungle-bitcrusher', { outputChannelCount: [2], parameterData: { amount: effects.bitcrusher ?? 0 } });
    mix.connect(crusher).connect(master);
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    filter.frequency.value = effects.filter;
    delay.delayTime.value = dottedDelay(bpm);
    feedback.gain.value = effects.feedback;
    delayMix.gain.value = effects.delay;
    reverbMix.gain.value = 1.65 * effects.reverb;
    dryMix.gain.value = 1 - 0.12 * effects.reverb;
    reverb.buffer = impulse;
    filter.connect(dryMix).connect(mix);
    filter.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(delayMix).connect(mix);
    filter.connect(reverb).connect(reverbMix).connect(mix);
    return { filter, delay, feedback, delayMix, reverbMix, dryMix, crusher, nodes: [filter, delay, feedback, delayMix, reverb, reverbMix, dryMix, mix, crusher] };
  }

  function clear() {
    setPerformance();
    stop();
    stopGlitch();
    glitchHeld = false;
    for (const source of voices) {
      source.stop();
      source.disconnect();
    }
    voices.clear();
    phraseNode?.disconnect();
    for (const node of graph?.nodes ?? []) node.disconnect();
    graph = null;
    bass = flash = prior = kick = priorLow = kickCooldown = blur = 0;
    saturated = deepBass = false;
  }

  function announce() {
    const status = busy ? 'Cargando y decodificando…' :
      bankError || (bank ? (context?.state === 'suspended' ? 'Audio en pausa · ' : '10 chops y 6 golpes listos · ') + bankName : 'Falta ' + sourceName);
    report(context?.state === 'running', status, Boolean(bank) && !busy && !bankError);
  }

  async function openSource(file) {
    if (file) return { name: file.name, bytes: await file.arrayBuffer() };
    for (const [folder, name] of [['./', localSourceName], ['./assets/', sourceName]]) {
      const response = await fetch(folder + encodeURIComponent(name));
      if (response.ok) return { name, bytes: await response.arrayBuffer() };
    }
    throw new Error('Falta ' + sourceName + ' · elige el WAV del break');
  }

  async function load(file) {
    const request = ++loading;
    busy = true;
    bankError = '';
    announce();
    try {
      const { name, bytes } = await openSource(file);
      if (request !== loading) return;
      let source = decodeFloatWav(context, bytes);
      if (!source) {
        try {
          source = await context.decodeAudioData(bytes);
        } catch {
          throw new Error('No se pudo decodificar el audio');
        }
      }
      if (request !== loading) return;
      const nextBank = sliceBank(context, source);
      stop();
      nextBank.source = source;
      bank = nextBank;
      bankName = name;
    } catch (error) {
      if (request !== loading) return;
      bankError = (file ? file.name + ' · ' : '') + error.message +
        (bank ? ' · Sigue activo ' + bankName : '');
    } finally {
      if (request === loading) {
        busy = false;
        announce();
      }
    }
  }

  async function activate(file) {
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' });
      master = context.createGain();
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -5;
      compressor.ratio.value = 8;
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.minDecibels = -80;
      analyser.maxDecibels = -12;
      analyser.smoothingTimeConstant = 0.15;
      spectrum = new Uint8Array(analyser.frequencyBinCount);
      master.gain.value = volume;
      saturationMeter = context.createAnalyser();
      saturationMeter.fftSize = 1024;
      waveform = new Float32Array(saturationMeter.fftSize);
      master.connect(saturationMeter).connect(compressor).connect(analyser).connect(context.destination);
      impulse = context.createBuffer(2, Math.round(context.sampleRate * 2.2), context.sampleRate);
      for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < data.length; i++) data[i] = (2 * Math.random() - 1) * (1 - i / data.length) ** 2;
      }
      context.onstatechange = () => { if (bank) announce(); };
    }
    await context.resume();
    if (!preparePhrase) {
      preparePhrase = Promise.all([context.audioWorklet.addModule('./jungle-phrase.js?v=av-89'), context.audioWorklet.addModule('./bitcrusher.js?v=limits-80')]).then(() => {
        phraseNode = new AudioWorkletNode(context, 'jungle-phrase', {
          numberOfInputs: 0, outputChannelCount: [2]
        });
        phraseNode.port.onmessage = ({ data }) => {
          if (data.epoch !== phraseEpoch) return;
          if (data.type === 'position') playback = data;
          if (data.type === 'playing') playback = { index: data.index, phase: 0, beats: data.beats, time: context.currentTime };
          if (data.type === 'beat') onBeat?.(data.beat);
          if (data.type === 'queued') onQueued(data.index, data.beats);
          if (data.type === 'playing') onChop(data.index, data.beats, data.clip);
        };
        updatePhraseParameters();
        phraseNode.port.postMessage({ type: 'performance', ...performance });
      }).catch(error => {
        preparePhrase = null;
        throw error;
      });
    }
    await preparePhrase;
    if (enabled && !graph) connectGraph();
    if (file || (!bank && !busy)) await load(file);
    else announce();
  }

  function connectGraph() {
    graph = createGraph();
    phraseNode.connect(graph.filter);
  }

  function setEnabled(next) {
    enabled = next;
    if (!enabled) clear();
    else if (phraseNode && !graph) connectGraph();
  }

  function stop() {
    phraseEpoch++;
    playback = null;
    phraseNode?.port.postMessage({ type: 'stop' });
    onChop(null);
  }

  function playChop(index, animation) {
    const clip = bank?.chops[index];
    if (!graph || context.state !== 'running' || !clip) return false;
    phraseNode.port.postMessage({
      type: 'play', index, clip: animation, epoch: phraseEpoch, rate: clip.sampleRate, beats: bank.grid[index][1],
      channels: Array.from({ length: clip.numberOfChannels }, (_, channel) => clip.getChannelData(channel))
    });
    return true;
  }

  function playOneShot(clip) {
    if (!graph || context.state !== 'running' || !clip) return false;
    const voice = context.createBufferSource();
    voice.buffer = clip;
    voice.connect(graph.filter);
    voices.add(voice);
    voice.onended = () => { voice.disconnect(); voices.delete(voice); };
    voice.start();
    return true;
  }

  function playHit(index) {
    const played = playOneShot(bank?.hits[index]);
    if (played && index === 0 && volume > 0) {
      kick = Math.min(1, volume * 1.75);
      kickCooldown = 0.16;
    }
    return played;
  }

  function createGlitchNoise() {
    const rate = context.sampleRate;
    const frames = Math.round(rate * 2.4);
    const overlap = Math.round(rate * 0.04);
    const noise = context.createBuffer(1, frames, rate);
    const samples = noise.getChannelData(0);
    const raw = new Float32Array(frames + overlap);
    let filtered = 0, low = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      filtered += (white - filtered) * 0.32;
      low += (filtered - low) * 0.065;
      raw[i] = 0.20 * white + 1.1 * (filtered - low) + 0.45 * low;
    }
    for (let i = 0; i < frames; i++) {
      const blend = Math.min(1, i / overlap);
      const value = i < overlap ? raw[frames + i] * (1 - blend) + raw[i] * blend : raw[i];
      const swell = 0.53 + 0.14 * Math.sin(2 * Math.PI * i / frames);
      samples[i] = value * swell;
    }
    return noise;
  }

  function stopGlitch() {
    clearTimeout(glitchStopTimer);
    const voice = glitchVoice;
    glitchVoice = null;
    if (!voice) return;
    voice.source.stop();
    voice.source.disconnect();
    voice.envelope.disconnect();
  }

  function rampGlitch(target, seconds) {
    const voice = glitchVoice;
    const now = context.currentTime;
    const progress = Math.min(1, (now - voice.start) / (voice.end - voice.start));
    const level = voice.from + (voice.to - voice.from) * progress;
    voice.envelope.gain.cancelScheduledValues(now);
    voice.envelope.gain.setValueAtTime(level, now);
    voice.envelope.gain.linearRampToValueAtTime(target, now + seconds);
    Object.assign(voice, { from: level, to: target, start: now, end: now + seconds });
  }

  function setGlitchHeld(held) {
    if (!graph || context.state !== 'running' || held === glitchHeld) return;
    glitchHeld = held;
    if (!held) {
      if (!glitchVoice) return;
      rampGlitch(0, 0.5);
      glitchStopTimer = setTimeout(stopGlitch, 520);
      return;
    }

    clearTimeout(glitchStopTimer);
    if (!glitchVoice) {
      glitchNoise ??= createGlitchNoise();
      const source = context.createBufferSource();
      const envelope = context.createGain();
      source.buffer = glitchNoise;
      source.loop = true;
      envelope.gain.value = 0;
      source.connect(envelope).connect(master);
      const now = context.currentTime;
      glitchVoice = { source, envelope, from: 0, to: 0, start: now, end: now + 0.001 };
      source.start();
    }
    rampGlitch(0.25, 0.045);
  }

  function setPerformance(next = { speed: 1, pitch: 0, stutter: false, retrigger: false, reverse: false }) {
    if (next.speed === performance.speed && (next.pitch ?? 0) === (performance.pitch ?? 0) && next.stutter === performance.stutter && (next.stutterBeats ?? .5) === (performance.stutterBeats ?? .5) && next.retrigger === performance.retrigger && (next.retriggerBeats ?? .5) === (performance.retriggerBeats ?? .5) && Boolean(next.reverse) === Boolean(performance.reverse)) return;
    performance = next;
    phraseNode?.port.postMessage({ type: 'performance', ...performance });
  }

  function updatePhraseParameters() {
    phraseNode?.port.postMessage({ type: 'parameters', tempo: bpm / bankTempo });
  }

  function setEffects(values, bitcrusher = 0) {
    const next = effectValues(values);
    next.bitcrusher = bitcrusher;
    if (graph) {
      const now = context.currentTime;
      const parameters = [
        ['filter', graph.filter.frequency], ['reverb', graph.reverbMix.gain],
        ['delay', graph.delayMix.gain], ['feedback', graph.feedback.gain], ['bitcrusher', graph.crusher.parameters.get('amount')]
      ];
      for (const [name, param] of parameters) {
        if (next[name] === effects[name]) continue;
        const releasing = name === 'filter' ? next[name] > effects[name] : next[name] < effects[name];
        const timeConstant = releasing ? 0.24 : 0.045;
        param.setTargetAtTime(name === 'reverb' ? 1.65 * next.reverb : next[name], now, timeConstant);
        if (name === 'reverb') graph.dryMix.gain.setTargetAtTime(1 - 0.12 * next.reverb, now, timeConstant);
      }
    }
    effects = next;
    return effects;
  }

  function setTempo(value) {
    bpm = value;
    updatePhraseParameters();
    if (graph) graph.delay.delayTime.setTargetAtTime(dottedDelay(bpm), context.currentTime, 0.06);
  }

  function setVolume(value) {
    volume = value;
    if (master) master.gain.setTargetAtTime(volume, context.currentTime, 0.035);
  }

  function reaction(seconds) {
    if (!graph || context.state !== 'running') return { bass: 0, flash: 0, kick: 0, frame: 1, blur: 0, level: 0, saturationOnset: false };
    analyser.getByteFrequencyData(spectrum);
    const hzPerBin = context.sampleRate / analyser.fftSize;
    const lows = Math.max(3, Math.floor(180 / hzPerBin) + 1);
    let low = 0, energy = 0;
    const bins = Math.min(spectrum.length, Math.floor(6500 / hzPerBin));
    for (let i = 1; i < bins; i++) {
      energy += spectrum[i] ** 2;
      if (i < lows) low += spectrum[i] ** 2;
    }
    const level = Math.sqrt(energy / Math.max(1, bins - 1)) / 255;
    const lowLevel = level > 0.03 ? Math.sqrt(low / (lows - 1)) / 255 : 0;
    const onset = Math.max(0, level - prior - 0.035);
    const frame = audioFrame(spectrum, hzPerBin);
    bass = Math.max(lowLevel, bass * Math.exp(-seconds / 0.12));
    flash = Math.max(Math.min(1, onset * 3.3), flash * Math.exp(-seconds / 0.09));
    prior = level;
    kick *= Math.exp(-seconds / 0.115);
    kickCooldown = Math.max(0, kickCooldown - seconds);
    const lowRise = lowLevel - priorLow;
    if (volume > 0 && kickCooldown === 0 && lowLevel > 0.48 && lowRise > 0.075 &&
        frame === 0) {
      kick = Math.max(kick, Math.min(1, lowRise * 3.1));
      kickCooldown = 0.16;
    }
    priorLow = lowLevel;
    if (kick < 0.005 || volume === 0) kick = 0;
    if (bass < 0.005) bass = 0;
    if (flash < 0.005) flash = 0;
    saturationMeter.getFloatTimeDomainData(waveform);
    let nearClip = 0;
    for (const sample of waveform) if (Math.abs(sample) >= 0.985) nearClip++;
    const congested = volume > 0 && nearClip / waveform.length >= (saturated ? 0.003 : 0.009);
    const saturationOnset = congested && !saturated;
    saturated = congested;

    let sub = 0;
    for (let i = 1; i * hzPerBin <= 80; i++) sub = Math.max(sub, spectrum[i] / 255);
    const deep = volume > 0 && frame === 0 && sub > (deepBass ? 0.66 : 0.78);
    blur *= Math.exp(-seconds / 0.105);
    if (deep && !deepBass) blur = Math.min(1, 0.75 + (sub - 0.78) * 3);
    if (volume === 0 || blur < 0.008) blur = 0;
    deepBass = deep;
    return { bass, flash, kick, frame, blur, level, saturationOnset };
  }

  function getPlayback() {
    if (!playback || !context) return null;
    const elapsed = Math.max(0, context.currentTime - playback.time);
    return { index: playback.index, phase: ((playback.phase + elapsed * bpm * performance.speed * (performance.reverse ? -1 : 1) / (60 * playback.beats)) % 1 + 1) % 1 };
  }
  function getVisualPerformance() {
    const effect = performance.stutter ? 'stutter' : performance.retrigger ? 'retrigger' : null;
    if (!effect || !playback || context?.state !== 'running' || playback.effect !== effect) return null;
    const beats = effect === 'stutter' ? performance.stutterBeats ?? .5 : performance.retriggerBeats ?? .5;
    if (playback.effectBeats !== beats) return null;
    const duration = beats * 60 / bpm;
    const elapsed = Math.max(0, context.currentTime - playback.time);
    const progress = playback.effectProgress + elapsed / duration;
    return { effect, version: playback.effectVersion, cycle: playback.effectCycle + Math.floor(progress), progress: progress % 1, duration };
  }

  async function togglePause() {
    if (!context) return;
    if (context.state === 'running') await context.suspend();
    else await context.resume();
    announce();
  }
  return { getVisualPerformance, setPerformance, togglePause, isPaused: () => context?.state === 'suspended', getPlayback, getBank: () => bank, activate, setEnabled, playChop, playHit, setGlitchHeld, stop, setEffects, setTempo, setVolume, reaction };
}

