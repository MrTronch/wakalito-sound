class JungleBitcrusher extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
  amount = 0;
  smoothing = 1 - Math.exp(-1 / (sampleRate * .015));
  phase = 0;
  held = [];
  process([input], [output], parameters) {
    const target = parameters.amount[0] * 0.75;
    for (let i = 0; i < output[0].length; i++) {
      this.amount += (target - this.amount) * this.smoothing;
      const amount = this.amount;
      const steps = 2 ** (16 - amount * 12);
      const hold = 1 + Math.floor(amount * 31);
      const capture = this.phase++ >= hold - 1;
      if (capture) this.phase = 0;
      for (let channel = 0; channel < output.length; channel++) {
        const sample = input[channel % Math.max(1, input.length)]?.[i] ?? 0;
        if (amount < .0001) { output[channel][i] = sample; this.held[channel] = sample; }
        else {
          if (capture || this.held[channel] === undefined) this.held[channel] = Math.round(sample * steps) / steps;
          output[channel][i] = sample * (1 - amount) + this.held[channel] * amount;
        }
      }
    }
    return true;
  }
}
registerProcessor('jungle-bitcrusher', JungleBitcrusher);
