class JunglePhrase extends AudioWorkletProcessor {
  channels = null;
  index = null;
  pending = null;
  frame = 0;
  phase = 0;
  grains = [];
  tempo = 1;
  speed = 1;
  pitchFactor = 1;
  stutter = false;
  stutterBeats = .5;
  retrigger = false;
  retriggerBeats = .5;
  stutterStart = 0;
  retriggerStart = 0;
  reverse = false;
  beatCount = 0;
  epoch = 0;
  visualVersion = 0;
  visualCycle = 0;
  visualProgress = 0;
  last = [0, 0];
  carry = [0, 0];
  fade = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      if (data.type === 'parameters') {
        this.tempo = data.tempo;
      } else if (data.type === 'performance') {
        const visualChanged = Boolean(data.stutter) !== this.stutter || Boolean(data.retrigger) !== this.retrigger ||
          (data.stutterBeats ?? .5) !== this.stutterBeats || (data.retriggerBeats ?? .5) !== this.retriggerBeats || Boolean(data.reverse) !== this.reverse;
        if (visualChanged) { this.visualVersion++; this.visualCycle = this.visualProgress = 0; }
        if (Boolean(data.reverse) !== this.reverse) {
          this.beginFade(); this.grains = []; this.stutterStart = this.phase;
        }
        this.reverse = Boolean(data.reverse);
        this.speed = 1;
        const pitchFactor = 2 ** ((data.pitch === -7 || data.pitch === 7 ? data.pitch : 0) / 12);
        if (pitchFactor !== this.pitchFactor) { this.beginFade(); this.grains = []; }
        this.pitchFactor = pitchFactor;
        if (data.stutter && !this.stutter) this.stutterStart = this.phase;
        if (data.retrigger && !this.retrigger && this.channels) {
          this.beginFade(); this.retriggerStart = this.reverse ? 1 - 1 / this.channels[0].length : 0; this.phase = this.retriggerStart; this.grains = [];
        }
        const stutterBeats = [1, .5, .25, .125].includes(data.stutterBeats) ? data.stutterBeats : .5;
        if (this.stutter && data.stutter && stutterBeats !== this.stutterBeats) {
          this.beginFade(); this.grains = []; this.stutterStart = this.phase;
        }
        this.stutterBeats = stutterBeats;
        this.stutter = Boolean(data.stutter);
        const retriggerBeats = [1, .5, .25, .125].includes(data.retriggerBeats) ? data.retriggerBeats : .5;
        if (this.retrigger && data.retrigger && retriggerBeats !== this.retriggerBeats) { this.beginFade(); this.grains = []; }
        this.retriggerBeats = retriggerBeats;
        this.retrigger = Boolean(data.retrigger) && !this.stutter;
      } else if (data.type === 'play') {
        if (!this.channels || data.index === this.index) this.startPhrase(data);
        else {
          this.pending = data;
          this.port.postMessage({ type: 'queued', index: data.index, beats: data.beats, epoch: data.epoch });
        }
      } else if (data.type === 'stop') {
        this.beginFade();
        this.channels = this.pending = this.index = null;
        this.grains = [];
        this.beatCount = 0;
      }
    };
  }

  startPhrase(data) {
    const first = this.channels === null;
    this.visualVersion++; this.visualCycle = this.visualProgress = 0;
    this.beginFade();
    this.pending = null;
    this.epoch = data.epoch;
    this.index = data.index;
    this.channels = data.channels;
    this.ratio = data.rate / sampleRate;
    this.beats = data.beats;
    this.frame = 0;
    this.phase = this.stutterStart = this.retriggerStart = this.reverse ? 1 - 1 / this.channels[0].length : 0;
    this.grains = [];
    this.port.postMessage({ type: 'playing', index: data.index, beats: data.beats, clip: data.clip, epoch: data.epoch });
    if (first) this.sendBeat();
  }

  sendBeat() {
    this.port.postMessage({ type: 'beat', beat: this.beatCount, epoch: this.epoch });
  }

  beginFade() {
    this.carry = this.last.slice();
    this.fade = 1;
  }

  process(_, [output]) {
    if (!this.channels && this.fade <= 0) return true;
    const fadeStep = 1 / Math.round(sampleRate * 0.002);
    const hop = Math.round(sampleRate * 0.018);
    for (let i = 0; i < output[0].length; i++) {
      let switchNow = false;
      if (this.channels) switchNow = this.renderSample(output, i, hop);
      for (let channel = 0; channel < output.length; channel++) {
        output[channel][i] = output[channel][i] * (1 - this.fade) + this.fade * this.carry[channel];
        this.last[channel] = output[channel][i];
      }
      this.fade = Math.max(0, this.fade - fadeStep);
      if (switchNow) this.startPhrase(this.pending);
    }
    if (this.channels && (this.frame % Math.round(sampleRate / 30)) < output[0].length) {
      this.port.postMessage({ type: 'position', index: this.index, phase: this.phase, beats: this.beats, speed: this.speed,
        effect: this.stutter ? 'stutter' : this.retrigger ? 'retrigger' : null,
        effectBeats: this.stutter ? this.stutterBeats : this.retriggerBeats,
        effectVersion: this.visualVersion, effectCycle: this.visualCycle, effectProgress: this.visualProgress,
        time: currentTime + output[0].length / sampleRate, epoch: this.epoch });
    }
    return true;
  }

  renderSample(output, i, hop) {
    const length = this.channels[0].length;
    const direction = this.reverse ? -1 : 1;
    const speed = this.ratio * this.tempo * this.speed * direction;
    const pitchStep = this.ratio * this.pitchFactor * direction;
    const loopAdvance = (175 * this.tempo * this.speed) / (60 * sampleRate * this.beats);
    if (!this.grains.length || this.frame % hop === 0) {
      this.grains.push({ position: this.phase * length, age: 0 });
    }
    let total = 0;
    for (const grain of this.grains) {
      const gain = grain.age < hop ? grain.age / hop : 2 - grain.age / hop;
      const position = (grain.position % length + length) % length;
      const first = Math.floor(position);
      const fraction = position - first;
      for (let channel = 0; channel < output.length; channel++) {
        const data = this.channels[channel % this.channels.length];
        output[channel][i] += gain * (data[first] + (data[(first + 1) % length] - data[first]) * fraction);
      }
      total += gain;
      grain.position += pitchStep;
      grain.age++;
    }
    const unity = Math.abs(speed - pitchStep) < 0.00001;
    for (let channel = 0; channel < output.length; channel++) {
      if (unity || total < 0.001) {
        const position = this.phase * length;
        const first = Math.min(length - 1, Math.floor(position));
        const data = this.channels[channel % this.channels.length];
        output[channel][i] = data[first] + (data[(first + 1) % length] - data[first]) * (position - first);
      } else {
        output[channel][i] /= total;
      }
    }
    if (this.grains[0]?.age >= hop * 2) this.grains.shift();
    let next = this.phase + loopAdvance * direction;
    if (this.stutter) {
      const slice = this.stutterBeats / this.beats; // left stick selects quarter through thirty-second notes
      const relative = ((this.phase - this.stutterStart) * direction + 1) % 1;
      if (relative + loopAdvance >= slice) { this.beginFade(); this.grains = []; this.visualCycle++; }
      next = (this.stutterStart + direction * ((relative + loopAdvance) % slice) + 1) % 1;
    } else if (this.retrigger) {
      const slice = this.retriggerBeats / this.beats; // left stick selects the rhythmic restart interval
      const relative = ((this.phase - this.retriggerStart) * direction + 1) % 1;
      if (relative + loopAdvance >= slice) { this.beginFade(); this.grains = []; this.visualCycle++; }
      next = (this.retriggerStart + direction * ((relative + loopAdvance) % slice) + 1) % 1;
    }
    const end = next >= 1 || next < 0;
    if (end || Math.floor(next * this.beats) !== Math.floor(this.phase * this.beats)) {
      this.beatCount++;
      this.sendBeat();
    }
    const boundary = end ||
      Math.floor(next * this.beats / 4) !== Math.floor(this.phase * this.beats / 4);
    this.phase = (next % 1 + 1) % 1;
    if (this.stutter || this.retrigger) {
      const start = this.stutter ? this.stutterStart : this.retriggerStart;
      const interval = (this.stutter ? this.stutterBeats : this.retriggerBeats) / this.beats;
      this.visualProgress = (((this.phase - start) * direction + 1) % 1) % interval / interval;
    }
    this.frame++;
    return Boolean(this.pending && boundary);
  }
}

registerProcessor('jungle-phrase', JunglePhrase);
