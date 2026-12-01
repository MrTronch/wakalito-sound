import { createAnimationLoop } from './animation-loop.js?v=av-89';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { runnerRow, laneWidth, spacing, hitSpeed, hitDuration, cubeSize, runClipSpeed, damageSpeed, boulderDamagePhase } from './runner.js?v=chase-52';
import { orbitOffset, cameraLimits, clamp } from './controls.js?v=limits-80';

const cameraProfiles = [
  { fov: 48, lens: 1.85, roll: -6, lift: -6, sweep: 8, dolly: 0.94 },
  { fov: 36, lens: 1.25, roll: 0, lift: 0, sweep: 5, dolly: 1 },
  { fov: 58, lens: 2.25, roll: 7, lift: 7, sweep: 10, dolly: 0.90 }
];

function studioEnvironment(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x393c42);
  const panels = [
    { position: [-4, 3, 4], size: [3, 5], color: 0xfff2df, intensity: 4 },
    { position: [4, 2, 1], size: [2, 5], color: 0xd7e6ff, intensity: 3 },
    { position: [0, 5, -2], size: [6, 3], color: 0xffffff, intensity: 3 },
    { position: [0, 1, -5], size: [4, 2], color: 0xdce5ff, intensity: 2 }
  ];
  for (const panel of panels) {
    const geometry = new THREE.PlaneGeometry(...panel.size);
    const color = new THREE.Color(panel.color).multiplyScalar(panel.intensity);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.fromArray(panel.position);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, 0.04);
  pmrem.dispose();
  for (const panel of studio.children) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  return environment;
}

