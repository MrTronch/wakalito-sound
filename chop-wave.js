const ns = 'http://www.w3.org/2000/svg';
function element(tag, attrs) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
export function createChopWave() {
  let bank = null, shade, cursor, playedClip, group, region;
  function build(next) {
    bank = next;
    const svg = document.getElementById('break-wave-svg');
    svg.replaceChildren();
    if (!bank?.source) { shade = cursor = playedClip = group = null; return; }
    const source = bank.source;
    const channels = Array.from({ length: source.numberOfChannels }, (_, i) => source.getChannelData(i));
    let path = '';
    for (let x = 0; x < 1200; x++) {
      const first = Math.floor(x * source.length / 1200), end = Math.max(first + 1, Math.floor((x + 1) * source.length / 1200));
      let low = 0, high = 0;
      for (const data of channels) for (let i = first; i < end; i++) { low = Math.min(low, data[i] || 0); high = Math.max(high, data[i] || 0); }
      path += `M${x + .5},${(65 - high * 56).toFixed(2)}V${(65 - low * 56).toFixed(2)}`;
    }
    const defs = element('defs', {}), clip = element('clipPath', { id: 'wave-played' });
    playedClip = element('rect', { x: 0, y: 0, width: 0, height: 130 });
    clip.append(playedClip); defs.append(clip); svg.append(defs);
    svg.append(element('path', { d: path, fill: 'none', stroke: '#ffffff', 'stroke-width': '.6', 'vector-effect': 'non-scaling-stroke' }));
    group = element('g', { display: 'none' });
    region = element('rect', { y: 0, height: 130, fill: '#17421d', 'fill-opacity': '.65' });
    shade = element('rect', { y: 0, height: 130, fill: '#84ff57', 'fill-opacity': '.18' });
    cursor = element('path', { stroke: '#84ff57', 'stroke-width': '.8', 'vector-effect': 'non-scaling-stroke' });
    group.append(region, shade, element('path', { d: path, fill: 'none', stroke: '#84ff57', 'stroke-width': '.65', 'vector-effect': 'non-scaling-stroke', 'clip-path': 'url(#wave-played)' }), cursor);
    svg.append(group);
  }
  function update(nextBank, tempo, playback) {
    if (nextBank !== bank) build(nextBank);
    if (!group) return;
    const range = playback && bank.grid[playback.index];
    group.setAttribute('display', range ? '' : 'none');
    if (!range) return;
    const scale = 60 / tempo / bank.source.duration * 1200;
    const start = range[0] * scale, width = range[1] * scale * playback.phase;
    region.setAttribute('x', start); region.setAttribute('width', range[1] * scale);
    shade.setAttribute('x', start); shade.setAttribute('width', width);
    playedClip.setAttribute('x', start); playedClip.setAttribute('width', width);
    cursor.setAttribute('d', `M${start + width},0V130`);
  }
  return { update, playing() {}, waiting() {} };
}
