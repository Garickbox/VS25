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

// Verified binary centerline bounds for mint-acoustic-guitar (shifted by center.z = 0.0038)
// y=-0.66 -> z_max=0.0805, y=-0.50 -> z_max=0.1071, y=-0.25 -> z_max=0.0880, y=0.56 -> z_max=0.0451
function guitarFrontZ(u: number): number {
  const y = -0.66 + (0.56 - -0.66) * u;
  // Piece-wise clearance strictly above the measured wood/rosette bulge (+0.011 local clearance)
  if (y < -0.50) {
    const k = (y - -0.66) / 0.16;
    return THREE.MathUtils.lerp(0.094, 0.119, k);
  }
  if (y < -0.25) {
    const k = (y - -0.50) / 0.25;
    return THREE.MathUtils.lerp(0.119, 0.102, k);
  }
  if (y < 0.0) {
    const k = (y - -0.25) / 0.25;
    return THREE.MathUtils.lerp(0.102, 0.092, k);
  }
  const k = Math.min(1, y / 0.56);
  return THREE.MathUtils.lerp(0.092, 0.060, k);
}

// Verified sax bell centroid (shifted by center=(0.0019, -0.0046, -0.0034))
const SAX_CENTER_X = 0.0019;
const SAX_CENTER_Z = -0.0034;
const SAX_MIN_Y = -0.9499;
const SAX_SCALE = 2.35 / 1.8906;
const SAX_BELL_LOCAL = new THREE.Vector3(
  (0.136 - SAX_CENTER_X) * SAX_SCALE,
  (-0.246 - SAX_MIN_Y) * SAX_SCALE,
  (0.424 - SAX_CENTER_Z) * SAX_SCALE,
);

const _tmpPos = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _worldOrigin = new THREE.Vector3();
const _waveTarget = new THREE.Vector3();
const _worldDir = new THREE.Vector3();

function dampMaterialForZeroGlare(
  obj: THREE.Object3D,
  maxAnisotropy: number,
  maxMetalness: number,
  envIntensity: number,
): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std && 'envMapIntensity' in std) {
        std.envMapIntensity = envIntensity;
        // Mint GLBs ship metallicFactor=1.0 + roughnessMap, so clamp metalness directly
        if (typeof std.metalness === 'number') {
          std.metalness = Math.min(std.metalness, maxMetalness);
        }
        if (typeof std.roughness === 'number') {
          std.roughness = Math.max(std.roughness, 0.52);
        }
        if (std.emissiveIntensity && std.emissiveIntensity > 0.2) {
          std.emissiveIntensity = 0.15;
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
  const metal = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.48 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.06 });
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
  spine.rotation.x = -0.10;
  g.add(spine);
  return g;
}

function buildOakBench(): THREE.Group {
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.84, metalness: 0.04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.48, metalness: 0.55 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.09, 0.96), oak);
  top.position.y = 0.915;
  g.add(top);
  for (const lx of [-0.82, 0.82]) {
    for (const lz of [-0.36, 0.36]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.87, 0.07), steel);
      leg.position.set(lx, 0.435, lz);
      g.add(leg);
    }
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.05, 0.05), steel);
  bar.position.set(0, 0.24, 0);
  g.add(bar);
  return g;
}

