export const spacing = 8;
export const hitSpeed = 1.6;
export const hitDuration = 21 / 24;
export const cubeSize = 2.05;
export const runClipSpeed = 0.86;
export const damageSpeed = 1.15;
export const boulderDamagePhase = 0.16;
const laneWidth = 2.4;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const runnerSpeed = bpm => 5.55 + clamp(((bpm || 120) - 120) / 65, -1, 1) * 1.25;

export function runnerRow(index) {
  const seed = (Math.imul(index + 1, 2654435761) >>> 0) / 4294967296;
  const gap = index >= 3 && (index % 5 === 3 || index % 7 === 5) ? 2.2 + seed * 0.85 : 0;
  return {
    pickupLane: index >= 1 && (gap || index % 3 === 1) ? (index % 2 ? -1 : 1) : null,
    gap, index, at: index * spacing, lane: Math.floor(seed * 3) - 1,
    height: index < 2 || gap ? 0 : cubeSize,
    width: cubeSize, depth: cubeSize
  };
}

export function createRunner() {
  let distance = 0, x = 0, y = 0, velocity = 0, grounded = true;
  let lane = 0, targetLane = 0, jumps = 0, boulderGap = 8.5;
  const collected = new Set(), smashed = new Set();
  let debris = null, pickupBurst = null, forwardImpulse = 0;
  function reset() {
    collected.clear();
    smashed.clear();
    debris = pickupBurst = null;
    forwardImpulse = 0;
    distance = x = y = velocity = lane = targetLane = 0;
    grounded = true;
    jumps = 0;
    boulderGap = 8.5;
  }
  function step(seconds, input, bpm) {
    targetLane = clamp(targetLane + input.lane, -1, 1);
    lane += (targetLane - lane) * (1 - Math.exp(-seconds * 10));
    x = lane * laneWidth;
    const jumped = input.jump && jumps < 2 && (jumps > 0 || y >= -0.3);
    if (jumped) {
      jumps++;
      velocity = 6.8;
      grounded = false;
    }
    const speed = runnerSpeed(bpm);
    const travel = distance + speed * seconds + forwardImpulse * 0.19 * (1 - Math.exp(-seconds / 0.19));
    forwardImpulse *= Math.exp(-seconds / 0.19);
    const row = runnerRow(Math.round(travel / spacing));
    const closeX = Math.abs(x - row.lane * laneWidth) < row.width / 2 + 0.12;
    const hit = Boolean(input.hit && grounded);
    if (debris) {
      debris.age += seconds;
      if (debris.age >= 0.72) debris = null;
    }
    if (hit && closeX && row.height > 0 &&
        !smashed.has(row.index) && row.at >= distance && row.at - row.depth / 2 - distance < 1.55) {
      smashed.add(row.index);
      for (const index of smashed) if (index < row.index - 6) smashed.delete(index);
      debris = { row, age: 0 };
    }
    const solid = row.height > 0 && !smashed.has(row.index);
    const previousY = y;
    velocity -= 16 * seconds;
    y += velocity * seconds;
    const inside = Math.abs(travel - row.at) <= row.depth * 0.5;
    const overGap = row.gap > 0 && Math.abs(travel - row.at) < row.gap / 2;
    const onTop = solid && inside && closeX && previousY >= row.height && y <= row.height && velocity < 0;
    if (closeX && solid && distance <= row.at - row.depth * 0.5 &&
        travel >= row.at - row.depth * 0.5 && Math.min(previousY, y) < row.height - 0.05) {
      distance = row.at - row.depth * 0.5 - 0.001;
    } else distance = travel;
    grounded = onTop || (!overGap && y <= 0 && previousY >= -0.05);
    if (grounded) {
      y = onTop ? row.height : 0;
      velocity = 0;
      jumps = 0;
    }
    const blocked = distance < travel;
    boulderGap = clamp(boulderGap + seconds * (blocked ? -speed * 0.92 : (8.5 - boulderGap) * 0.22), 0, 8.5);
    const pickedUp = row.pickupLane !== null && !collected.has(row.index) &&
      Math.abs(distance - row.at) < 0.85 && Math.abs(x - row.pickupLane * laneWidth) < 0.85 && y > (row.gap ? 0.35 : -0.25) && y < 1.7;
    if (pickupBurst) {
      pickupBurst.age += seconds;
      if (pickupBurst.age >= 0.62) pickupBurst = null;
    }
    if (pickedUp) {
      pickupBurst = { x: row.pickupLane * laneWidth, at: row.at, age: 0 };
      collected.add(row.index);
      for (const index of collected) if (index < row.index - 6) collected.delete(index);
    }
    const outcome = y < -3 ? 'fall' : boulderGap < 2.2 ? 'caught' : null;
    return { distance, x, y, grounded, jumped, blocked, moving: !blocked,
      firstRow: Math.floor(distance / spacing) - 3, boulderGap, outcome, collected, pickedUp, hit, smashed, debris, pickupBurst };
  }
  function assist(seconds, bpm, threats = []) {
    const input = { lane: 0, jump: false, hit: false };
    const row = runnerRow(Math.floor((distance + 3.5) / spacing) + 1);
    const nextRow = runnerRow(Math.round((distance + 0.75) / spacing));
    const speed = runnerSpeed(bpm);

    if (grounded && nextRow.gap && distance <= nextRow.at - nextRow.gap / 2 &&
        nextRow.at - nextRow.gap / 2 - distance <= 0.45 + speed * seconds) {
      input.jump = true;
    }
    const pickupRow = nextRow.at + 0.75 >= distance ? nextRow : row;
    if (pickupRow.pickupLane !== null && !collected.has(pickupRow.index)) {
      input.lane = Math.sign(pickupRow.pickupLane - targetLane);
    } else if (row.at - distance < 5 && row.pickupLane !== null && !collected.has(row.index)) {
      input.lane = Math.sign(row.pickupLane - targetLane);
    }
    const closeX = Math.abs(x - nextRow.lane * laneWidth) < nextRow.width / 2 + 0.12;
    if (grounded && closeX && nextRow.height && !smashed.has(nextRow.index) &&
        nextRow.at >= distance && nextRow.at - nextRow.depth / 2 - distance < 1.35) {
      input.hit = true;
    }
    // Jump shortly before an aimed bolt lands, retaining the obstacle controls.
    const incoming = threats.some(shot =>
      (Math.abs(x - shot.targetX) < 0.95 ||
       Math.abs(clamp(targetLane + input.lane, -1, 1) * laneWidth - shot.targetX) < 0.95) &&
      shot.remaining <= 0.38 + seconds);
    if (incoming && (grounded || (y < 0.85 && velocity < 0 && jumps < 2))) {
      input.jump = true;
    }
    return input;
  }
  function pushForward() { forwardImpulse = Math.max(forwardImpulse, 3.4); }
  return { step, reset, assist, pushForward };
}

