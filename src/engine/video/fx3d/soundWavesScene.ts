import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { VideoAsset } from '../videoSchema';
import type { ShotSpec } from './cameraRig';

export interface ActiveDirectorScene {
  update: (phase: number, variant: string) => ShotSpec;
  dispose: () => void;
}

export type ModelUrlResolver = (id: string, fallbackUrl?: string) => Promise<string | null>;

const DEFAULT_URLS: Record<string, string> = {
  'mint-acoustic-guitar':
    'https://cdn.mint.gg/owned-artifacts/604011f868ae1f8d37d992ee6c16336eba0020fe97b11df105c74541dd36c84b',
  'mint-bookshelf-speaker':
    'https://cdn.mint.gg/owned-artifacts/d271c8f477d6b51456ccc6bd67dcdcece6cf3417d4313cc3d6a6b929bc1b009c',
  'mint-alto-saxophone':
    'https://cdn.mint.gg/owned-artifacts/d8fac4deb658909b2831d17634aef2b0382b3152c6f2a1fef9f14364d24c71c5',
  'pf-oscilloscope-bench-station-495b09':
    'https://polyfork.dev/cdn/oscilloscope-bench-station-495b09.glb',
};

const _tmpPos = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _worldOrigin = new THREE.Vector3();
const _worldDir = new THREE.Vector3();

function dampMaterialForZeroGlare(obj: THREE.Object3D, maxAnisotropy: number): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std && 'envMapIntensity' in std) {
        std.envMapIntensity = 0.28;
        if (!std.roughnessMap && typeof std.roughness === 'number') {
          std.roughness = Math.max(std.roughness, 0.38);
        }
        if (std.emissiveIntensity && std.emissiveIntensity > 0.3) {
          std.emissiveIntensity = 0.25;
        }
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.anisotropy = maxAnisotropy;
        }
        std.needsUpdate = true;
      }
    });
  });
}

function disposeObjectTree(obj: THREE.Object3D | null): void {
  if (!obj) return;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        if (std.normalMap) std.normalMap.dispose();
        if (std.roughnessMap) std.roughnessMap.dispose();
        if (std.metalnessMap) std.metalnessMap.dispose();
        m.dispose();
      });
    }
  });
}

function makeContactShadow(radius: number, opacity = 0.45): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, `rgba(2,6,18,${opacity})`);
    g.addColorStop(0.55, `rgba(2,6,18,${opacity * 0.4})`);
    g.addColorStop(1, 'rgba(2,6,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return mesh;
}

function buildGuitarStand(): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.42 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.08 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.14, 32), pad);
  base.position.y = 0.07;
  g.add(base);
  for (const sx of [-0.28, 0.28]) {
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.34), metal);
    cradle.position.set(sx, 0.18, 0.06);
    g.add(cradle);
  }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.55, 10), metal);
  spine.position.set(0, 0.88, -0.34);
  spine.rotation.x = -0.11;
  g.add(spine);
  return g;
}

function buildOakBench(): THREE.Group {
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.84, metalness: 0.04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.65 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.09, 1.0), oak);
  top.position.y = 0.915;
  g.add(top);
  for (const lx of [-0.88, 0.88]) {
    for (const lz of [-0.39, 0.39]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.88, 0.07), steel);
      leg.position.set(lx, 0.44, lz);
      g.add(leg);
    }
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.05), steel);
  bar.position.set(0, 0.24, 0);
  g.add(bar);
  return g;
}

function buildSpeakerPlinth(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.78, metalness: 0.2 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.5, transparent: true, opacity: 0.55 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 1.38), body);
  slab.position.y = 0.07;
  const ring = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.025, 1.42), trim);
  ring.position.y = 0.145;
  g.add(slab, ring);
  return g;
}

function createPlaceholder(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.35 }),
  );
  m.position.y = h / 2;
  return m;
}

function findAssetUrl(assets: VideoAsset[] | undefined, id: string): string {
  const found = assets?.find((a) => a.id === id);
  return found?.url || DEFAULT_URLS[id] || '';
}