function buildSpeakerPlinth(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.78, metalness: 0.18 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45, metalness: 0.4, transparent: true, opacity: 0.5 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.32), body);
  slab.position.y = 0.07;
  const ring = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.025, 1.36), trim);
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

  // Clean charcoal acoustic studio — zero bloom, rich contrast
  scene.background = new THREE.Color(0x0c1220);
  scene.fog = new THREE.FogExp2(0x0c1220, 0.018);

  // Balanced 3-point soft lighting (no harsh point-light hotspots!)
  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.72);
  const key = new THREE.DirectionalLight(0xfff1dc, 1.15);
  key.position.set(6, 9, 10);
  const fill = new THREE.DirectionalLight(0xbfd7ff, 0.55);
  fill.position.set(-7, 5, 6);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.45);
  rim.position.set(0, 7, -8);
  group.add(hemi, key, fill, rim);

  // Studio floor & wide panoramic stage arc
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.90, metalness: 0.06 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const stageMat = new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.85, metalness: 0.12 });
  const stageRing = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.2, 0.08, 64), stageMat);
  stageRing.position.y = -0.04;
  group.add(stageRing);

  const grid = new THREE.GridHelper(18, 36, 0x243247, 0x162033);
  grid.position.y = 0.01;
  group.add(grid);

  // Curved rear acoustic diffuser wall
  const wallGeo = new THREE.CylinderGeometry(9.6, 9.6, 6.2, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76);
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x141c2c,
    roughness: 0.95,
    metalness: 0.04,
    side: THREE.BackSide,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, 3.05, 0.9);
  group.add(wall);

  const slatMat = new THREE.MeshStandardMaterial({ color: 0x2f231a, roughness: 0.86, metalness: 0.04 });
  const slatGeo = new THREE.BoxGeometry(0.14, 4.2, 0.1);
  const slatCount = 21;
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, slatCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < slatCount; i++) {
    const u = (i / (slatCount - 1)) - 0.5;
    const ang = Math.PI + u * 1.5;
    const r = 9.2;
    dummy.position.set(Math.sin(ang) * r, 2.1, Math.cos(ang) * r + 0.9);
    dummy.rotation.set(0, ang, 0);
    dummy.updateMatrix();
    slats.setMatrixAt(i, dummy.matrix);
  }
  slats.computeBoundingSphere();
  group.add(slats);

  // Clean UNOBSTRUCTED 4-instrument panoramic arc (left → right, ZERO overlapping sightlines!):
  //   SAX (-3.15, -0.35)  —  GUITAR HERO (-0.75, +0.25)  —  SCOPE+CRT (+1.65, +0.05)  —  SPEAKER (+3.85, -0.35)

  // ===== 1. ALTO SAXOPHONE (LEFT) =====
  const saxAnchor = new THREE.Group();
  saxAnchor.position.set(-3.15, 0.06, -0.35);
  saxAnchor.rotation.y = 0.50;
  group.add(saxAnchor);
  const saxShadow = makeContactShadow(0.95, 0.44);
  saxShadow.position.set(-3.15, 0.015, -0.35);
  group.add(saxShadow);

  const saxStandBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.62, 0.09, 28),
    new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.85, metalness: 0.15 }),
  );
  saxStandBase.position.set(-3.15, 0.045, -0.35);
  group.add(saxStandBase);

  const saxPh = createPlaceholder(0.85, 2.3, 0.9, 0xfbbf24);
  saxAnchor.add(saxPh);

  const torusGeo = new THREE.TorusGeometry(0.45, 0.018, 12, 48);
  const saxRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; off: number }> = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(torusGeo, mat);
    mesh.position.copy(SAX_BELL_LOCAL);
    mesh.rotation.y = 0.25;
    saxAnchor.add(mesh);
    saxRings.push({ mesh, mat, off: i / 4 });
  }

  // ===== 2. HERO: ACOUSTIC GUITAR (CENTER-LEFT) =====
  const guitarAnchor = new THREE.Group();
  guitarAnchor.position.set(-0.75, 0.14, 0.25);
  guitarAnchor.rotation.set(-0.08, 0.10, 0.0);
  group.add(guitarAnchor);
  const gStand = buildGuitarStand();
  gStand.position.set(-0.75, 0, 0.25);
  gStand.rotation.y = 0.10;
  group.add(gStand);
  const gShadow = makeContactShadow(1.15, 0.50);
  gShadow.position.set(-0.75, 0.015, 0.25);
  group.add(gShadow);

  // Guitar local coordinate space EXACTLY aligned to loadInto's centered box:
  // scale = 3.6 / 1.8967 = 1.8980, position.y = -(-0.9382) * scale
  const gScale = 3.6 / 1.8967;
  const guitarLocal = new THREE.Group();
  guitarLocal.scale.setScalar(gScale);
  guitarLocal.position.set(0, 0.9382 * gScale, 0);
  guitarAnchor.add(guitarLocal);

  const guitarPh = createPlaceholder(0.95, 2.8, 0.35, 0xf59e0b);
  guitarAnchor.add(guitarPh);

  // 6 REAL 3D RIBBON/STRIP STRINGS (NOT 1px WebGL lines!) glued flush over guitarFrontZ(u)
  const stringSegs = 32;
  const stringCount = 6;
  const stringBaseColors = [0xd97706, 0xf59e0b, 0xe2e8f0, 0xcbd5e1, 0x93c5fd, 0x67e8f9];
  const stringWidths = [0.0068, 0.0058, 0.0050, 0.0044, 0.0039, 0.0035];
  const stringMeshes: Array<{
    mesh: THREE.Mesh;
    geo: THREE.BufferGeometry;
    mat: THREE.MeshBasicMaterial;
    xNut: number;
    xBridge: number;
    halfW: number;
    baseColor: number;
  }> = [];

  for (let s = 0; s < stringCount; s++) {
    const t = s / (stringCount - 1) - 0.5;
    const xNut = t * 0.068;
    const xBridge = t * 0.092;
    const halfW = stringWidths[s] * 0.5;
    // Two vertices per longitudinal station (left & right edge of flat metallic string ribbon)
    const positions = new Float32Array((stringSegs + 1) * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < stringSegs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: stringBaseColors[s],
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    guitarLocal.add(mesh);
    stringMeshes.push({ mesh, geo, mat, xNut, xBridge, halfW, baseColor: stringBaseColors[s] });
  }

  // Soft translucent standing-wave envelope halo behind the vibrating strings (placed strictly OUTSIDE body!)
  const envGeo = new THREE.PlaneGeometry(0.02, 1.22, 2, 28);
  const envMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const envMesh = new THREE.Mesh(envGeo, envMat);
  envMesh.position.set(0, -0.05, 0.122);
  envMesh.visible = false;
  guitarLocal.add(envMesh);

  // Harmonic stationary node beads (yellow glowing markers placed strictly in front of string face)
  const nodeBeads: THREE.Mesh[] = [];
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const nodeGeo = new THREE.SphereGeometry(0.020, 14, 14);
  for (let i = 0; i < 4; i++) {
    const bead = new THREE.Mesh(nodeGeo, nodeMat);
    bead.visible = false;
    guitarLocal.add(bead);
    nodeBeads.push(bead);
  }

  // Bridge & Nut subtle accent strips so string endpoints visibly anchor onto the guitar
  const anchorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.3 });
  const bridgeBar = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.012, 0.012), anchorMat);
  bridgeBar.position.set(0, -0.66, guitarFrontZ(0) - 0.004);
  const nutBar = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.010, 0.010), anchorMat);
  nutBar.position.set(0, 0.56, guitarFrontZ(1) - 0.004);
  guitarLocal.add(bridgeBar, nutBar);

  // 3D Plectrum (pick) right over the soundhole (y=-0.25, z=guitarFrontZ(0.336))
  const pickShape = new THREE.Shape();
  pickShape.moveTo(0, 0.044);
  pickShape.quadraticCurveTo(0.040, 0.010, 0.030, -0.026);
  pickShape.quadraticCurveTo(0, -0.050, -0.030, -0.026);
  pickShape.quadraticCurveTo(-0.040, 0.010, 0, 0.044);
  const pickGeo = new THREE.ExtrudeGeometry(pickShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  const pickMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.15,
    emissive: 0x92400e,
    emissiveIntensity: 0.25,
  });
  const pick = new THREE.Mesh(pickGeo, pickMat);
  guitarLocal.add(pick);

  const soundholeU = (-0.25 - -0.66) / (0.56 - -0.66);
  const soundholeZ = guitarFrontZ(soundholeU);
  const soundholeMarker = new THREE.Object3D();
  soundholeMarker.position.set(0, -0.25, soundholeZ + 0.02);
  guitarLocal.add(soundholeMarker);

  // 3D TORUS acoustic wavefronts propagating OUTWARD + ACROSS the room toward the oscilloscope & speaker!
  const guitarRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phaseOff: number }> = [];
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0x67e8f9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(torusGeo, mat);
    mesh.rotation.y = Math.PI * 0.42; // tilted facing across the room toward scope/speaker
    group.add(mesh);
    guitarRings.push({ mesh, mat, phaseOff: i / 5 });
  }

  // Visible 3D traveling sine-wave bridge ribbon connecting Guitar soundhole → Oscilloscope / Speaker!
  const waveSegs = 64;
  const waveRibbonGeo = new THREE.PlaneGeometry(1, 0.11, waveSegs, 1);
  const waveRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waveRibbon = new THREE.Mesh(waveRibbonGeo, waveRibbonMat);
  group.add(waveRibbon);

  // ===== 3. OSCILLOSCOPE + DARK OAK BENCH + LIVE CRT SCREEN (CENTER-RIGHT, NO OVERLAP!) =====
  const benchAnchor = new THREE.Group();
  benchAnchor.position.set(1.65, 0, 0.08);
  benchAnchor.rotation.y = -0.22;
  group.add(benchAnchor);
  benchAnchor.add(buildOakBench());
  const benchShadow = makeContactShadow(1.38, 0.44);
  benchShadow.position.set(1.65, 0.015, 0.08);
  group.add(benchShadow);

  const scopeMount = new THREE.Group();
  scopeMount.position.set(-0.24, 0.96, 0.14);
  benchAnchor.add(scopeMount);
  const scopePh = createPlaceholder(1.10, 0.50, 0.42, 0x34d399);
  scopeMount.add(scopePh);

  // Live 3D studio CRT waveform screen mounted cleanly on the rear tabletop edge (post grounded flush at y=0.96!)
  const crtCanvas = document.createElement('canvas');
  crtCanvas.width = 512;
  crtCanvas.height = 288;
  const crtCtx = crtCanvas.getContext('2d');
  const crtTex = new THREE.CanvasTexture(crtCanvas);
  crtTex.colorSpace = THREE.SRGBColorSpace;
  crtTex.anisotropy = maxAnisotropy;

  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(0.08, 1.88, -0.26);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x161d2b, roughness: 0.55, metalness: 0.45 });
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.92, 0.07), frameMat);
  const screenMat = new THREE.MeshBasicMaterial({ map: crtTex });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.80), screenMat);
  screenMesh.position.z = 0.038;
  // Grounded stand from tabletop y=0.96 up to bezel bottom y=1.42 (height=0.46, center y=-0.69 relative to 1.88)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.46, 12), frameMat);
  post.position.set(0, -0.69, 0);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.03, 20), frameMat);
  foot.position.set(0, -0.905, 0);
  monitorGroup.add(bezel, screenMesh, post, foot);
  benchAnchor.add(monitorGroup);

  const drawCrt = (t: number, variant: string, freqHz: number, modeLabel: string, ampScale: number) => {
    if (!crtCtx) return;
    const W = 512;
    const H = 288;
    crtCtx.fillStyle = '#051318';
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
    crtCtx.beginPath(); crtCtx.moveTo(0, H / 2 + 16); crtCtx.lineTo(W, H / 2 + 16); crtCtx.stroke();

    const cycles = freqHz === 880 ? 8.0 : freqHz === 440 ? 4.0 : freqHz === 220 ? 2.0 : 3.2;
    const amp = 72 * ampScale;
    const env = variant === 'pluck' ? Math.exp(-t * 1.1) * 0.72 + 0.28 : 1.0;

    crtCtx.strokeStyle = variant === 'sax' ? '#fbbf24' : '#34d399';
    crtCtx.lineWidth = 4.5;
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
      const py = H / 2 + 16 - yv * amp * env;
      if (x === 0) crtCtx.moveTo(x, py);
      else crtCtx.lineTo(x, py);
    }
    crtCtx.stroke();

    // Header HUD — right-aligned modeLabel so text NEVER clips off right edge!
    const lambdaCm = ((343 / Math.max(40, freqHz)) * 100).toFixed(1);
    crtCtx.fillStyle = '#0e242c';
    crtCtx.fillRect(0, 0, W, 44);
    crtCtx.textAlign = 'left';
    crtCtx.font = 'bold 20px monospace';
    crtCtx.fillStyle = variant === 'sax' ? '#fcd34d' : '#6ee7b7';
    crtCtx.fillText(`f=${freqHz} Гц`, 14, 29);
    crtCtx.fillStyle = '#93c5fd';
    crtCtx.fillText(`λ=${lambdaCm} см`, 158, 29);
    crtCtx.textAlign = 'right';
    crtCtx.fillStyle = '#f1f5f9';
    crtCtx.font = 'bold 16px sans-serif';
    crtCtx.fillText(modeLabel, W - 14, 28);
    crtCtx.textAlign = 'left';

    crtTex.needsUpdate = true;
  };

  // ===== 4. BOOKSHELF SPEAKER (RIGHT) =====
  const speakerAnchor = new THREE.Group();
  speakerAnchor.position.set(3.85, 0.14, -0.35);
  speakerAnchor.rotation.y = -0.52;
  group.add(speakerAnchor);
  const spPlinth = buildSpeakerPlinth();
  spPlinth.position.set(3.85, 0, -0.35);
  spPlinth.rotation.y = -0.52;
  group.add(spPlinth);
  const spShadow = makeContactShadow(1.05, 0.45);
  spShadow.position.set(3.85, 0.015, -0.35);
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
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(torusGeo, mat);
    mesh.position.set(0, 1.12, 0.62);
    speakerAnchor.add(mesh);
    speakerRings.push({ mesh, mat, off: i / 4 });
  }

  // ===== 5. LONGITUDINAL AIR-COMPRESSION PARTICLE FIELD (Guitar → Speaker) =====
  const airCount = 360;
  const airBase = new Float32Array(airCount * 3);
  const airPos = new Float32Array(airCount * 3);
  for (let i = 0; i < airCount; i++) {
    const s1 = ((i * 73) % 1000) / 1000;
    const s2 = ((i * 197) % 1000) / 1000;
    const s3 = ((i * 389) % 1000) / 1000;
    // Distributed cleanly across the studio from guitar (-0.5) to speaker (+3.6)
    const x = -0.25 + s1 * 3.85;
    const y = 0.85 + s3 * 1.45;
    const z = 0.05 + (s2 - 0.5) * 1.25;
    airBase[i * 3] = x;
    airBase[i * 3 + 1] = y;
    airBase[i * 3 + 2] = z;
  }
  airPos.set(airBase);
  const airGeo = new THREE.BufferGeometry();
  airGeo.setAttribute('position', new THREE.BufferAttribute(airPos, 3));
  const airMat = new THREE.PointsMaterial({
    color: 0x7dd3fc,
    size: 0.072,
    transparent: true,
    opacity: 0.60,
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
    maxMetalness: number,
    envIntensity: number,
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
          dampMaterialForZeroGlare(root, maxAnisotropy, maxMetalness, envIntensity);
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const refDim = mode === 'height' ? Math.max(size.y, 0.001) : Math.max(size.x, 0.001);
          const scale = targetHeightOrSize / refDim;
          root.scale.setScalar(scale);
          root.position.set(
            -center.x * scale,
            -box.min.y * scale,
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

  // Guitar (wood): low metalness (0.12), soft env (0.25)
  loadInto('mint-acoustic-guitar', guitarAnchor, guitarPh, 3.6, 'height', 0.12, 0.25);
  // Speaker (wood/matte cabinet): low-mid metalness (0.28), soft env (0.28)
  loadInto('mint-bookshelf-speaker', speakerScaleGroup, speakerPh, 2.25, 'height', 0.28, 0.28);
  // Saxophone (brass): warm metallic (0.72), controlled env (0.42) so zero white glare
  loadInto('mint-alto-saxophone', saxAnchor, saxPh, 2.35, 'height', 0.72, 0.42);
  // Oscilloscope bench station: matte plastic/steel
  loadInto('pf-oscilloscope-bench-station-495b09', scopeMount, scopePh, 1.48, 'width', 0.35, 0.30);

  let lastCrtDraw = 0;

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const v = variant || 'wide';
    const timeSec = performance.now() * 0.001;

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

    // === 1. Animate 6 REAL 3D ribbon strings ===
    // In 'pluck': t in [0..0.16] pulls string sideways in triangular bend; t > 0.16 releases with damped oscillation!
    const isPulling = isPluck && t < 0.16;
    const releaseT = isPluck ? Math.max(0, t - 0.16) : t;
    const dampEnv = isPluck ? Math.exp(-releaseT * 1.45) : 1.0;
    const activeAmp = (isStanding || isHarmonic ? 0.042 : isChord ? 0.032 : isPluck ? 0.052 : 0.022) * dampEnv;
    const pullFrac = isPulling ? (t / 0.16) : 0;

    for (let s = 0; s < stringMeshes.length; s++) {
      const sd = stringMeshes[s];
      const posAttr = sd.geo.attributes.position as THREE.BufferAttribute;
      const isHeroStr = s === 2 || s === 3;
      const vibrateThis = isChord || isFinale || isAir ? true : isStanding || isHarmonic || isPluck ? isHeroStr : s === 2;
      const localAmp = vibrateThis ? activeAmp * (isChord ? (0.65 + 0.35 * ((s % 2) + 0.5)) : 1.0) : 0.002;
      const omega = (15 + s * 3.2) * (nMode === 1 ? 1 : 1.38);

      for (let i = 0; i <= stringSegs; i++) {
        const u = i / stringSegs;
        const bx = sd.xBridge + (sd.xNut - sd.xBridge) * u;
        const by = -0.66 + (0.56 - -0.66) * u;
        const bz = guitarFrontZ(u);

        let dx = 0;
        let dz = 0;
        if (isPulling && isHeroStr) {
          // Triangular pluck tent peaking right at the soundhole (u ≈ soundholeU)
          const tent = u <= soundholeU ? u / soundholeU : (1 - u) / (1 - soundholeU);
          dx = tent * 0.068 * pullFrac;
          dz = tent * 0.012 * pullFrac;
        } else if (vibrateThis) {
          const shape = Math.sin(nMode * Math.PI * u);
          dx = shape * localAmp * Math.cos(omega * timeSec + s * 0.7);
          dz = Math.abs(shape) * localAmp * 0.18;
        }

        // Write left & right edge of thick 3D ribbon string
        const extraThick = vibrateThis && (isPluck || isStanding || isHarmonic) ? 1.55 : 1.0;
        const hw = sd.halfW * extraThick;
        posAttr.setXYZ(i * 2, bx + dx - hw, by, bz + dz);
        posAttr.setXYZ(i * 2 + 1, bx + dx + hw, by, bz + dz);
      }
      posAttr.needsUpdate = true;

      if (vibrateThis && (isPluck || isStanding || isHarmonic || isChord)) {
        sd.mat.color.setHex(isHarmonic ? 0xfbbf24 : 0x38bdf8);
      } else {
        sd.mat.color.setHex(sd.baseColor);
      }
    }

    // Soft standing-wave envelope halo (strictly outside body surface!)
    const showEnv = isPluck || isStanding || isHarmonic || isChord || isFinale;
    envMesh.visible = showEnv && !isPulling;
    if (envMesh.visible) {
      const posAttr = envGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const origY = posAttr.getY(i);
        const u = Math.max(0, Math.min(1, (origY + 0.61) / 1.22));
        const halfW = 0.008 + Math.abs(Math.sin(nMode * Math.PI * u)) * (activeAmp * 1.45 + 0.006 * Math.sin(timeSec * 18));
        const side = i % 3 === 0 ? -1 : i % 3 === 2 ? 1 : 0;
        posAttr.setX(i, side * halfW);
        posAttr.setZ(i, guitarFrontZ(u) - 0.122 - 0.002);
      }
      posAttr.needsUpdate = true;
      envMat.color.setHex(isHarmonic ? 0xfbbf24 : 0x38bdf8);
      envMat.opacity = 0.22 + 0.20 * dampEnv;
    }

    // Harmonic stationary node beads
    nodeBeads.forEach((b, i) => {
      if (isHarmonic && i < nMode - 1) {
        const u = (i + 1) / nMode;
        b.visible = true;
        b.position.set(0, -0.66 + (0.56 - -0.66) * u, guitarFrontZ(u) + 0.015);
      } else {
        b.visible = false;
      }
    });

    // === 2. Animate Plectrum (pick) ===
    if (isPluck) {
      pick.visible = true;
      const px = isPulling
        ? THREE.MathUtils.lerp(-0.02, 0.070, pullFrac)
        : THREE.MathUtils.lerp(0.070, 0.18, Math.min(1, (t - 0.16) / 0.28));
      pick.position.set(px, -0.25, soundholeZ + 0.026);
      pick.rotation.set(0.08, 0.2, isPulling ? -0.35 : 0.35);
    } else if (isChord) {
      const strum = Math.sin(timeSec * 3.0) * 0.5 + 0.5;
      pick.visible = true;
      pick.position.set(-0.08 + strum * 0.20, -0.25, soundholeZ + 0.026);
      pick.rotation.set(0.08, 0.15, -0.3 + strum * 0.6);
    } else {
      pick.visible = false;
    }

    // === 3. 3D Torus Acoustic Wavefronts propagating from Guitar → across studio toward Speaker! ===
    soundholeMarker.getWorldPosition(_worldOrigin);
    const ringPower = isPulling ? 0.0 : isPluck ? dampEnv : isScope || isSax ? 0.42 : 1.0;
    guitarRings.forEach((r) => {
      const cyc = (timeSec * (isWavelength ? (freqHz / 440) * 0.72 : 0.56) + r.phaseOff) % 1;
      const sc = 0.35 + cyc * (isAir || isFinale || isChord ? 3.2 : 2.3);
      r.mesh.position.set(
        _worldOrigin.x + 0.18 + cyc * 2.85,
        _worldOrigin.y,
        _worldOrigin.z + 0.08 + cyc * 0.15,
      );
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - cyc) * 0.58 * ringPower;
      r.mat.color.setHex(isHarmonic ? 0xfbbf24 : 0x38bdf8);
    });

    // === 4. Traveling 3D Sine-Wave Ribbon (Guitar soundhole → Oscilloscope/Speaker!) ===
    _waveTarget.set(isSpeaker || isAir ? 3.25 : 1.55, 1.48, 0.05);
    const wAttr = waveRibbonGeo.attributes.position as THREE.BufferAttribute;
    const waveLen = _waveTarget.x - _worldOrigin.x;
    const kFreq = isWavelength ? (freqHz / 220) * 3.0 : isHarmonic ? 4.2 : 3.0;
    const wAmp = isPulling ? 0.0 : (isAir || isChord || isWavelength || isFinale ? 0.24 : 0.15) * (isPluck ? dampEnv : 1.0);
    for (let i = 0; i <= waveSegs; i++) {
      const u = i / waveSegs;
      const wx = THREE.MathUtils.lerp(_worldOrigin.x + 0.18, _waveTarget.x, u);
      const wyBase = THREE.MathUtils.lerp(_worldOrigin.y, _waveTarget.y, u);
      const wz = THREE.MathUtils.lerp(_worldOrigin.z + 0.08, _waveTarget.z, u);
      const env = Math.sin(u * Math.PI);
      const waveY = Math.sin(u * Math.PI * 2 * kFreq - timeSec * 11.0) * wAmp * (0.25 + 0.75 * env);
      const halfH = 0.032;
      wAttr.setXYZ(i, wx, wyBase + waveY + halfH, wz);
      wAttr.setXYZ(i + waveSegs + 1, wx, wyBase + waveY - halfH, wz);
    }
    wAttr.needsUpdate = true;
    waveRibbonMat.color.setHex(isHarmonic ? 0xfbbf24 : isSax ? 0xf59e0b : 0x38bdf8);
    waveRibbonMat.opacity = isPulling ? 0 : (isScope || isSax ? 0.35 : 0.68);
    // Avoid unused warning for waveLen
    void waveLen;

    // === 5. Speaker pulse & torus pressure waves ===
    const spPulse = isSpeaker ? 1.0 : isFinale || isAir || isChord ? 0.72 : 0.35;
    const beat = Math.sin(timeSec * (isSpeaker ? 15 : 8)) * 0.035 * spPulse;
    speakerScaleGroup.scale.set(1 + beat * 0.5, 1 - beat * 0.25, 1 + beat * 1.4);
    speakerRings.forEach((r) => {
      const cyc = (timeSec * 0.7 + r.off) % 1;
      r.mesh.position.set(0, 1.12, 0.56 + cyc * 1.9);
      r.mesh.scale.setScalar(0.45 + cyc * 2.1);
      r.mat.opacity = (1 - cyc) * (isSpeaker ? 0.72 : 0.36) * spPulse;
    });

    // === 6. Saxophone golden acoustic rings from EXACT verified bell centroid ===
    const saxPower = isSax ? 1.0 : isFinale || isChord ? 0.75 : 0.32;
    saxRings.forEach((r) => {
      const cyc = (timeSec * 0.6 + r.off) % 1;
      r.mesh.position.set(
        SAX_BELL_LOCAL.x + cyc * 0.65,
        SAX_BELL_LOCAL.y + cyc * 0.22,
        SAX_BELL_LOCAL.z + cyc * 1.65,
      );
      r.mesh.scale.setScalar(0.32 + cyc * 1.8);
      r.mat.opacity = (1 - cyc) * 0.65 * saxPower;
    });

    // === 7. Longitudinal air-compression particles between guitar & speaker ===
    const airAttr = airGeo.attributes.position as THREE.BufferAttribute;
    const airAmp = isAir ? 0.22 : isPluck || isChord || isFinale ? 0.13 : 0.07;
    const kWave = isWavelength ? (freqHz / 220) * 2.3 : 2.6;
    for (let i = 0; i < airCount; i++) {
      const bx = airBase[i * 3];
      const by = airBase[i * 3 + 1];
      const bz = airBase[i * 3 + 2];
      _worldDir.set(1, 0, 0);
      const disp = Math.sin(kWave * (bx + 0.5) - timeSec * 8.5) * airAmp;
      airAttr.setXYZ(i, bx + _worldDir.x * disp, by, bz);
    }
    airAttr.needsUpdate = true;
    airMat.opacity = isAir ? 0.85 : isScope ? 0.30 : 0.50;

    // === 8. Live CRT oscilloscope texture (~20fps) ===
    const nowMs = performance.now();
    if (nowMs - lastCrtDraw > 48) {
      lastCrtDraw = nowMs;
      const modeLbl = isHarmonic
        ? `МОДА n=${nMode}`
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

    // === 9. Clean Director Camera Shots (zero blocked sightlines!) ===
    let label = 'ОБЩИЙ ПЛАН · АКУСТИЧЕСКАЯ СТУДИЯ';
    let fov = 46;
    let shake = 0;

    if (isWideLike(v)) {
      const sway = (t - 0.5) * 1.1;
      _tmpPos.set(0.35 + sway, 2.55 + Math.sin(t * Math.PI) * 0.2, 8.6 - t * 0.7);
      _tmpTarget.set(0.30, 1.50, -0.10);
      fov = 48;
      label = 'ПЛАН 1 · ВСЕ 4 МОДЕЛИ В КАДРЕ';
    } else if (isPluck) {
      // Dramatic fly-in right up close to the guitar strings & pick!
      const p = Math.min(1, t / 0.14);
      const ease = p * p * (3 - 2 * p);
      _tmpPos.set(
        THREE.MathUtils.lerp(1.4, -0.45, ease),
        THREE.MathUtils.lerp(2.2, 1.62, ease),
        THREE.MathUtils.lerp(4.4, 1.85, ease),
      );
      _tmpTarget.set(-0.72, 1.50, 0.36);
      fov = 38;
      label = 'МАКРО · ЩИПОК СТРУНЫ';
      if (t >= 0.16 && t < 0.28) shake = 0.015 * (1 - (t - 0.16) / 0.12);
    } else if (isStanding) {
      _tmpPos.set(-1.55 + t * 1.55, 1.88, 2.25);
      _tmpTarget.set(-0.72, 1.72, 0.34);
      fov = 40;
      label = 'СТОЯЧАЯ ВОЛНА · ОСНОВНОЙ ТОН n = 1';
    } else if (isHarmonic) {
      _tmpPos.set(-0.10 - t * 0.55, 2.02, 2.22);
      _tmpTarget.set(-0.72, 1.88, 0.32);
      fov = 38;
      label = `ОБЕРТОНЫ · УЗЛЫ ГАРМОНИКИ n = ${nMode}`;
    } else if (isAir) {
      _tmpPos.set(0.75 + t * 0.9, 2.25, 6.2 - t * 0.4);
      _tmpTarget.set(1.25, 1.45, -0.05);
      fov = 47;
      label = 'ПРОДОЛЬНАЯ ВОЛНА · СЖАТИЕ ВОЗДУХА';
    } else if (isSpeaker) {
      _tmpPos.set(2.35 + t * 0.4, 1.62, 2.75);
      _tmpTarget.set(3.80, 1.25, -0.35);
      fov = 42;
      label = 'ДИНАМИК · ИМПУЛЬС ДАВЛЕНИЯ';
    } else if (isSax) {
      _tmpPos.set(-1.65 - t * 0.25, 1.75, 2.55);
      _tmpTarget.set(-3.05, 1.32, -0.20);
      fov = 42;
      label = 'САКСОФОН · РЕЗОНАНС В ТРУБЕ';
    } else if (isScope) {
      _tmpPos.set(1.15, 2.05, 3.35);
      _tmpTarget.set(1.65, 1.56, 0.05);
      fov = 40;
      label = 'ОСЦИЛЛОГРАФ · ЖИВАЯ СИНУСОИДА';
    } else if (isWavelength) {
      _tmpPos.set(1.38, 1.98, 2.48);
      _tmpTarget.set(1.72, 1.82, -0.15);
      fov = 36;
      label = `СРАВНЕНИЕ ЧАСТОТ · f = ${freqHz} Гц`;
    } else if (isChord) {
      const a = -0.45 + t * 1.0;
      _tmpPos.set(-0.75 + Math.sin(a) * 3.1, 1.75 + Math.sin(t * Math.PI) * 0.25, 0.25 + Math.cos(a) * 3.1);
      _tmpTarget.set(-0.65, 1.55, 0.25);
      fov = 44;
      label = 'АККОРД · СУПЕРПОЗИЦИЯ ВОЛН';
    } else if (isFinale) {
      const a = 0.28 - t * 0.56;
      _tmpPos.set(0.35 + Math.sin(a) * (8.1 + t * 0.9), 2.75 + t * 0.6, Math.cos(a) * (8.1 + t * 0.9));
      _tmpTarget.set(0.30, 1.45, -0.10);
      fov = 49;
      label = 'ФИНАЛ · ВСЯ СТУДИЯ В РЕЗОНАНСЕ';
    } else {
      _tmpPos.set(0.35, 2.5, 8.4);
      _tmpTarget.set(0.30, 1.48, -0.10);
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
