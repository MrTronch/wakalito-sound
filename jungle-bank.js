export const bankTempo = 175;
export const sourceName = '669926__harrisonlace__break_venetian_175bpm.wav';
export const localSourceName = sourceName;

// The first kick starts at sample zero. The source contains 32 beats at 175 BPM.
export const phrases = [
  [0, 4, '01 · Entrada'], [4, 4, '02 · Contratiempo'],
  [8, 4, '03 · Respuesta'], [12, 4, '04 · Redoble'],
  [16, 4, '05 · Entrada B'], [20, 4, '06 · Síncopa'],
  [24, 4, '07 · Respuesta B'], [28, 4, '08 · Cierre'],
  [14, 2, '09 · Redoble corto'], [30, 2, '10 · Cierre corto']
];
export const samples = phrases.map(([, beats, label]) => label + ' · ' + beats + 'T');
export const hits = ['Kick', 'Tarola', 'Hi-hat cerrado', 'Hi-hat abierto', 'Clap', 'Rimshot'];
export const defaultHit = name => ({ bighead: 0, horns: 1, bignose: 2, 'lil head': 3, 'wow 1': 4, 'wow 2': 5 }[name] ?? 0);

function percussion(context, kind) {
  const duration = { closed: .09, open: .42, clap: .24, rim: .085 }[kind];
  const result = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const data = result.getChannelData(0);
  let seed = 71237, previous = 0, low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / result.sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const high = (noise - previous) * .5;
    previous = noise;
    low += (noise - low) * .22;
    let value;
    if (kind === 'closed' || kind === 'open') {
      const metallic = Math.sin(2*Math.PI*6200*t) * Math.sin(2*Math.PI*8930*t);
      value = (high * .65 + metallic * .16) * Math.exp(-t / (kind === 'closed' ? .018 : .115));
    } else if (kind === 'clap') {
      let envelope = 0;
      for (const start of [0, .012, .026]) if (t >= start) envelope += Math.exp(-(t-start)/.007) * .32;
      if (t >= .038) envelope += Math.exp(-(t-.038)/.045) * .4;
      value = (noise - low) * envelope;
    } else {
      value = (Math.sin(2*Math.PI*1850*t) + .55*Math.sin(2*Math.PI*790*t)) * .32 * Math.exp(-t/.012) + high*.2*Math.exp(-t/.003);
    }
    data[i] = value * Math.min(1, t/.0005) * Math.min(1, (duration-t)/.004);
  }
  return result;
}

export function sliceBank(context, source) {
  const rate = source.sampleRate;
  const framesPerBeat = rate * 60 / bankTempo;
  const beatCount = Math.round(source.length / framesPerBeat);
  if (beatCount < 16 || Math.abs(source.length - beatCount * framesPerBeat) > rate * 0.015) {
    throw new Error('El WAV debe contener al menos 16 tiempos completos a 175 BPM');
  }
  const channels = Array.from({ length: source.numberOfChannels }, (_, i) => source.getChannelData(i));
  function cut(start, duration, tail) {
    const first = Math.round(start * framesPerBeat);
    const frames = Math.round(duration * rate);
    const result = context.createBuffer(channels.length, frames, rate);
    const fadeIn = Math.max(1, Math.round(rate * 0.0003));
    const fadeOut = Math.max(1, Math.round(rate * tail));
    channels.forEach((channel, index) => {
      const target = result.getChannelData(index);
      for (let i = 0; i < frames; i++) {
        target[i] = (channel[first + i] ?? 0) * Math.min(1, i / fadeIn, (frames - i - 1) / fadeOut);
      }
    });
    return result;
  }
  let grid = phrases.map(([start, beats]) => [start, beats]);
  if (beatCount % 10 === 0) {
    const beats = beatCount / 10;
    grid = Array.from({ length: 10 }, (_, index) => [index * beats, beats]);
  } else if (beatCount !== 32) {
    grid = Array.from({ length: 10 }, (_, index) => {
      const beats = index < 6 && beatCount >= 24 ? 4 : 2;
      return [Math.round(index * (beatCount - 4) / 9), beats];
    });
  }
  return {
    grid,
    chops: grid.map(([start, beats]) => cut(start, beats * 60 / bankTempo, 0.0015)),
    hits: [cut(0, 0.15, 0.012), cut(1, 0.155, 0.012), ...['closed', 'open', 'clap', 'rim'].map(kind => percussion(context, kind))]
  };
}

export function decodeFloatWav(context, bytes) {
  const view = new DataView(bytes);
  const tag = offset => view.getUint32(offset, false);
  if (view.byteLength < 12 || tag(0) !== 0x52494646 || tag(8) !== 0x57415645) return null;
  let format, data;
  for (let offset = 12; offset + 8 <= view.byteLength;) {
    const start = offset + 8;
    const size = view.getUint32(offset + 4, true);
    if (start + size > view.byteLength) break;
    if (tag(offset) === 0x666d7420 && size >= 16) format = start;
    if (tag(offset) === 0x64617461) data = { start, size };
    if (format && data) break;
    offset = start + size + (size % 2);
  }
  if (!format || !data || view.getUint16(format, true) !== 3 || view.getUint16(format + 14, true) !== 32) return null;
  const channels = view.getUint16(format + 2, true);
  const rate = view.getUint32(format + 4, true);
  const stride = view.getUint16(format + 12, true);
  if (channels < 1 || channels > 32 || stride !== channels * 4 || rate < 3000 || rate > 384000) return null;
  const frames = Math.floor(data.size / stride);
  if (!frames) return null;
  const buffer = context.createBuffer(channels, frames, rate);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      const sample = view.getFloat32(data.start + i * stride + channel * 4, true);
      samples[i] = Number.isFinite(sample) ? sample : 0;
    }
  }
  return buffer;
}
