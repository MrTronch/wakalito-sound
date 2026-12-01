const $ = id => document.getElementById(id);
const labels = {0:'×',1:'○',2:'□',3:'△',4:'L1',5:'R1',6:'L2',7:'R2',8:'SHARE',9:'OPTIONS',12:'↑',13:'↓',14:'←',15:'→'};
const positions = [[6,188,54],[7,452,54],[4,188,100],[5,452,100],[12,168,150],[13,168,218],[14,134,184],[15,202,184],[3,472,150],[0,472,218],[2,438,184],[1,506,184],[8,220,142],[9,420,142]];
$('guide-buttons').innerHTML = positions.map(([key,x,y]) => `<g class="guide-button" data-key="${key}">${key>=4&&key<=9?`<rect x="${x-25}" y="${y-15}" width="50" height="30" rx="8"/>`:`<circle cx="${x}" cy="${y}" r="17"/>`}<text x="${x}" y="${y+5}" ${key===8||key===9?'class="tiny-label"':''}>${labels[key]}</text></g>`).join('');
let signature = '';
export function updateControllerGuide(mode, pads, buttonNames, soundName, physical, touchpad, inputType = 'gamepad', octave = 0) {
  const next = JSON.stringify([inputType,octave,mode,pads.map(p=>[p.key,p.name,p.note,p.chop,p.hit]),touchpad]);
  if (next !== signature) {
    signature = next;
    const vj = mode === 'vj';
    const midiInput = inputType === 'midi';
    document.querySelector('.controller-art').hidden = midiInput;
    document.querySelector('.guide-layout').classList.toggle('midi-input-guide', midiInput);
    document.querySelector('.guide-eyebrow').textContent = midiInput ? 'GUÍA DE ENTRADA · MIDI' : 'GUÍA DEL MANDO · PS4';
    $('controller-title').textContent = midiInput ? 'Tus pads, tus notas.' : 'Tu mando, tu instrumento.';
    $('guide-mode').textContent = vj ? 'VJ Game' : mode === 'jungle' ? 'Jungle' : 'MIDI';
    $('guide-list-title').textContent = vj ? 'Controla el recorrido' : 'Botones y sonidos';
    const entries = midiInput ? pads.map(p=>['Nota ' + (p.note + 12 * octave), p.name]) : vj ? [['← / →','Cambiar de carril'],['×','Saltar'],['○','Rodar'],['□','Romper cajas'],['L1','Malla deformada'],['R1','Malla normal']] : pads.filter(p=>!p.key.includes('+')).map(p=>[buttonNames[p.key]||p.key,p.name]);
    $('guide-bindings').classList.toggle('midi-note-layout', midiInput);
    $('guide-bindings').replaceChildren(...entries.map(([key,name],index)=>{const row=document.createElement('div');if(midiInput) row.style.order=String((3-Math.floor(index/4))*4+index%4);const k=document.createElement('kbd');k.textContent=key;const label=document.createElement('span');label.textContent=name;row.append(k,label);return row;}));
    const combos = midiInput ? [] : vj ? [['× + ×','Doble salto en el aire']] : pads.filter(p=>p.key.includes('+')).map(p=>[buttonNames[p.key]||p.key,p.name + (mode==='jungle'?' · '+soundName(p):'')]);
    if(mode==='jungle' && !midiInput) combos.push(['L3 + R3','Reverse mientras mantienes'],['△ + ↓','Pitch −7 · quinta abajo'],['△ + ↑','Pitch +7 · quinta arriba'],['X + ○','Stutter · stick izquierdo ↑ rápido / ↓ lento'],['X + □','Retrigger · stick izquierdo ↑ rápido / ↓ lento'],['OPTIONS','Detener chop'],['OPTIONS + L1 / R1','Cambiar encuadre'],['R3','Vuelta de cámara']);
    $('guide-combos').replaceChildren(...combos.map(([key,name])=>{const row=document.createElement('p');const k=document.createElement('kbd');k.textContent=key;row.append(k,document.createTextNode(name));return row;}));
    $('guide-sticks').textContent = midiInput ? 'Siete CC controlan Reverb, Delay, Filtro, Feedback, Bitcrusher, Tempo y Volumen. Usa el octavador para las notas y Mapear CC para asignar las perillas.' : vj ? 'Stick izquierdo: cambiar de carril. Stick derecho: interferencia visual y retardo RGB. Toca un control para tomar el mando de la partida automática.' : mode==='jungle' ? 'Izquierdo: reverb (X) y delay (Y). Derecho: filtro (X), feedback (Y) y efectos visuales. Touchpad: BPM (X) y bitcrusher (Y); clic para marcar el tempo y girar la cámara.' : 'Los sticks y el touchpad envían los CC configurados en Controles. OPTIONS + ↑ / ↓ cambia la octava.';
    document.querySelector('.touch-label').textContent = vj ? 'VJ GAME' : 'TOUCHPAD';
    document.querySelector('.touch-surface').classList.toggle('inactive',vj);
    document.querySelector('.micro-label').textContent = vj ? 'AUTO / MANUAL' : mode==='jungle' ? 'BPM / CRUSH' : 'MIDI CC';
  }
  document.querySelectorAll('.guide-button').forEach(el=>el.classList.toggle('pressed',physical.has(el.dataset.key)));
}