function createLens(renderer) {
  let image = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
  let history = image.clone();
  const bloomSource = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const occluderInk = new THREE.MeshBasicMaterial({ color: 0x000000 });
  let historyReady = false;
  const bloomTargets = [2, 4, 8].map(() => [
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  ]);
  const blurScene = new THREE.Scene();
  const blurCamera = new THREE.Camera();
  const blurMaterial = new THREE.ShaderMaterial({
    uniforms: { source: { value: null }, direction: { value: new THREE.Vector2() }, extract: { value: false } },
    vertexShader: `varying vec2 uvPoint; void main() { uvPoint = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D source;
      uniform vec2 direction;
      uniform bool extract;
      varying vec2 uvPoint;
      vec3 sampleLight(vec2 p) {
        vec4 c = texture2D(source, p);
        if (!extract) return c.rgb;
        float brightness = max(c.r, max(c.g, c.b));
        return c.rgb * smoothstep(0.3, 0.95, brightness) * c.a * 3.2;
      }
      void main() {
        vec3 light = sampleLight(uvPoint) * 0.227027;
        light += (sampleLight(uvPoint + direction * 1.384615) + sampleLight(uvPoint - direction * 1.384615)) * 0.316216;
        light += (sampleLight(uvPoint + direction * 3.230769) + sampleLight(uvPoint - direction * 3.230769)) * 0.070270;
        gl_FragColor = vec4(light, 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false
  });
  const blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
  blurQuad.frustumCulled = false;
  blurScene.add(blurQuad);

  const screen = new THREE.Scene();
  const camera = new THREE.Camera();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      image: { value: image.texture },
      previousImage: { value: history.texture },
      strength: { value: 0 },
      interference: { value: 0 },
      rgbDelay: { value: 0 },
      glow: { value: 0 },
      bloomNear: { value: bloomTargets[0][1].texture },
      bloomMid: { value: bloomTargets[1][1].texture },
      bloomFar: { value: bloomTargets[2][1].texture },
      pixelSize: { value: new THREE.Vector2() },
      time: { value: 0 }
    },
    vertexShader: `
      varying vec2 texCoord;
      void main() {
        texCoord = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform sampler2D previousImage;
      uniform float strength;
      uniform float interference;
      uniform float rgbDelay;
      uniform float glow;
      uniform sampler2D bloomNear;
      uniform sampler2D bloomMid;
      uniform sampler2D bloomFar;
      uniform vec2 pixelSize;
      uniform float time;
      varying vec2 texCoord;
      void main() {
        vec2 offset = texCoord - 0.5;
        float edge = 2.0 * max(abs(offset.x), abs(offset.y));
        float curve = clamp(strength, 0.0, 2.0) * 0.45 * edge * (1.0 - edge);
        vec2 point = 0.5 + offset * (1.0 + curve);
        if (interference > 0.0) {
          vec2 flow = point * vec2(7.0, 11.0);
          float phase = time * 1.8;
          vec2 displacement = vec2(
            sin(flow.y + sin(flow.x + phase) * 1.3 - phase),
            cos(flow.x - sin(flow.y - phase) * 1.1 + phase)
          );
          point += displacement * vec2(0.026, 0.015) * pow(interference, 1.2);
        }
        vec4 color = texture2D(image, point);
        if (interference > 0.0) {
          vec2 grainCell = floor(gl_FragCoord.xy / 1.5);
          float grain = fract(sin(dot(grainCell, vec2(12.9898, 78.233)) + floor(time * 24.0)) * 43758.5453);
          color.rgb = max(vec3(0.0), color.rgb + (grain - 0.5) * 0.17 * interference);
        }
        if (rgbDelay > 0.0) {
          vec2 separation = vec2(rgbDelay * 0.009, 0.0);
          vec4 red = texture2D(previousImage, point - separation);
          vec4 blue = texture2D(previousImage, point + separation);
          color.rb = mix(color.rb, vec2(red.r, blue.b), rgbDelay * 0.38);
          color.a = max(color.a, max(red.a, blue.a) * rgbDelay * 0.23);
        }
        if (glow > 0.001) {
          vec3 light = texture2D(bloomNear, point).rgb * 0.85
                     + texture2D(bloomMid, point).rgb * 0.65
                     + texture2D(bloomFar, point).rgb * 0.55;
          light *= glow * 1.45;
          float haloAlpha = clamp(max(light.r, max(light.g, light.b)), 0.0, 1.0);
          color.a = max(color.a, haloAlpha);
          color.rgb += light;
        }

        float neon = smoothstep(0.12, 0.78, color.g - max(color.r, color.b));
        gl_FragColor = color;
        #include <tonemapping_fragment>
        gl_FragColor.r *= 1.0 - neon * 0.84;
        gl_FragColor.b *= 1.0 - neon * 0.96;
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  screen.add(quad);
  const size = new THREE.Vector2();
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      image.setSize(size.x, size.y);
      history.setSize(size.x, size.y);
      bloomSource.setSize(Math.max(1, Math.round(size.x / 2)), Math.max(1, Math.round(size.y / 2)));
      bloomTargets.forEach((pair, index) => pair.forEach(target => target.setSize(
        Math.max(1, Math.round(size.x / (2 ** (index + 1)))),
        Math.max(1, Math.round(size.y / (2 ** (index + 1))))
      )));
      material.uniforms.pixelSize.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
      historyReady = false;
    },
    render(scene, view, amount, interference, rgbDelay, time, glow = 0) {
      if (amount <= 0 && interference <= 0 && rgbDelay <= 0 && glow <= 0) {
        historyReady = false;
        renderer.render(scene, view);
        return;
      }
      const { uniforms } = material;
      uniforms.image.value = image.texture;
      uniforms.previousImage.value = historyReady ? history.texture : image.texture;
      uniforms.strength.value = amount;
      uniforms.interference.value = interference;
      uniforms.rgbDelay.value = rgbDelay;
      uniforms.time.value = time;
      uniforms.glow.value = glow;
      renderer.setRenderTarget(image);
      renderer.render(scene, view);
      if (glow > 0.001) {
        const restored = [];
        scene.traverse(group => {
          if (!group.userData.bloomOccluder) return;
          group.traverse(node => {
            if (!node.isMesh) return;
            const original = node.material;
            const list = Array.isArray(original) ? original : [original];
            // Preserve wire avatars; the textured surface only occludes the halo.
            if (list.some(material => material.wireframe)) return;
            restored.push([node, original]);
            node.material = occluderInk;
          });
        });
        renderer.setRenderTarget(bloomSource);
        try { renderer.render(scene, view); }
        finally { for (const [node, original] of restored) node.material = original; }
        for (let level = 0; level < bloomTargets.length; level++) {
          const [horizontal, vertical] = bloomTargets[level];
          blurMaterial.uniforms.source.value = level === 0 ? bloomSource.texture : bloomTargets[level - 1][1].texture;
          blurMaterial.uniforms.extract.value = level === 0;
          blurMaterial.uniforms.direction.value.set(1 / horizontal.width, 0);
          renderer.setRenderTarget(horizontal);
          renderer.render(blurScene, blurCamera);
          blurMaterial.uniforms.source.value = horizontal.texture;
          blurMaterial.uniforms.extract.value = false;
          blurMaterial.uniforms.direction.value.set(0, 1 / vertical.height);
          renderer.setRenderTarget(vertical);
          renderer.render(blurScene, blurCamera);
        }
      }
      renderer.setRenderTarget(null);
      renderer.render(screen, camera);
      historyReady = rgbDelay > 0;
      if (historyReady) [image, history] = [history, image];
    }
  };
}

function createStarField(unit) {
  const positions = [];
  const phases = [];
  const sizes = [];
  for (let i = 0; i < 1300; i++) {
    const angle = i * 2.399963;
    const rise = -0.995 + (i + 0.5) / 1300 * 1.99;
    const radius = 56 * Math.sqrt(1 - rise * rise);
    positions.push(radius * Math.cos(angle), 56 * rise, radius * Math.sin(angle));
    phases.push(i * 1.618);
    sizes.push(i % 11 === 0 ? 3.4 : 1.7 + (i % 5) * 0.21);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, treble: { value: 0 } },
    vertexShader: `
      attribute float phase;
      attribute float size;
      uniform float time;
      uniform float treble;
      varying float light;
      void main() {
        float twinkle = 0.5 + 0.5 * sin(time * (0.85 + fract(phase) * 2.3) + phase);
        light = min(1.0, 0.25 + 0.71 * twinkle * twinkle + treble * 0.2);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (0.75 + 0.4 * light);
      }
    `,
    fragmentShader: `
      varying float light;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(1.0, 1.0, 1.0, (1.0 - smoothstep(0.08, 0.5, radius)) * light);
      }
    `
  });
  const sky = new THREE.Points(geometry, material);
  sky.scale.setScalar(unit);
  sky.visible = false;
  return sky;
}