export function buildSoundWavesScene(
  scene: THREE.Scene,
  assets?: VideoAsset[] | null,
  resolveUrl?: ModelUrlResolver,
  maxAnisotropy = 4,
): ActiveDirectorScene {
  const group = new THREE.Group();
  scene.add(group);

  // Calm dark acoustic studio — zero glare!
  scene.background = new THREE.Color(0x0b101b);
  scene.fog = new THREE.FogExp2(0x0b101b, 0.022);

  // Balanced low-glare studio lighting rig
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.68);
  const key = new THREE.DirectionalLight(0xffe9cc, 1.18);
  key.position.set(7, 10, 9);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.44);
  rim.position.set(-8, 6, -7);
  const warmAccent = new THREE.PointLight(0xf59e0b, 1.8, 12, 1.6);
  warmAccent.position.set(-2.6, 2.2, 0.6);
  const coolAccent = new THREE.PointLight(0x38bdf8, 1.6, 12, 1.6);
  coolAccent.position.set(2.8, 2.2, 0.4);
  group.add(hemi, key, rim, warmAccent, coolAccent);

  // Acoustic studio stage floor & subtle curved wall
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x101624, roughness: 0.91, metalness: 0.08 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const stageMat = new THREE.MeshStandardMaterial({ color: 0x151d2e, roughness: 0.85, metalness: 0.14 });
  const stageRing = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.1, 0.08, 64), stageMat);
  stageRing.position.y = -0.04;
  group.add(stageRing);

  const grid = new THREE.GridHelper(16, 32, 0x243247, 0x151f30);
  grid.position.y = 0.01;
  group.add(grid);

  // Curved acoustic treatment wall in the background
  const wallGeo = new THREE.CylinderGeometry(8.6, 8.6, 6.2, 48, 1, true, Math.PI * 0.65, Math.PI * 0.7);
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x121927,
    roughness: 0.95,
    metalness: 0.05,
    side: THREE.BackSide,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, 3.05, 0.8);
  group.add(wall);

  // Acoustic diffuser vertical wood slats along rear wall
  const slatMat = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.86, metalness: 0.04 });
  const slatGeo = new THREE.BoxGeometry(0.14, 4.2, 0.1);
  const slatCount = 19;
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, slatCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < slatCount; i++) {
    const u = (i / (slatCount - 1)) - 0.5;
    const ang = Math.PI + u * 1.45;
    const r = 8.2;
    dummy.position.set(Math.sin(ang) * r, 2.1, Math.cos(ang) * r + 0.8);
    dummy.rotation.set(0, ang, 0);
    dummy.updateMatrix();
    slats.setMatrixAt(i, dummy.matrix);
  }
  slats.computeBoundingSphere();
  group.add(slats);

  // ===== 1. HERO: ACOUSTIC GUITAR (CENTER) =====
  const guitarAnchor = new THREE.Group();
  guitarAnchor.position.set(0, 0.14, 0.0);
  guitarAnchor.rotation.set(-0.10, 0.06, 0.0);
  group.add(guitarAnchor);
  group.add(buildGuitarStand());
  group.add(makeContactShadow(1.15, 0.52));

  // Guitar local coordinate space matching verified mint-acoustic-guitar bounds:
  // min=[-0.365,-0.938,-0.115], max=[0.365,0.958,0.122], scale = 3.6/1.897 = 1.8977
  const gScale = 3.6 / 1.897;
  const guitarLocal = new THREE.Group();
  guitarLocal.scale.setScalar(gScale);
  guitarLocal.position.set(0, 0.938 * gScale, 0);
  guitarAnchor.add(guitarLocal);

  const guitarPh = createPlaceholder(0.95, 2.8, 0.35, 0xf59e0b);
  guitarAnchor.add(guitarPh);

  // 6 real 3D overlaid strings aligned precisely to the guitar front face (+Z)
  const stringSegs = 28;
  const stringCount = 6;
  const stringColors = [0xf59e0b, 0xfbbf24, 0xe2e8f0, 0xcbd5e1, 0x93c5fd, 0x67e8f9];
  const stringData: Array<{
    line: THREE.Line;
    geo: THREE.BufferGeometry;
    mat: THREE.LineBasicMaterial;
    xNut: number;
    xBridge: number;
    baseFreq: number;
  }> = [];

  for (let s = 0; s < stringCount; s++) {
    const t = s / (stringCount - 1) - 0.5;
    const xNut = t * 0.072;
    const xBridge = t * 0.098;
    const positions = new Float32Array((stringSegs + 1) * 3);
    for (let i = 0; i <= stringSegs; i++) {
      const u = i / stringSegs;
      const x = xBridge + (xNut - xBridge) * u;
      const y = -0.66 + (0.56 - -0.66) * u;
      const z = 0.130 + (0.070 - 0.130) * u;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: stringColors[s],
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geo, mat);
    guitarLocal.add(line);
    stringData.push({
      line,
      geo,
      mat,
      xNut,
      xBridge,
      baseFreq: [82.4, 110, 146.8, 196, 246.9, 329.6][s],
    });
  }

  // Animated bright string-envelope ribbons (so vibrating strings read clearly even on small phone screens!)
  const glowRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glowRibbons: Array<{ mesh: THREE.Mesh; geo: THREE.PlaneGeometry }> = [];
  for (let s = 0; s < 3; s++) {
    const geo = new THREE.PlaneGeometry(0.018, 1.22, 2, 24);
    const mesh = new THREE.Mesh(geo, glowRibbonMat.clone());
    mesh.position.set(0, -0.05, 0.105);
    mesh.visible = false;
    guitarLocal.add(mesh);
    glowRibbons.push({ mesh, geo });
  }

  // Stationary node beads for harmonic mode (n=2, n=3)
  const nodeBeads: THREE.Mesh[] = [];
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const nodeGeo = new THREE.SphereGeometry(0.022, 12, 12);
  for (let i = 0; i < 4; i++) {
    const bead = new THREE.Mesh(nodeGeo, nodeMat);
    bead.visible = false;
    guitarLocal.add(bead);
    nodeBeads.push(bead);
  }

  // 3D Plectrum (pick) that plucks across the string over the soundhole
  const pickShape = new THREE.Shape();
  pickShape.moveTo(0, 0.045);
  pickShape.quadraticCurveTo(0.042, 0.01, 0.032, -0.028);
  pickShape.quadraticCurveTo(0, -0.055, -0.032, -0.028);
  pickShape.quadraticCurveTo(-0.042, 0.01, 0, 0.045);
  const pickGeo = new THREE.ExtrudeGeometry(pickShape, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
  const pickMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.15, emissive: 0xb45309, emissiveIntensity: 0.2 });
  const pick = new THREE.Mesh(pickGeo, pickMat);
  pick.position.set(-0.08, -0.26, 0.145);
  guitarLocal.add(pick);

  // Soundhole emitter helper point in guitarLocal
  const soundholeMarker = new THREE.Object3D();
  soundholeMarker.position.set(0, -0.26, 0.14);
  guitarLocal.add(soundholeMarker);

  // Concentric expanding acoustic wavefront rings from the guitar soundhole
  const guitarRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phaseOff: number }> = [];
  const ringGeo = new THREE.RingGeometry(0.92, 1.0, 64);
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0x67e8f9,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(0, 1.42, 0.38);
    group.add(mesh);
    guitarRings.push({ mesh, mat, phaseOff: i / 6 });
  }

  // ===== 2. BOOKSHELF SPEAKER (RIGHT-REAR) =====
  const speakerAnchor = new THREE.Group();
  speakerAnchor.position.set(2.55, 0.14, -0.95);
  speakerAnchor.rotation.y = -0.58;
  group.add(speakerAnchor);
  const spPlinth = buildSpeakerPlinth();
  spPlinth.position.set(2.55, 0, -0.95);
  spPlinth.rotation.y = -0.58;
  group.add(spPlinth);
  const spShadow = makeContactShadow(1.05, 0.45);
  spShadow.position.set(2.55, 0.015, -0.95);
  group.add(spShadow);

  const speakerPh = createPlaceholder(1.1, 2.2, 1.1, 0x38bdf8);
  speakerAnchor.add(speakerPh);

  const speakerScaleGroup = new THREE.Group();
  speakerAnchor.add(speakerScaleGroup);

  const speakerRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; off: number }> = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(0, 1.12, 0.62);
    speakerAnchor.add(mesh);
    speakerRings.push({ mesh, mat, off: i / 4 });
  }

  // ===== 3. ALTO SAXOPHONE (LEFT-REAR) =====
  const saxAnchor = new THREE.Group();
  saxAnchor.position.set(-2.35, 0.06, -0.82);
  saxAnchor.rotation.y = 0.56;
  group.add(saxAnchor);
  const saxShadow = makeContactShadow(0.95, 0.42);
  saxShadow.position.set(-2.35, 0.015, -0.82);
  group.add(saxShadow);

  const saxStandBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.62, 0.09, 28),
    new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.85, metalness: 0.15 }),
  );
  saxStandBase.position.set(-2.35, 0.045, -0.82);
  group.add(saxStandBase);

  const saxPh = createPlaceholder(0.85, 2.3, 0.9, 0xfbbf24);
  saxAnchor.add(saxPh);

  const saxRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; off: number }> = [];
  const saxScale = 2.35 / 1.891;
  const saxBellLocal = new THREE.Vector3(0.18 * saxScale, (-0.16 + 0.95) * saxScale, 0.47 * saxScale);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.copy(saxBellLocal);
    mesh.rotation.y = 0.35;
    saxAnchor.add(mesh);
    saxRings.push({ mesh, mat, off: i / 4 });
  }

  // ===== 4. OSCILLOSCOPE + DARK OAK BENCH + LIVE CRT WAVE SCREEN =====
  const benchAnchor = new THREE.Group();
  benchAnchor.position.set(-2.05, 0, 1.48);
  benchAnchor.rotation.y = 0.68;
  group.add(benchAnchor);
  benchAnchor.add(buildOakBench());
  const benchShadow = makeContactShadow(1.45, 0.45);
  benchShadow.position.set(-2.05, 0.015, 1.48);
  group.add(benchShadow);

  const scopeMount = new THREE.Group();
  scopeMount.position.set(-0.22, 0.96, 0.05);
  benchAnchor.add(scopeMount);
  const scopePh = createPlaceholder(1.15, 0.55, 0.45, 0x34d399);
  scopeMount.add(scopePh);

  // Live 3D studio CRT waveform screen mounted beside/above the oscilloscope
  const crtCanvas = document.createElement('canvas');
  crtCanvas.width = 512;
  crtCanvas.height = 288;
  const crtCtx = crtCanvas.getContext('2d');
  const crtTex = new THREE.CanvasTexture(crtCanvas);
  crtTex.colorSpace = THREE.SRGBColorSpace;
  crtTex.anisotropy = maxAnisotropy;

  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(0.32, 1.68, -0.14);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x161d2b, roughness: 0.52, metalness: 0.55 });
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.88, 0.07), frameMat);
  const screenMat = new THREE.MeshBasicMaterial({ map: crtTex });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.76), screenMat);
  screenMesh.position.z = 0.038;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.52, 12), frameMat);
  post.position.set(0, -0.52, 0);
  monitorGroup.add(bezel, screenMesh, post);
  benchAnchor.add(monitorGroup);

  const drawCrt = (t: number, variant: string, freqHz: number, modeLabel: string, ampScale: number) => {
    if (!crtCtx) return;
    const W = 512;
    const H = 288;
    crtCtx.fillStyle = '#06141a';
    crtCtx.fillRect(0, 0, W, H);

    // Subtle phosphor grid
    crtCtx.strokeStyle = 'rgba(52, 211, 153, 0.16)';
    crtCtx.lineWidth = 1;
    for (let x = 32; x < W; x += 48) {
      crtCtx.beginPath(); crtCtx.moveTo(x, 0); crtCtx.lineTo(x, H); crtCtx.stroke();
    }
    for (let y = 32; y < H; y += 48) {
      crtCtx.beginPath(); crtCtx.moveTo(0, y); crtCtx.lineTo(W, y); crtCtx.stroke();
    }
    crtCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    crtCtx.beginPath(); crtCtx.moveTo(0, H / 2 + 12); crtCtx.lineTo(W, H / 2 + 12); crtCtx.stroke();

    // Waveform
    const cycles = freqHz === 880 ? 8.0 : freqHz === 440 ? 4.0 : freqHz === 220 ? 2.0 : 3.2;
    const amp = 68 * ampScale;
    const env = variant === 'pluck' ? Math.exp(-t * 1.45) * 0.8 + 0.2 : 1.0;

    crtCtx.strokeStyle = variant === 'sax' ? '#fbbf24' : '#34d399';
    crtCtx.lineWidth = 4;
    crtCtx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const u = x / W;
      let yv = Math.sin(u * Math.PI * 2 * cycles - t * 22);
      if (variant === 'chord') {
        yv = 0.55 * Math.sin(u * Math.PI * 2 * 3 - t * 18)
          + 0.32 * Math.sin(u * Math.PI * 2 * 4.5 - t * 24)
          + 0.22 * Math.sin(u * Math.PI * 2 * 6 - t * 30);
      } else if (variant === 'harmonic') {
        yv = 0.65 * Math.sin(u * Math.PI * 2 * 2 - t * 18)
          + 0.4 * Math.sin(u * Math.PI * 2 * 4 - t * 28);
      } else if (variant === 'sax') {
        yv = 0.65 * Math.sin(u * Math.PI * 2 * cycles - t * 19)
          + 0.28 * Math.sin(u * Math.PI * 2 * cycles * 2 - t * 24)
          + 0.14 * Math.sin(u * Math.PI * 2 * cycles * 3 - t * 29);
      }
      const py = H / 2 + 12 - yv * amp * env;
      if (x === 0) crtCtx.moveTo(x, py);
      else crtCtx.lineTo(x, py);
    }
    crtCtx.stroke();

    // Header HUD text on CRT
    const lambdaCm = ((343 / Math.max(40, freqHz)) * 100).toFixed(1);
    crtCtx.fillStyle = '#0f272e';
    crtCtx.fillRect(0, 0, W, 42);
    crtCtx.font = 'bold 20px monospace';
    crtCtx.fillStyle = variant === 'sax' ? '#fcd34d' : '#6ee7b7';
    crtCtx.fillText(`f = ${freqHz} Гц`, 16, 28);
    crtCtx.fillStyle = '#93c5fd';
    crtCtx.fillText(`λ = ${lambdaCm} см`, 192, 28);
    crtCtx.fillStyle = '#e2e8f0';
    crtCtx.font = 'bold 16px sans-serif';
    crtCtx.fillText(modeLabel, 356, 27);

    crtTex.needsUpdate = true;
  };

  // ===== 5. LONGITUDINAL AIR-COMPRESSION PARTICLE CLOUD =====
  const airCount = 340;
  const airBase = new Float32Array(airCount * 3);
  const airPos = new Float32Array(airCount * 3);
  for (let i = 0; i < airCount; i++) {
    // Deterministic spread from guitar toward speaker & room
    const s1 = ((i * 73) % 1000) / 1000;
    const s2 = ((i * 197) % 1000) / 1000;
    const s3 = ((i * 389) % 1000) / 1000;
    const r = 0.65 + s1 * 4.4;
    const az = (s2 - 0.5) * 1.9 + 0.35; // fanned mainly rightward toward speaker & front
    const y = 0.75 + s3 * 1.85;
    airBase[i * 3] = Math.sin(az) * r;
    airBase[i * 3 + 1] = y;
    airBase[i * 3 + 2] = Math.cos(az) * r * 0.58;
  }
  airPos.set(airBase);
  const airGeo = new THREE.BufferGeometry();
  airGeo.setAttribute('position', new THREE.BufferAttribute(airPos, 3));
  const airMat = new THREE.PointsMaterial({
    color: 0x7dd3fc,
    size: 0.065,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const airPoints = new THREE.Points(airGeo, airMat);
  group.add(airPoints);

  // ===== LOAD ALL 4 REAL .GLB MODELS IN PARALLEL =====
  let disposed = false;
  const loadedRoots: THREE.Object3D[] = [];
  const loader = new GLTFLoader();

  const loadInto = (
    assetId: string,
    targetParent: THREE.Group,
    placeholder: THREE.Object3D,
    targetHeightOrSize: number,
    mode: 'height' | 'width',
    localOffsetY = 0,
  ) => {
    const fallbackUrl = findAssetUrl(assets ?? undefined, assetId);
    const getSrc = resolveUrl ? resolveUrl(assetId, fallbackUrl) : Promise.resolve(fallbackUrl);
    void getSrc.then((srcUrl) => {
      if (disposed || !srcUrl) return;
      loader.load(
        srcUrl,
        (gltf) => {
          if (disposed) {
            disposeObjectTree(gltf.scene);
            return;
          }
          const root = gltf.scene;
          dampMaterialForZeroGlare(root, maxAnisotropy);
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const refDim = mode === 'height' ? Math.max(size.y, 0.001) : Math.max(size.x, 0.001);
          const scale = targetHeightOrSize / refDim;
          root.scale.setScalar(scale);
          root.position.set(
            -center.x * scale,
            -box.min.y * scale + localOffsetY,
            -center.z * scale,
          );
          if (placeholder.parent) placeholder.parent.remove(placeholder);
          targetParent.add(root);
          loadedRoots.push(root);
        },
        undefined,
        () => {
          // Keep clean wireframe placeholder if network fails offline
        },
      );
    });
  };

  loadInto('mint-acoustic-guitar', guitarAnchor, guitarPh, 3.6, 'height', 0);
  loadInto('mint-bookshelf-speaker', speakerScaleGroup, speakerPh, 2.25, 'height', 0);
  loadInto('mint-alto-saxophone', saxAnchor, saxPh, 2.35, 'height', 0);
  loadInto('pf-oscilloscope-bench-station-495b09', scopeMount, scopePh, 1.55, 'width', 0);

  let lastCrtDraw = 0;

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const v = variant || 'wide';
    const timeSec = performance.now() * 0.001;

    // Determine acoustic mode from variant
    const isPluck = v === 'pluck';
    const isStanding = v === 'standing';
    const isHarmonic = v === 'harmonic';
    const isAir = v === 'airwave';
    const isSpeaker = v === 'speaker';
    const isSax = v === 'sax';
    const isScope = v === 'oscilloscope';
    const isWavelength = v === 'wavelength';
    const isChord = v === 'chord';
    const isFinale = v === 'finale';

    const nMode = isHarmonic ? (t < 0.5 ? 2 : 3) : 1;
    const freqHz = isWavelength
      ? (t < 0.33 ? 220 : t < 0.66 ? 440 : 880)
      : isHarmonic
        ? (nMode === 2 ? 440 : 660)
        : isSax
          ? 294
          : isSpeaker
            ? 110
            : 220;

    // === 1. Animate guitar strings (real standing waves) ===
    const dampEnv = isPluck ? Math.exp(-Math.max(0, t - 0.18) * 1.9) : 1.0;
    const pluckActive = isPluck ? (t < 0.18 ? 0 : 1) : 1;
    const activeAmp = (isStanding || isHarmonic ? 0.036 : isChord ? 0.030 : isPluck ? 0.044 : 0.020) * dampEnv * pluckActive;

    for (let s = 0; s < stringData.length; s++) {
      const sd = stringData[s];
      const posAttr = sd.geo.attributes.position as THREE.BufferAttribute;
      const shouldVibrate =
        isChord || isFinale || isAir
          ? true
          : isStanding || isHarmonic || isPluck
            ? (s === 2 || s === 3)
            : s === 2;
      const localAmp = shouldVibrate ? activeAmp * (isChord ? (0.65 + 0.35 * ((s % 2) + 0.5)) : 1.0) : 0.002;
      const omega = (14 + s * 3.5) * (nMode === 1 ? 1 : 1.45);
      for (let i = 0; i <= stringSegs; i++) {
        const u = i / stringSegs;
        const bx = sd.xBridge + (sd.xNut - sd.xBridge) * u;
        const by = -0.66 + (0.56 - -0.66) * u;
        const bz = 0.130 + (0.070 - 0.130) * u;
        const shape = Math.sin(nMode * Math.PI * u);
        const osc = Math.cos(omega * timeSec + s * 0.8);
        const oscZ = Math.sin(omega * timeSec + s * 0.8);
        posAttr.setXYZ(i, bx + shape * localAmp * osc, by, bz + shape * localAmp * 0.45 * oscZ);
      }
      posAttr.needsUpdate = true;
      sd.mat.color.setHex(
        shouldVibrate && (isPluck || isStanding || isHarmonic || isChord)
          ? (isHarmonic ? 0xfbbf24 : 0x38bdf8)
          : stringColors[s],
      );
    }

    // Glowing vibration envelope ribbons so motion pops clearly
    glowRibbons.forEach((rb, idx) => {
      const show = isPluck || isStanding || isHarmonic || isChord || isFinale;
      rb.mesh.visible = show;
      if (!show) return;
      const posAttr = rb.geo.attributes.position as THREE.BufferAttribute;
      const sx = (idx - 1) * 0.022;
      for (let i = 0; i < posAttr.count; i++) {
        const origY = posAttr.getY(i);
        const u = Math.max(0, Math.min(1, (origY + 0.61) / 1.22));
        const halfW = 0.005 + Math.abs(Math.sin(nMode * Math.PI * u)) * (activeAmp * 1.45 + 0.004 * Math.sin(timeSec * 20));
        const side = i % 3 === 0 ? -1 : i % 3 === 2 ? 1 : 0;
        posAttr.setX(i, sx + side * halfW);
      }
      posAttr.needsUpdate = true;
      const m = rb.mesh.material as THREE.MeshBasicMaterial;
      m.color.setHex(isHarmonic ? 0xfbbf24 : 0x38bdf8);
      m.opacity = 0.16 + 0.25 * dampEnv * pluckActive;
    });

    // Harmonic stationary node beads
    nodeBeads.forEach((b, i) => {
      if (isHarmonic && i < nMode - 1) {
        const u = (i + 1) / nMode;
        b.visible = true;
        b.position.set(0, -0.66 + (0.56 - -0.66) * u, 0.130 + (0.070 - 0.130) * u);
      } else {
        b.visible = false;
      }
    });

    // === 2. Animate Plectrum (pick) ===
    if (isPluck) {
      const px = t < 0.2 ? THREE.MathUtils.lerp(-0.11, 0.045, t / 0.2) : THREE.MathUtils.lerp(0.045, 0.16, Math.min(1, (t - 0.2) / 0.35));
      pick.visible = true;
      pick.position.set(px, -0.26 + Math.sin(t * 6) * 0.015, 0.148);
      pick.rotation.set(0.1, 0.2, -0.25 + (t < 0.2 ? -0.2 : 0.35));
    } else if (isChord) {
      const strum = (Math.sin(timeSec * 2.8) * 0.5 + 0.5);
      pick.visible = true;
      pick.position.set(-0.09 + strum * 0.22, -0.28, 0.148);
      pick.rotation.set(0.1, 0.15, -0.3 + strum * 0.6);
    } else {
      pick.visible = false;
    }

    // === 3. Expanding concentric wavefront rings from Guitar Soundhole ===
    soundholeMarker.getWorldPosition(_worldOrigin);
    const ringPower = isPluck ? (t < 0.18 ? 0 : dampEnv) : isScope || isSax ? 0.45 : 1.0;
    guitarRings.forEach((r) => {
      const cyc = (timeSec * (isWavelength ? (freqHz / 440) * 0.72 : 0.58) + r.phaseOff) % 1;
      const sc = 0.22 + cyc * (isAir || isFinale || isChord ? 3.8 : 2.5);
      r.mesh.position.set(_worldOrigin.x, _worldOrigin.y, _worldOrigin.z + 0.08 + cyc * 1.45);
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - cyc) * 0.55 * ringPower;
      r.mat.color.setHex(isHarmonic ? 0xfbbf24 : 0x38bdf8);
    });

    // === 4. Speaker pulse & pressure rings ===
    const spPulse = (isSpeaker ? 1.0 : isFinale || isAir || isChord ? 0.75 : 0.35);
    const beat = Math.sin(timeSec * (isSpeaker ? 16 : 9)) * 0.032 * spPulse;
    speakerScaleGroup.scale.set(1 + beat * 0.5, 1 - beat * 0.25, 1 + beat * 1.4);
    speakerRings.forEach((r) => {
      const cyc = (timeSec * 0.72 + r.off) % 1;
      r.mesh.position.set(0, 1.12, 0.56 + cyc * 2.1);
      r.mesh.scale.setScalar(0.32 + cyc * 1.9);
      r.mat.opacity = (1 - cyc) * (isSpeaker ? 0.72 : 0.38) * spPulse;
    });

    // === 5. Saxophone golden acoustic rings from the bell ===
    const saxPower = isSax ? 1.0 : isFinale || isChord ? 0.78 : 0.35;
    saxRings.forEach((r) => {
      const cyc = (timeSec * 0.62 + r.off) % 1;
      r.mesh.position.set(
        saxBellLocal.x + cyc * 0.65,
        saxBellLocal.y + cyc * 0.25,
        saxBellLocal.z + cyc * 1.85,
      );
      r.mesh.scale.setScalar(0.24 + cyc * 1.7);
      r.mat.opacity = (1 - cyc) * 0.65 * saxPower;
    });

    // === 6. Longitudinal air-compression particle cloud ===
    const airAttr = airGeo.attributes.position as THREE.BufferAttribute;
    const airAmp = isAir ? 0.22 : isPluck || isChord || isFinale ? 0.14 : 0.08;
    const kWave = isWavelength ? (freqHz / 220) * 2.2 : 2.6;
    for (let i = 0; i < airCount; i++) {
      const bx = airBase[i * 3];
      const by = airBase[i * 3 + 1];
      const bz = airBase[i * 3 + 2];
      const dist = Math.hypot(bx, bz);
      _worldDir.set(bx, 0, bz).normalize();
      const disp = Math.sin(kWave * dist - timeSec * 8.5) * airAmp;
      airAttr.setXYZ(i, bx + _worldDir.x * disp, by, bz + _worldDir.z * disp);
    }
    airAttr.needsUpdate = true;
    airMat.opacity = isAir ? 0.85 : isScope ? 0.32 : 0.52;

    // === 7. Throttle live CRT oscilloscope texture update (~20fps) ===
    const nowMs = performance.now();
    if (nowMs - lastCrtDraw > 48) {
      lastCrtDraw = nowMs;
      const modeLbl = isHarmonic
        ? `ГАРМОНИКА n=${nMode}`
        : isSax
          ? 'ТЕМБР САКС'
          : isChord
            ? 'АККОРД'
            : isPluck
              ? 'ЩИПОК'
              : isSpeaker
                ? 'БАС / ДАВЛ.'
                : 'СИНУС';
      drawCrt(timeSec, v, freqHz, modeLbl, isScope || isWavelength ? 1.0 : 0.88);
    }

    // === 8. Cinematic Director Camera Shots (11 distinct plans!) ===
    let label = 'ОБЩИЙ ПЛАН · АКУСТИЧЕСКАЯ СТУДИЯ';
    let fov = 46;
    let shake = 0;

    if (isWideLike(v)) {
      const sway = (t - 0.5) * 0.9;
      _tmpPos.set(sway, 2.75 + Math.sin(t * Math.PI) * 0.25, 7.6 - t * 0.8);
      _tmpTarget.set(0.0, 1.55, -0.15);
      fov = 48;
      label = 'ПЛАН 1 · СТУДИЯ: 4 ИНСТРУМЕНТА';
    } else if (isPluck) {
      // Dramatic fly-in right up close to the guitar strings!
      const p = Math.min(1, t / 0.24);
      const ease = p * p * (3 - 2 * p);
      _tmpPos.set(
        THREE.MathUtils.lerp(2.2, 0.28, ease),
        THREE.MathUtils.lerp(2.15, 1.52, ease),
        THREE.MathUtils.lerp(4.4, 1.82, ease),
      );
      _tmpTarget.set(0.02, 1.44, 0.14);
      fov = 38;
      label = 'МАКРО · ЩИПОК СТРУНЫ';
      if (t >= 0.18 && t < 0.30) shake = 0.014 * (1 - (t - 0.18) / 0.12);
    } else if (isStanding) {
      _tmpPos.set(-0.95 + t * 1.4, 1.78, 2.25);
      _tmpTarget.set(0.02, 1.72, 0.12);
      fov = 40;
      label = 'СТОЯЧАЯ ВОЛНА · ОСНОВНОЙ ТОН n = 1';
    } else if (isHarmonic) {
      _tmpPos.set(0.85 - t * 0.4, 2.05, 2.15);
      _tmpTarget.set(0.02, 1.92, 0.10);
      fov = 39;
      label = `ОБЕРТОНЫ · УЗЛЫ ГАРМОНИКИ n = ${nMode}`;
    } else if (isAir) {
      _tmpPos.set(0.8 + t * 1.1, 2.35, 5.8 + t * 0.6);
      _tmpTarget.set(1.15, 1.4, -0.2);
      fov = 49;
      label = 'ПРОДОЛЬНАЯ ВОЛНА · СЖАТИЕ ВОЗДУХА';
    } else if (isSpeaker) {
      _tmpPos.set(1.1 + t * 0.45, 1.65, 2.35);
      _tmpTarget.set(2.55, 1.22, -0.95);
      fov = 43;
      label = 'ДИНАМИК · ИМПУЛЬС ДАВЛЕНИЯ';
    } else if (isSax) {
      _tmpPos.set(-0.85 - t * 0.3, 1.85, 2.25);
      _tmpTarget.set(-2.25, 1.32, -0.65);
      fov = 42;
      label = 'САКСОФОН · РЕЗОНАНС В ТРУБЕ';
    } else if (isScope) {
      _tmpPos.set(-0.35, 1.95, 3.65);
      _tmpTarget.set(-1.95, 1.48, 1.45);
      fov = 40;
      label = 'ОСЦИЛЛОГРАФ · ЖИВАЯ СИНУСОИДА';
    } else if (isWavelength) {
      _tmpPos.set(-0.62, 1.78, 3.12);
      _tmpTarget.set(-1.82, 1.65, 1.35);
      fov = 36;
      label = `СРАВНЕНИЕ ЧАСТОТ · f = ${freqHz} Гц`;
    } else if (isChord) {
      const a = -0.55 + t * 1.15;
      _tmpPos.set(Math.sin(a) * 3.1, 1.72 + Math.sin(t * Math.PI) * 0.3, Math.cos(a) * 3.1);
      _tmpTarget.set(0.0, 1.55, 0.05);
      fov = 44;
      label = 'АККОРД · СУПЕРПОЗИЦИЯ ВОЛН';
    } else if (isFinale) {
      const a = 0.25 - t * 0.55;
      _tmpPos.set(Math.sin(a) * (7.2 + t * 1.4), 2.85 + t * 0.8, Math.cos(a) * (7.2 + t * 1.4));
      _tmpTarget.set(0.0, 1.4, -0.1);
      fov = 50;
      label = 'ФИНАЛ · ВСЯ СТУДИЯ В РЕЗОНАНСЕ';
    } else {
      _tmpPos.set(0.4, 2.5, 7.1);
      _tmpTarget.set(0, 1.5, 0);
      fov = 47;
    }

    return {
      pos: _tmpPos.clone(),
      target: _tmpTarget.clone(),
      fov,
      label,
      shake,
      flash: 0,
      flashColor: 'rgba(56,189,248,0)',
    };
  };

  const dispose = () => {
    disposed = true;
    scene.remove(group);
    loadedRoots.forEach((r) => disposeObjectTree(r));
    disposeObjectTree(group);
    crtTex.dispose();
  };

  return { update, dispose };
}

function isWideLike(v: string): boolean {
  return !v || v === 'wide' || v === 'intro';
}