export function runnerFall(origin, progress) {
  const t = clamp(progress, 0, 1);
  const landingY = origin.y - 33;
  const descent = origin.y - 33 * t * (1.3 - 0.3 * t);
  const landing = t >= 0.72;
  const approach = clamp((t - 0.45) / 0.55, 0, 1);
  const turn = clamp(t / 0.94, 0, 1);
  const easedTurn = turn ** 3 * (10 + turn * (-15 + 6 * turn));
  return {
    ...origin, hit: false, jumped: false, x: origin.x * (1 - approach), y: descent,
    fallProgress: t, orbit: easedTurn * Math.PI * 4,
    distance: landing ? 0 : origin.distance,
    firstRow: landing ? -3 : origin.firstRow,
    courseY: landing ? landingY : 0,
    collected: landing ? null : origin.collected,
    smashed: landing ? null : origin.smashed, debris: null, pickupBurst: null,
    boulderGap: landing ? 8.5 : origin.boulderGap
  };
}

export { laneWidth };


export function createUfoEncounter() {
  let time = 0, cycle = -1, shotSlot = 0;
  const shots = [], impacts = [];
  function reset() {
    time = 0;
    cycle = -1;
    shotSlot = 0;
    shots.length = impacts.length = 0;
  }
  function step(seconds, player) {
    time += seconds;
    const elapsed = time - 9;
    const nextCycle = Math.floor(elapsed / 100);
    if (nextCycle !== cycle) {
      cycle = nextCycle;
      shotSlot = 0;
    }
    const phase = time - (9 + cycle * 100);
    const visible = elapsed >= 0 && phase < 40;
    const x = Math.sin(time * 1.55) * 3.8;
    const approach = clamp(Math.min(phase / 1.55, (40 - phase) / 1.35), 0, 1);
    const arrival = approach * approach * (3 - 2 * approach);
    const y = 4.05 + (1 - arrival) * 10 + Math.sin(time * 2.8) * 0.22;
    const z = -6.8;
    const nextSlot = Math.floor((phase + 1e-9) / 2);
    if (visible && nextSlot < 20 && nextSlot > shotSlot) {
      shotSlot = nextSlot;
      if (player) shots.push({ x, y: y - 0.28, z, targetX: player.x, age: 0 });
    }
    let damaged = false;
    const bolts = [];
    for (let i = impacts.length - 1; i >= 0; i--) {
      impacts[i].age += seconds;
      if (impacts[i].age >= 0.62) impacts.splice(i, 1);
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.age += seconds;
      const t = shot.age / 0.88;
      if (t >= 1) {
        const contact = player && Math.abs(player.x - shot.targetX) < 0.72 && Math.abs(player.y - 0.15) < 0.7;
        if (contact) damaged = true;
        impacts.push({ x: shot.targetX, y: contact ? player.y + 0.55 : 0.04, z: 0, age: 0 });
        shots.splice(i, 1);
        continue;
      }
      bolts.push({
        x: shot.x + (shot.targetX - shot.x) * t,
        y: shot.y + (0.04 - shot.y) * t,
        z: shot.z * (1 - t),
        dx: shot.targetX - shot.x, dy: 0.04 - shot.y, dz: -shot.z
      });
    }
    return { visible, x, y, z, time, bolts, impacts, damaged };
  }
  function threats() {
    return shots.map(shot => ({ targetX: shot.targetX, remaining: Math.max(0, 0.88 - shot.age) }));
  }
  return { step, reset, threats };
}
