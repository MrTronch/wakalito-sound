class JunglePhrase extends AudioWorkletProcessor {
  channels = null;
  index = null;
  pending = null;
  frame = 0;
  phase = 0;
  grains = [];
  tempo = 1;
  beatCount = 0;
  epoch = 0;
  last = [0, 0];
  carry = [0, 0];
  fade = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      if (data.type === 'parameters') {
        this.tempo = data.tempo;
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
    this.beginFade();
    this.pending = null;
    this.epoch = data.epoch;
    this.index = data.index;
    this.channels = data.channels;
    this.ratio = data.rate / sampleRate;
    this.beats = data.beats;
    this.phase = this.frame = 0;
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
        output[channel][i] += this.fade * this.carry[channel];
        this.last[channel] = output[channel][i];
      }
      this.fade = Math.max(0, this.fade - fadeStep);
      if (switchNow) this.startPhrase(this.pending);
    }
    if (this.channels && (this.frame % Math.round(sampleRate / 30)) < output[0].length) {
      this.port.postMessage({ type: 'position', index: this.index, phase: this.phase, beats: this.beats,
        time: currentTime + output[0].length / sampleRate, epoch: this.epoch });
    }
    return true;
  }

  renderSample(output, i, hop) {
    const length = this.channels[0].length;
    const speed = this.ratio * this.tempo;
    const pitchStep = this.ratio;
    const loopAdvance = (175 * this.tempo) / (60 * sampleRate * this.beats);
    if (this.frame % hop === 0) {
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
    if (this.grains[0].age >= hop * 2) this.grains.shift();
    const next = this.phase + loopAdvance;
    const end = next >= 1;
    if (end || Math.floor(next * this.beats) > Math.floor(this.phase * this.beats)) {
      this.beatCount++;
      this.sendBeat();
    }
    const boundary = end ||
      Math.floor(next * this.beats / 4) > Math.floor(this.phase * this.beats / 4);
    this.phase = next % 1;
    this.frame++;
    return Boolean(this.pending && boundary);
  }
}

registerProcessor('jungle-phrase', JunglePhrase);