function createWireUfo(unit) {
  const group = new THREE.Group();
  group.scale.setScalar(unit);
  group.visible = false;
  const bodyInk = new THREE.MeshBasicMaterial({ color: 0x080b08 });
  const saucer = new THREE.Group();
  const silhouette = [[0, -0.25], [0.68, -0.25], [1.27, -0.04], [1.33, 0.08],
    [0.78, 0.23], [0.51, 0.53], [0.27, 0.62], [0, 0.62]];
  const hull = new THREE.LatheGeometry(silhouette.map(([x, y]) => new THREE.Vector2(x, y)), 64);
  // Inverted hull: expand the back faces in screen space for a thin toon silhouette.
  const outlineInk = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { resolution: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `
      uniform vec2 resolution;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 projected = projectionMatrix * viewPosition;
        vec3 viewNormal = normalize(normalMatrix * normal);
        vec2 direction = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
        float magnitude = length(direction);
        if (magnitude > 0.0001) projected.xy += direction / magnitude * 2.0 * 1.35 / resolution * projected.w;
        gl_Position = projected;
      }`,
    fragmentShader: `void main() { gl_FragColor = vec4(0.52, 1.0, 0.34, 1.0); }`,
    toneMapped: false
  });
  const outline = new THREE.Mesh(hull, outlineInk);
  outline.onBeforeRender = renderer => renderer.getDrawingBufferSize(outlineInk.uniforms.resolution.value);
  saucer.add(outline, new THREE.Mesh(hull, bodyInk));
  const detailInk = new THREE.LineBasicMaterial({ color: 0x84ff57, toneMapped: false });
  for (const [radius, y] of [[1.335, 0.08], [1.28, -0.045], [0.785, 0.235], [0.515, 0.535], [0.27, 0.62]]) {
    const points = Array.from({ length: 64 }, (_, i) => {
      const angle = i * Math.PI * 2 / 64;
      return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    });
    saucer.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), detailInk));
  }

  group.add(saucer);
  const boltInk = new THREE.MeshBasicMaterial();
  boltInk.color.setRGB(0.035, 2.4, 0.009);
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const boltShape = new THREE.CapsuleGeometry(0.14, 1.15, 4, 8);
  const bolts = Array.from({ length: 3 }, () => {
    const bolt = new THREE.Mesh(boltShape, boltInk);
    group.add(bolt);
    return bolt;
  });
  const sparkGeometry = new THREE.BufferGeometry();
  const sparks = new THREE.Float32BufferAttribute(new Float32Array(28 * 3), 3);
  sparks.setUsage(THREE.DynamicDrawUsage);
  sparkGeometry.setAttribute('position', sparks);
  const sparkInk = new THREE.PointsMaterial({
    size: 0.14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  sparkInk.color.setRGB(0.025, 1.7, 0.007);
  const dust = new THREE.Points(sparkGeometry, sparkInk);
  dust.frustumCulled = false;
  group.add(dust);
  function update(state) {
    group.visible = Boolean(state?.visible || state?.bolts.length || state?.impacts.length);
    if (!group.visible) return;
    const impact = state.impacts.at(-1);
    dust.visible = Boolean(impact);
    if (impact) {
      const { x, y, z, age } = impact;
      const spread = 0.10 + age * 3.7;
      sparkInk.opacity = 1 - age / 0.62;
      sparkInk.size = 0.15 - age * 0.16;
      for (let i = 0; i < sparks.count; i++) {
        const angle = i * 2.399963;
        const speed = 0.4 + (i % 7) * 0.14;
        sparks.setXYZ(i, x + Math.cos(angle) * spread * speed,
          Math.max(0.025, y + Math.sin(angle * 2.2) * spread * 0.65 - age * age),
          z + Math.sin(angle) * spread * speed);
      }
      sparks.needsUpdate = true;
    }
    saucer.visible = state.visible;
    saucer.position.set(state.x, state.y, state.z);
    saucer.rotation.set(Math.sin(state.time * 1.4) * 0.13, state.time * 0.45, 0.05);
    bolts.forEach((bolt, i) => {
      const shot = state.bolts[i];
      bolt.visible = Boolean(shot);
      if (!shot) return;
      direction.set(shot.dx, shot.dy, shot.dz).normalize();
      bolt.position.set(shot.x, shot.y, shot.z).addScaledVector(direction, -0.45);
      bolt.quaternion.setFromUnitVectors(up, direction);
    });
  }
  return { group, update };
}

function createWireCourse(unit) {
  const group = new THREE.Group();
  group.visible = false;
  group.scale.setScalar(unit);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(box);
  const floorFill = new THREE.MeshBasicMaterial({ color: 0x080808, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const trackInk = new THREE.LineBasicMaterial({ color: 0xbdbdbd, transparent: true, opacity: 0.65 });
  const blockInk = new THREE.LineBasicMaterial({ color: 0xffffff });
  const skylineInk = new THREE.LineBasicMaterial({ color: 0x717171, transparent: true, opacity: 0.45 });
  const green = new THREE.LineBasicMaterial({ color: 0x29ff0d });
  const chakana = new THREE.Shape();
  const quarter = [[1, 3], [1, 2], [2, 2], [2, 1], [3, 1]];
  const outline = [];
  for (let turn = 0; turn < 4; turn++) {
    for (const [x, y] of quarter) {
      outline.push(new THREE.Vector2(x * 0.3, y * 0.3).rotateAround(new THREE.Vector2(), -turn * Math.PI / 2));
    }
  }
  chakana.setFromPoints(outline);
  chakana.closePath();
  const cutout = new THREE.Path();
  cutout.absarc(0, 0, 0.24, 0, Math.PI * 2, true);
  chakana.holes.push(cutout);
  const solidChakana = new THREE.ExtrudeGeometry(chakana, { depth: 0.14, bevelEnabled: false, curveSegments: 6 });
  const chakanaEdges = new THREE.EdgesGeometry(solidChakana);
  solidChakana.dispose();

  const rockGeometry = new THREE.IcosahedronGeometry(2.16, 1);
  const boulder = new THREE.Mesh(rockGeometry, new THREE.MeshBasicMaterial({ color: 0x141414 }));
  const rockInk = new THREE.LineBasicMaterial({ color: 0xf4f4f4 });
  boulder.add(new THREE.LineSegments(new THREE.EdgesGeometry(rockGeometry, 6), rockInk));
  group.add(boulder);
  const rockChip = new THREE.IcosahedronGeometry(1, 0);
  const rockChipEdges = new THREE.EdgesGeometry(rockChip);
  const fragments = Array.from({ length: 22 }, (_, index) => {
    const rock = index < 12;
    const mesh = new THREE.Mesh(rock ? rockChip : box, rock ? boulder.material : floorFill);
    mesh.add(new THREE.LineSegments(rock ? rockChipEdges : edges, rock ? rockInk : trackInk));
    mesh.visible = false;
    group.add(mesh);
    return { mesh, rock, angle: index * 2.399963, size: 0.26 + (index % 5) * 0.12 };
  });
  const track = Array.from({ length: 14 }, () => {
    const floor = new THREE.LineSegments(edges, trackInk);
    floor.add(new THREE.Mesh(box, floorFill));
    const farFloor = floor.clone();
    const marker = new THREE.LineSegments(chakanaEdges, green);
    const block = new THREE.LineSegments(edges, blockInk);
    const tower = new THREE.LineSegments(edges, skylineInk);
    group.add(floor, farFloor, block, tower, marker);
    return { floor, farFloor, block, tower, marker };
  });

  const flecks = new THREE.BufferGeometry();
  const fleckPositions = new THREE.Float32BufferAttribute(new Float32Array(28 * 3), 3);
  fleckPositions.setUsage(THREE.DynamicDrawUsage);
  flecks.setAttribute('position', fleckPositions);
  const fleckInk = new THREE.PointsMaterial({
    color: 0x62ff14, size: 0.12, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const chakanaDust = new THREE.Points(flecks, fleckInk);
  chakanaDust.frustumCulled = false;
  chakanaDust.visible = false;
  group.add(chakanaDust);
  let rockPulse = 0;
  function update(run, audio, glow, seconds) {
    group.position.y = (run.courseY ?? 0) * unit;
    trackInk.color.setScalar(0.68 + glow * 3.5 + audio.kick * 0.35);
    blockInk.color.setScalar(1.26 + glow * 4.6 + audio.snare * 0.85);
    green.color.setRGB(0.015, 1.45 + glow * 1.65, 0.004);
    skylineInk.opacity = Math.min(0.95, 0.42 + audio.hat * 0.48 + audio.high * 0.18);
    chakanaDust.visible = Boolean(run.pickupBurst);
    if (run.pickupBurst) {
      const { x, at, age } = run.pickupBurst;
      const spread = 0.12 + age * 3.3;
      fleckInk.opacity = Math.max(0, 1 - age / 0.62);
      fleckInk.size = 0.15 - age * 0.17;
      fleckInk.color.setRGB(0.025, 1.6 + glow * 1.1, 0.005);
      for (let i = 0; i < fleckPositions.count; i++) {
        const angle = i * 2.399963;
        const speed = 0.34 + (i % 6) * 0.15;
        fleckPositions.setXYZ(i, x + Math.cos(angle) * spread * speed,
          0.82 + Math.sin(angle * 2.2) * spread * 0.6 - age * age,
          at - run.distance + Math.sin(angle) * spread * speed);
      }
      fleckPositions.needsUpdate = true;
    }
    const impact = run.outcome === 'caught' && run.fallProgress !== undefined && run.fallProgress < 0.72;
    const impactTime = (run.fallProgress ?? 0) * 4;
    boulder.visible = !impact;
    rockPulse = audio.kickOnset ? 1 : rockPulse * Math.exp(-seconds / 0.17);
    boulder.scale.setScalar(1 + rockPulse * 0.2);
    boulder.position.set(run.x * 0.24, 2.12 * boulder.scale.x, -run.boulderGap);
    for (const { mesh, rock, angle, size } of fragments) {
      const smash = !impact && !rock ? run.debris : null;
      mesh.visible = Boolean(smash || impact && impactTime < 1.85);
      if (!mesh.visible) continue;
      if (smash) {
        const { row, age } = smash;
        const spread = 0.16 + age * 2.65;
        mesh.position.set(row.lane * laneWidth + Math.cos(angle) * spread,
          row.height * 0.55 + age * 2.8 - 5.6 * age ** 2,
          row.at - run.distance + Math.sin(angle) * spread);
        mesh.rotation.set(angle + age * 6, angle - age * 4, age * 5);
        mesh.scale.setScalar(size * (1 - age * 0.55));
        continue;
      }
      const spread = (rock ? 0.7 : 0.25) + impactTime * (rock ? 4 : 3.15);
      mesh.position.set(
        (rock ? run.x * 0.24 : run.x) + Math.cos(angle) * spread,
        (rock ? 1.9 : -0.2) + impactTime * (rock ? 2.4 : 0.7) - 5.4 * impactTime ** 2,
        (rock ? -run.boulderGap : 0) + Math.sin(angle) * spread
      );
      mesh.rotation.set(angle + impactTime * 4.5, -angle + impactTime * 5.5, impactTime * 2.8);
      mesh.scale.set(size * (rock ? 1 : 2.8), size * (rock ? 1 : 0.48), size * (rock ? 1 : 2.3));
    }
    boulder.rotation.x = (run.distance + 8.5 - run.boulderGap) / 2.16;
    rockInk.color.setScalar(0.78 + glow * 2.1 + audio.kick * 0.35);
    track.forEach(({ floor, farFloor, block, tower, marker }, index) => {
      const row = runnerRow(run.firstRow + index);
      const z = row.at - run.distance;
      const span = row.gap ? (spacing - row.gap) / 2 : spacing;
      const halfOffset = (span + row.gap) / 2;
      floor.position.set(0, -0.34, z - (row.gap ? halfOffset : 0));
      floor.scale.set(7.55, 0.68, span);
      const broken = impact && Math.abs(z) <= spacing / 2;
      floor.visible = !broken;
      farFloor.visible = row.gap > 0 && !broken;
      farFloor.position.set(0, -0.34, z + halfOffset);
      farFloor.scale.copy(floor.scale);
      marker.visible = row.pickupLane !== null && !run.collected?.has(row.index);
      marker.position.set(row.pickupLane * laneWidth, 0.85 + audio.hat * 0.15, z);
      marker.scale.setScalar(0.62);
      marker.rotation.y = Math.sin(run.distance * 0.3 + row.index) * 0.34;
      block.visible = row.height > 0 && !broken && !run.smashed?.has(row.index);
      block.position.set(row.lane * laneWidth, row.height / 2, z);
      block.scale.set(row.width, row.height, row.depth);
      const tall = 1 + Math.abs(row.index % 7) * 0.58;
      tower.position.set(row.index % 2 === 0 ? -5.9 : 5.9, tall / 2 - 0.25, z);
      tower.scale.set(1.3, tall, 1.8);
    });
  }
  return { group, update };
}

export async function createAvatar(viewport, status) {
  const gltf = await new GLTFLoader().loadAsync('./wakalito%20rig%20y%20shape%20keys.glb?v=de08a308');
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const clips = new Map(gltf.animations.map(clip => [
    clip.name,
    new THREE.AnimationClip(clip.name, clip.name === 'hit' ? Math.min(hitDuration, clip.duration) : clip.duration,
      clip.tracks.filter(track => !track.name.includes('.morphTargetInfluences')))
  ]));
  const running = clips.get('running final');
  const hit = clips.get('hit');
  const strikeRotation = track => /(?:Spine[12]|(?:Left|Right)(?:Arm|ForeArm|Hand))\.quaternion$/i.test(track.name);
  const strikeTracks = hit?.tracks.filter(strikeRotation) ?? [];
  const strikeBindings = new Set(strikeTracks.map(track => track.name));
  const runBase = running && new THREE.AnimationClip('running base', running.duration,
    running.tracks.filter(track => !strikeBindings.has(track.name)));
  if (strikeTracks.length && runBase?.tracks.length) {
    clips.set('runner hit', new THREE.AnimationClip('runner hit', hit.duration, strikeTracks));
  }
  const morphMeshes = [];
  const skinned = [];
  const framingSamples = [];
  const meshMaterials = new Map();
  const wireMaterials = new Map();
  const glitchMaterials = new Map();
  const glitchTime = { value: 0 };
  const glitchCenter = { value: new THREE.Vector3() };
  const glitchRadius = { value: 1 };
  function wireFor(surface) {
    if (!wireMaterials.has(surface)) {
      const wire = surface.clone();
      wire.wireframe = true;
      // WebGL wireframes are one pixel wide. Lower coverage gives R1 a finer stroke.
      wire.transparent = true;
      wire.opacity *= 0.58;
      wireMaterials.set(surface, wire);
    }
    return wireMaterials.get(surface);
  }
  function glitchFor(surface) {
    if (!glitchMaterials.has(surface)) {
      const glitch = wireFor(surface).clone();
      glitch.transparent = surface.transparent;
      glitch.opacity = surface.opacity;
      glitch.onBeforeCompile = shader => {
        shader.uniforms.wakalitoGlitchTime = glitchTime;
        shader.uniforms.wakalitoGlitchCenter = glitchCenter;
        shader.uniforms.wakalitoGlitchRadius = glitchRadius;
        shader.vertexShader = `
          uniform float wakalitoGlitchTime;
          uniform vec3 wakalitoGlitchCenter;
          uniform float wakalitoGlitchRadius;
          float wakalitoHash(vec3 point) {
            return fract(sin(dot(point, vec3(127.1, 311.7, 74.7))) * 43758.5453);
          }
          float wakalitoNoise(vec3 point) {
            vec3 cell = floor(point), t = fract(point);
            t = t * t * (3.0 - 2.0 * t);
            float a = mix(wakalitoHash(cell), wakalitoHash(cell + vec3(1,0,0)), t.x);
            float b = mix(wakalitoHash(cell + vec3(0,1,0)), wakalitoHash(cell + vec3(1,1,0)), t.x);
            float c = mix(wakalitoHash(cell + vec3(0,0,1)), wakalitoHash(cell + vec3(1,0,1)), t.x);
            float d = mix(wakalitoHash(cell + vec3(0,1,1)), wakalitoHash(cell + vec3(1,1,1)), t.x);
            return mix(mix(a, b, t.y), mix(c, d, t.y), t.z);
          }
        ` + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          vec3 worldVertex = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vec3 relative = (worldVertex - wakalitoGlitchCenter) / wakalitoGlitchRadius;
          float swelling = wakalitoNoise(relative * 3.1 + vec3(0.0, wakalitoGlitchTime * 0.7, 0.0));
          vec3 radial = normalize(relative + vec3(0.00001));
          vec3 expansion = relative * vec3(0.22, 0.15, 0.22) + radial * swelling * 0.17;
          vec3 field = relative * 5.4 + vec3(wakalitoGlitchTime * 0.32, 0.0, 0.0);
          vec3 vectorNoise = vec3(
            wakalitoNoise(field + vec3(7.3, 0.0, 3.1)),
            wakalitoNoise(field + vec3(0.0, 11.8, 5.7)),
            wakalitoNoise(field + vec3(4.2, 2.9, 19.0))
          ) * 2.0 - 1.0;
          worldVertex += (expansion + vectorNoise * 0.32) * wakalitoGlitchRadius;
          mvPosition = viewMatrix * vec4(worldVertex, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        `);
      };
      glitchMaterials.set(surface, glitch);
    }
    return glitchMaterials.get(surface);
  }

  let shownMaterial = 'surface';
  gltf.scene.traverse(node => {
    if (node.isMesh) {
      const surface = node.material;
      const wire = Array.isArray(surface) ? surface.map(wireFor) : wireFor(surface);
      const glitch = Array.isArray(surface) ? surface.map(glitchFor) : glitchFor(surface);
      meshMaterials.set(node, { surface, wire, glitch });
    }
    if (node.morphTargetDictionary) morphMeshes.push(node);
    if (node.isSkinnedMesh) {
      skinned.push(node);
      const count = node.geometry.getAttribute('position').count;
      const step = Math.max(1, Math.floor(count / 190));
      const vertices = [];
      for (let i = 0; i < count; i += step) vertices.push(i);
      framingSamples.push({ mesh: node, vertices });
      node.frustumCulled = false;
    }
  });

  const reference = mixer.clipAction(clips.get('idle')).play();
  mixer.update(0);
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  for (const mesh of skinned) {
    mesh.morphTargetInfluences?.fill(0);
    mesh.computeBoundingBox();
    bounds.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  if (bounds.isEmpty()) bounds.setFromObject(gltf.scene, true);
  const target = bounds.getCenter(new THREE.Vector3());
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  glitchRadius.value = Math.max(sphere.radius, 0.001);
  reference.stop();
  const pivot = new THREE.Vector3(target.x, bounds.min.y, target.z);
  const body = new THREE.Group();
  body.userData.bloomOccluder = true;
  const offset = new THREE.Group();
  body.position.copy(pivot);
  offset.position.copy(pivot).negate();
  offset.add(gltf.scene);
  body.add(offset);
  scene.add(body);
  const framingTarget = new THREE.Vector3();
  const runnerUnit = Math.max(0.001, (bounds.max.y - bounds.min.y) / cubeSize);
  const course = createWireCourse(runnerUnit);
  const runnerLook = new THREE.Vector3();
  const runnerCamera = new THREE.Vector3();
  const mobileLook = new THREE.Vector3();
  const runnerBase = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  let runnerVisible = false, runnerGlow = 0, runnerWasFalling = false, rollFov = 0;
  const stars = createStarField(runnerUnit);
  const ufoVisual = createWireUfo(runnerUnit);
  ufoVisual.group.position.copy(pivot);
  scene.add(course.group, stars, ufoVisual.group);

  const mobileDevice = window.matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !mobileDevice, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileDevice ? 1 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene.environment = studioEnvironment(renderer).texture;
  scene.environmentIntensity = 0.8;
  viewport.append(renderer.domElement);
  const lens = createLens(renderer);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.001, 100);
  const direction = (color, intensity, x, y, z) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
    return light;
  };
  scene.add(new THREE.HemisphereLight(0xdce6ff, 0x99937b, 0.8));
  const keyLight = direction(0xfff2d2, 2.0, 3, 4, 5);
  direction(0xbbd7ff, 1.1, -3, 2, -3);

  const optics = { ...cameraProfiles[1] };
  let motionTime = 0;
  let bodyPulse = 0;
  let ambientMotion = 1;
  let safetyDistance = 0;
  const framingVertex = new THREE.Vector3();
  const cameraBack = new THREE.Vector3();

  function keepAvatarInFrame(distance, seconds, margin) {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const tangentY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * margin;
    const tangentX = tangentY * camera.aspect;
    let required = distance;
    for (const { mesh, vertices } of framingSamples) {
      for (const index of vertices) {
        mesh.getVertexPosition(index, framingVertex)
          .applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const reach = Math.max(Math.abs(framingVertex.x) / tangentX, Math.abs(framingVertex.y) / tangentY);
        required = Math.max(required, distance + framingVertex.z + reach + camera.near);
      }
    }
    safetyDistance = Math.max(required - distance, safetyDistance * Math.exp(-seconds / 0.22));
    if (safetyDistance > 0.00001) {
      cameraBack.subVectors(camera.position, framingTarget).normalize();
      camera.position.addScaledVector(cameraBack, safetyDistance);
    }
  }
  function fitDistance() {
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
    return sphere.radius * 1.17 / Math.sin(limitingFov);
  }
  const resize = () => {
    const width = viewport.clientWidth || 1;
    const height = viewport.clientHeight || 1;
    camera.aspect = width / height;
    const distance = fitDistance();
    camera.near = distance / 1000;
    camera.far = distance * 100;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    lens.resize();
  };
  resize();
  new ResizeObserver(resize).observe(viewport);

  let current;
  const applyAudioLoop = createAnimationLoop();
  const runningBaseAction = clips.has('runner hit') ? mixer.clipAction(runBase) : null;
  const clipRate = action => {
    const name = action.getClip().name;
    if (name === 'hit' || name === 'runner hit') return hitSpeed;
    if (name === 'damage') return damageSpeed;
    return name === 'running final' || name === 'running base' ? runClipSpeed : 1;
  };
  const fading = new Map();
  function play(name, restart = false) {
    const selected = clips.get(name) ?? (name === 'runner hit' ? hit : null);
    if (!selected) {
      status.hidden = false;
      status.textContent = 'Clip ausente · ' + name;
      return;
    }
    const next = mixer.clipAction(selected);
    if (next === current) {
      if (restart) next.reset().play();
      return;
    }
    const wasRunnerHit = current?.getClip().name === 'runner hit';
    const isRunnerHit = next.getClip().name === 'runner hit';
    const runPhase = wasRunnerHit && runningBaseAction ? runningBaseAction.time : 0;
    if (runningBaseAction && isRunnerHit) {
      fading.delete(runningBaseAction);
      const phase = current?.getClip() === running ? current.time : 0;
      runningBaseAction.reset().setLoop(THREE.LoopRepeat, Infinity);
      runningBaseAction.time = phase;
      runningBaseAction.fadeIn(0.12).play();
    } else if (runningBaseAction && wasRunnerHit) {
      runningBaseAction.fadeOut(0.12);
      fading.set(runningBaseAction, mixer.time + 0.12);
    }
    if (current && current !== next) {
      current.fadeOut(0.12);
      fading.set(current, mixer.time + 0.12);
    }
    fading.delete(next);
    next.reset().setLoop(THREE.LoopRepeat, Infinity);
    if (wasRunnerHit && next.getClip() === running) next.time = runPhase;
    if (current && current !== next) next.fadeIn(0.12);
    next.play();
    current = next;
    status.hidden = true;
  }
  function draw({ yaw, pitch, frame, seconds, manualOrbit, spinAngle, weight, speed, fisheye, bass, flash, kick, wireGlow = 0.2, renderScale = 1, wireMode, interference, rgbDelay, time, run, ufo, runnerAudio, roll, damageBlink, audioPerformance }) {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, mobileDevice ? 1 : 1.5) * clamp(renderScale, 0.5, 1);
    if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.001) {
      renderer.setPixelRatio(pixelRatio);
      resize();
    }

    body.visible = !damageBlink;
    if (shownMaterial !== wireMode) {
      shownMaterial = wireMode;
      for (const [mesh, materials] of meshMaterials) {
        mesh.material = materials[wireMode];
      }
    }
    const fallProgress = run?.fallProgress;
    const falling = fallProgress !== undefined;
    if (current && falling && current.getClip() === clips.get('fall')) {
      const duration = current.getClip().duration;
      current.timeScale = 0;
      const start = run.outcome === 'caught' ? boulderDamagePhase : 0;
      current.time = Math.min(duration * 0.62, Math.max(0, fallProgress - start) * 4 * speed);
    } else if (current) {
      current.timeScale = speed * clipRate(current);
    }
    if (runningBaseAction?.isRunning()) runningBaseAction.timeScale = speed * runClipSpeed;
    for (const action of fading.keys()) action.timeScale = speed * clipRate(action);
    applyAudioLoop(current, run ? null : audioPerformance, speed * (current ? clipRate(current) : 1));
    mixer.update(seconds);
    for (const [action, expires] of fading) {
      if (mixer.time >= expires) {
        action.stop();
        fading.delete(action);
      }
    }
    for (const mesh of morphMeshes) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        mesh.morphTargetInfluences[index] = weight(name);
      }
    }
    motionTime += seconds;
    glitchTime.value = motionTime;
    const profile = cameraProfiles[frame];
    const blend = 1 - Math.exp(-seconds / 0.22);
    for (const key of Object.keys(optics)) optics[key] += (profile[key] - optics[key]) * blend;

    bodyPulse += (kick - bodyPulse) * (1 - Math.exp(-seconds / 0.025));
    const height = 1 + 0.13 * bodyPulse;
    const width = 1 + 0.21 * bodyPulse;
    body.scale.set(width, height, width);
    course.group.visible = Boolean(run);
    ufoVisual.update(ufo);
    stars.visible = Boolean(runnerAudio);
    if (runnerAudio) {
      stars.position.copy(pivot);
      stars.position.y += Math.min(0, run?.y ?? 0) * runnerUnit;
      stars.material.uniforms.time.value = time;
      stars.material.uniforms.treble.value = runnerAudio.high;
    }
    if (run) {
      const glowTarget = clamp(0.21 + (Math.max(0, runnerAudio.high - 0.1) * 1.75) + runnerAudio.hat * 0.55, 0, 1);
      runnerGlow += (glowTarget - runnerGlow) * blend;
      course.update(run, runnerAudio, runnerGlow, seconds);
      for (const materials of [wireMaterials, glitchMaterials]) {
        for (const [original, material] of materials) {
          material.color?.copy(original.color).multiplyScalar(1 + runnerGlow * 2.4);
        }
      }
      body.position.set(pivot.x + run.x * runnerUnit, pivot.y + run.y * runnerUnit, pivot.z);
      const shake = falling ? clamp((fallProgress - 0.12) * 7, 0, 1) * (1 - fallProgress * 0.5) : 0;
      body.rotation.set(Math.sin(time * 16) * shake * 0.009, -0.045, Math.sin(time * 21) * shake * 0.012);
      glitchCenter.value.copy(body.position);
      glitchCenter.value.y += (target.y - pivot.y) * height;
      const beatSwing = Math.sin(motionTime * 1.45) * 0.36;
      const side = (frame - 1) * 0.48 + beatSwing;
      const heightFollow = falling ? run.y : Math.max(0, run.y);
      const fallZoom = falling ? Math.min(1, run.fallProgress * 10, (1 - run.fallProgress) * 9) : 0;
      const faceHeight = (bounds.max.y - pivot.y) * 0.73 * height / runnerUnit;
      runnerLook.set(
        run.x * (0.34 + fallZoom * 0.66),
        THREE.MathUtils.lerp(0.95, faceHeight, fallZoom) + heightFollow * (falling ? 1 : 0.32),
        0.35 * (1 - fallZoom)
      );
      runnerLook.multiplyScalar(runnerUnit).add(pivot);
      rollFov += ((roll && !falling ? 13 : 0) - rollFov) * (1 - Math.exp(-seconds / (roll ? 0.09 : 0.22)));
      runnerCamera.set(side * (1 - 0.85 * fallZoom) + run.x * (0.42 + 0.58 * fallZoom),
        THREE.MathUtils.lerp(2.85, faceHeight + 0.16, fallZoom) + heightFollow * (falling ? 1 : 0.42),
        5.85 - fallZoom * 3.45 - rollFov * 0.14 - bass * 0.35);
      // Pull back along the view direction on phones, in portrait and landscape.
      if (mobileDevice || viewport.clientWidth < 600) {
        const look = mobileLook.copy(runnerLook).sub(pivot).divideScalar(runnerUnit);
        runnerCamera.sub(look).multiplyScalar(camera.aspect < 1 ? 1.28 : 1.15).add(look);
      }
      runnerCamera.multiplyScalar(runnerUnit).add(pivot);
      if (runnerVisible && !falling && !runnerWasFalling) runnerBase.lerp(runnerCamera, blend);
      else runnerBase.copy(runnerCamera);
      camera.position.copy(runnerBase);
      const orbit = falling ? run.orbit : THREE.MathUtils.degToRad(spinAngle);
      if (orbit) camera.position.sub(runnerLook).applyAxisAngle(worldUp, orbit).add(runnerLook);
      runnerVisible = true;
      runnerWasFalling = falling;
      camera.fov = 62 + rollFov + (frame - 1) * 2 - bass * 1.4;
      camera.updateProjectionMatrix();
      camera.lookAt(runnerLook);
      camera.rotateZ(beatSwing * 0.085);
      keyLight.intensity = 2 + flash * 2;
      lens.render(scene, camera, fisheye * 1.55, interference, rgbDelay, time, wireGlow * (0.65 + runnerGlow * 0.35));
      return;
    }
    if (runnerVisible) {
      runnerVisible = runnerWasFalling = false;
      runnerGlow = rollFov = 0;
      for (const materials of [wireMaterials, glitchMaterials]) {
        for (const [original, material] of materials) material.color?.copy(original.color);
      }
      body.position.copy(pivot);
      body.rotation.set(0, 0, 0);
    }
    framingTarget.copy(target);
    framingTarget.y += (target.y - pivot.y) * (height - 1);
    glitchCenter.value.copy(framingTarget);

    ambientMotion += ((manualOrbit ? 0 : 1) - ambientMotion) * (1 - Math.exp(-seconds / 0.12));
    const sway = Math.sin(motionTime * 2.6) * ambientMotion;
    const rise = Math.sin(motionTime * 1.85 + Math.PI / 4) * ambientMotion;
    const horizontal = clamp(yaw + sway * optics.sweep, -cameraLimits.horizontal, cameraLimits.horizontal);
    const vertical = clamp(pitch + optics.lift + rise * 4, -cameraLimits.vertical, cameraLimits.vertical);
    camera.fov = optics.fov + rise * 2.2 - bass * 3.5;
    camera.updateProjectionMatrix();
    const distance = fitDistance() * optics.dolly * (1 + 0.06 * sway - bass * 0.08);
    camera.position.fromArray(orbitOffset(horizontal + spinAngle, vertical, distance)).add(framingTarget);
    camera.lookAt(framingTarget);
    camera.rotateZ(THREE.MathUtils.degToRad(optics.roll + sway * 2.5));
    keepAvatarInFrame(distance, seconds, wireMode === 'glitch' ? 0.54 : 0.83);
    keyLight.intensity = 2 + flash * 2;
    lens.render(scene, camera, fisheye * optics.lens, interference, rgbDelay, time, wireMode === 'surface' ? 0 : wireGlow);
  }
  return { play, draw };
}

