import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CameraPreset, CueEffect, TimeOfDay, VideoAsset, VideoCueAction, Weather } from '../videoSchema';
import type { ShotSpec } from './cameraRig';
import { resolveModelSource } from '../../../services/assetCatalogService';

export interface StagePropSpec {
  asset: VideoAsset;
  position?: number[];
  rotation?: number[];
  scale?: number;
  spin?: number;
  bob?: number;
}

export interface StageSpec {
  hero: VideoAsset | null;
  props: StagePropSpec[];
  effect?: CueEffect;
  cameraPreset?: CameraPreset;
  timeOfDay?: TimeOfDay;
  weather?: Weather;
  actions?: VideoCueAction[];
}

export interface ActiveGlbScene {
  update: (phase: number, variant: string) => ShotSpec;
  dispose: () => void;
}

function disposeObject(obj: THREE.Object3D | null): void {
  if (!obj) return;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      });
    }
  });
}

/** Zero-Glare: приглушаем материалы GLB (Mint/CC0 часто имеют baseColorFactor=[1,1,1,1]). */
function dampGlbMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std && 'envMapIntensity' in std) {
        std.envMapIntensity = 0.28;
        if (typeof std.metalness === 'number') std.metalness = Math.min(std.metalness, 0.45);
        if (typeof std.roughness === 'number') std.roughness = Math.max(std.roughness, 0.48);
        if (std.emissiveIntensity && std.emissiveIntensity > 0.3) std.emissiveIntensity = 0.25;
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        std.needsUpdate = true;
      }
    });
  });
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FxConfig {
  count: number;
  color: number;
  size: number;
  opacity: number;
  blending: THREE.Blending;
  yMin: number;
  yMax: number;
  vyMin: number;
  vyMax: number;
  spreadX: number;
  spreadZ: number;
}

const FX_CONFIG: Record<Exclude<CueEffect, 'none'>, FxConfig> = {
  steam: { count: 90, color: 0xe2e8f0, size: 0.36, opacity: 0.34, blending: THREE.NormalBlending, yMin: 1.1, yMax: 3.8, vyMin: 0.45, vyMax: 0.9, spreadX: 1.1, spreadZ: 1.1 },
  embers: { count: 75, color: 0xfb923c, size: 0.14, opacity: 0.95, blending: THREE.AdditiveBlending, yMin: 0.15, yMax: 3.6, vyMin: 0.6, vyMax: 1.5, spreadX: 1.4, spreadZ: 1.4 },
  sparks: { count: 65, color: 0xfde68a, size: 0.12, opacity: 0.95, blending: THREE.AdditiveBlending, yMin: 0.2, yMax: 3.2, vyMin: 0.8, vyMax: 2.1, spreadX: 2.0, spreadZ: 2.0 },
  cold: { count: 85, color: 0xbae6fd, size: 0.16, opacity: 0.7, blending: THREE.NormalBlending, yMin: 0.2, yMax: 3.6, vyMin: -0.55, vyMax: -0.22, spreadX: 2.2, spreadZ: 2.2 },
  heat: { count: 85, color: 0xfca5a5, size: 0.16, opacity: 0.3, blending: THREE.AdditiveBlending, yMin: 0.2, yMax: 3.3, vyMin: 0.3, vyMax: 0.72, spreadX: 1.6, spreadZ: 1.6 },
};

interface ParticleFx {
  points: THREE.Points;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

function createParticleFx(effect: Exclude<CueEffect, 'none'>, glowTex: THREE.CanvasTexture): ParticleFx {
  const cfg = FX_CONFIG[effect];
  const positions = new Float32Array(cfg.count * 3);
  const speeds = new Float32Array(cfg.count);
  for (let i = 0; i < cfg.count; i++) {
    positions[i * 3] = (Math.random() * 2 - 1) * cfg.spreadX;
    positions[i * 3 + 1] = cfg.yMin + Math.random() * (cfg.yMax - cfg.yMin);
    positions[i * 3 + 2] = (Math.random() * 2 - 1) * cfg.spreadZ;
    speeds[i] = cfg.vyMin + Math.random() * (cfg.vyMax - cfg.vyMin);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: cfg.color,
    map: glowTex,
    size: cfg.size,
    sizeAttenuation: true,
    transparent: true,
    opacity: cfg.opacity,
    depthWrite: false,
    blending: cfg.blending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    update(dt: number, time: number) {
      const arr = geo.getAttribute('position') as THREE.BufferAttribute;
      const a = arr.array as Float32Array;
      const rising = cfg.vyMax > 0;
      for (let i = 0; i < cfg.count; i++) {
        const idx = i * 3;
        a[idx + 1] += speeds[i] * dt;
        a[idx] += Math.sin(time * 0.9 + i * 1.7) * 0.06 * dt;
        if (rising && a[idx + 1] > cfg.yMax) {
          a[idx] = (Math.random() * 2 - 1) * cfg.spreadX;
          a[idx + 1] = cfg.yMin;
          a[idx + 2] = (Math.random() * 2 - 1) * cfg.spreadZ;
        } else if (!rising && a[idx + 1] < cfg.yMin) {
          a[idx] = (Math.random() * 2 - 1) * cfg.spreadX;
          a[idx + 1] = cfg.yMax;
          a[idx + 2] = (Math.random() * 2 - 1) * cfg.spreadZ;
        }
      }
      arr.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

interface RootEntry {
  id: string;
  root: THREE.Object3D;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseScale: number;
  spin: number;
  bob: number;
  phase: number;
  emissives: Array<{ m: THREE.MeshStandardMaterial; base: number; col: number }>;
}

interface EnvPalette {
  bg: number; fog: number; fogD: number; hemi: number; hemiSky: number;
  key: number; keyCol: number; rim: number; stars: number; sun: number; sunCol: number;
  sunPos: [number, number, number]; moon: boolean; cloud: number; cloudCol: number; ground: number;
}

const ENV: Record<TimeOfDay, EnvPalette> = {
  dawn: { bg: 0x0b1730, fog: 0x14263f, fogD: 0.018, hemi: 0.45, hemiSky: 0x9fb8e8, key: 0.95, keyCol: 0xffc98a, rim: 0.35, stars: 0.5, sun: 1, sunCol: 0xffb066, sunPos: [18, 11, -32], moon: false, cloud: 0.55, cloudCol: 0xffd0a6, ground: 0x0d1a1c },
  day: { bg: 0x0e2440, fog: 0x27496b, fogD: 0.014, hemi: 0.7, hemiSky: 0xdbeafe, key: 1.15, keyCol: 0xfff2d6, rim: 0.45, stars: 0, sun: 1, sunCol: 0xfff3c4, sunPos: [20, 24, -28], moon: false, cloud: 0.8, cloudCol: 0xffffff, ground: 0x10241f },
  sunset: { bg: 0x1a1730, fog: 0x4a2a2a, fogD: 0.02, hemi: 0.5, hemiSky: 0xffc9a0, key: 1.0, keyCol: 0xffa94d, rim: 0.5, stars: 0.15, sun: 1, sunCol: 0xff8a3c, sunPos: [-18, 9, -32], moon: false, cloud: 0.65, cloudCol: 0xfdba74, ground: 0x1a1410 },
  dusk: { bg: 0x0a1428, fog: 0x1a2440, fogD: 0.022, hemi: 0.42, hemiSky: 0xb9c6ff, key: 0.75, keyCol: 0xb9c6ff, rim: 0.45, stars: 0.75, sun: 0, sunCol: 0, sunPos: [0, 0, 0], moon: true, cloud: 0.35, cloudCol: 0xa5b4fc, ground: 0x0c1220 },
  night: { bg: 0x050a18, fog: 0x0b1430, fogD: 0.024, hemi: 0.35, hemiSky: 0x9fb4ff, key: 0.55, keyCol: 0x9fb4ff, rim: 0.4, stars: 1, sun: 0, sunCol: 0, sunPos: [0, 0, 0], moon: true, cloud: 0.25, cloudCol: 0x93c5fd, ground: 0x070d12 },
};

function makeCloudTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 64);
  for (let i = 0; i < 6; i++) {
    const x = 24 + i * 16, y = 34 + (i % 2) * 6;
    const rg = g.createRadialGradient(x, y, 2, x, y, 22);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DEFAULT_PROP_SLOTS: Array<[number, number, number]> = [
  [-1.8, 0, 0.4],
  [1.8, 0, 0.4],
  [0, 0, -1.8],
  [-2.6, 0, -1.2],
  [2.6, 0, -1.2],
];

/**
 * Постановочная сцена VS25: герой + реквизит из внешних облачных .glb,
 * процедурные эффекты (пар/искры/холод), монтажные планы камеры.
 * Встроенных моделей нет: все модели приходят из lesson.assets[].
 */
export function buildGlbScene(scene: THREE.Scene, spec: StageSpec): ActiveGlbScene {
  const env = ENV[spec.timeOfDay ?? 'day'];
  const weather: Weather = spec.weather ?? 'clear';
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color(env.bg);
  scene.fog = new THREE.FogExp2(env.fog, env.fogD * (weather === 'fog' ? 1.9 : 1));

  const hemi = new THREE.HemisphereLight(env.hemiSky, 0x1e293b, env.hemi);
  const key = new THREE.DirectionalLight(env.keyCol, env.key);
  key.position.set(8, 12, 9);
  const rim = new THREE.DirectionalLight(0x93c5fd, env.rim);
  rim.position.set(-8, 6, -8);
  const grid = new THREE.GridHelper(20, 20, 0x1e3a5f, 0x0f1d36);
  group.add(hemi, key, rim, grid);
  const bgDisposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(x: T): T => { bgDisposables.push(x); return x; };

  // Подиум сцены
  const floorGeo = new THREE.CircleGeometry(4.8, 48);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x0d1528, roughness: 1, metalness: 0 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  const ringGeo = new THREE.RingGeometry(4.72, 4.8, 64);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x1e3a5f, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.015;
  group.add(floor, ring);

  const placeholderGeo = new THREE.OctahedronGeometry(0.9, 1);
  const placeholderMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.45 });
  const placeholder = new THREE.Mesh(placeholderGeo, placeholderMat);
  placeholder.position.y = 1.4;
  group.add(placeholder);

  let disposed = false;
  const roots: RootEntry[] = [];
  const mixers: THREE.AnimationMixer[] = [];
  let lastT = performance.now();
  const heroTitle = spec.hero?.title || spec.hero?.id || '';
  let label = heroTitle ? `${heroTitle.toUpperCase()}${spec.props.length ? ` · СЦЕНА ${spec.props.length + 1}` : ''}` : '3D-СЦЕНА';

  const glowTex = makeGlowTexture();

  // --- Процедурный фон: звёзды, солнце/луна, облака, лес, погода ---
  if (env.stars > 0) {
    const n = 220;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = ((i * 9301 + 49297) % 233280) / 233280 * Math.PI * 2;
      const b = 0.12 + (((i * 7919 + 104729) % 233280) / 233280) * 1.05;
      const r = 60;
      pos[i * 3] = Math.cos(a) * Math.cos(b) * r;
      pos[i * 3 + 1] = Math.sin(b) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(b) * r;
    }
    const sg = track(new THREE.BufferGeometry());
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sm = track(new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, sizeAttenuation: true, transparent: true, opacity: env.stars, depthWrite: false, fog: false }));
    const stars = new THREE.Points(sg, sm);
    stars.frustumCulled = false;
    group.add(stars);
  }
  if (env.sun) {
    const halo = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: env.sunCol, transparent: true, opacity: 0.85, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));
    halo.position.set(env.sunPos[0], env.sunPos[1], env.sunPos[2]);
    halo.scale.set(24, 24, 1);
    const core = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff7d6, transparent: true, opacity: 0.95, depthWrite: false, fog: false })));
    core.position.set(env.sunPos[0], env.sunPos[1], env.sunPos[2] + 1);
    core.scale.set(7.5, 7.5, 1);
    group.add(halo, core);
  }
  if (env.moon) {
    const halo = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: 0xbfdbfe, transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));
    halo.position.set(-16, 21, -32);
    halo.scale.set(17, 17, 1);
    const core = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: 0xe2e8f0, transparent: true, opacity: 0.95, depthWrite: false, fog: false })));
    core.position.set(-16, 21, -31.5);
    core.scale.set(6, 6, 1);
    group.add(halo, core);
  }
  const cloudTex = track(makeCloudTexture());
  const cloudGroup = new THREE.Group();
  const cloudCount = weather === 'clouds' ? 12 : 8;
  for (let i = 0; i < cloudCount; i++) {
    const ang = (i / cloudCount) * Math.PI * 2 + 0.3;
    const rad = 42 + (i % 3) * 8;
    const mat = track(new THREE.SpriteMaterial({ map: cloudTex, color: env.cloudCol, transparent: true, opacity: env.cloud * (weather === 'fog' ? 0.5 : 1), depthWrite: false, fog: false }));
    const sp = new THREE.Sprite(mat);
    sp.position.set(Math.cos(ang) * rad, 9 + (i % 4) * 4, Math.sin(ang) * rad);
    sp.scale.set(24 + (i % 3) * 6, 10 + (i % 2) * 3, 1);
    cloudGroup.add(sp);
  }
  group.add(cloudGroup);

  // Лес вокруг сцены (силуэты, процедурно, без моделей)
  const pineGeo = track(new THREE.ConeGeometry(1.15, 3.2, 7));
  const pineMat = track(new THREE.MeshStandardMaterial({ color: env.ground, roughness: 1, metalness: 0, flatShading: true }));
  for (let i = 0; i < 30; i++) {
    const ang = (i / 30) * Math.PI * 2 + (i % 2) * 0.08;
    const rad = 10.5 + ((i * 37) % 50) / 10;
    const h = 1.3 + (((i * 53) % 100) / 100) * 1.6;
    const pine = new THREE.Mesh(pineGeo, pineMat);
    pine.position.set(Math.cos(ang) * rad, h * 1.6 - 0.2, Math.sin(ang) * rad);
    pine.scale.setScalar(h);
    group.add(pine);
  }

  // Осадки
  let weatherPts: THREE.Points | null = null;
  let weatherSpeeds: Float32Array | null = null;
  if (weather === 'snow' || weather === 'rain') {
    const n = 220;
    const arr = new Float32Array(n * 3);
    const spd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const rx = ((i * 9301 + 11) % 1000) / 1000 * 18 - 9;
      const ry = ((i * 7919 + 23) % 1000) / 1000 * 10 + 0.5;
      const rz = ((i * 6271 + 37) % 1000) / 1000 * 18 - 9;
      arr[i * 3] = rx; arr[i * 3 + 1] = ry; arr[i * 3 + 2] = rz;
      spd[i] = weather === 'snow' ? 0.4 + ((i * 53) % 100) / 100 * 0.6 : 4 + ((i * 53) % 100) / 100 * 3;
    }
    const wg = track(new THREE.BufferGeometry());
    wg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const wm = track(new THREE.PointsMaterial({ color: weather === 'snow' ? 0xe2e8f0 : 0x93c5fd, size: weather === 'snow' ? 0.14 : 0.1, transparent: true, opacity: weather === 'snow' ? 0.85 : 0.65, depthWrite: false }));
    weatherPts = new THREE.Points(wg, wm);
    weatherPts.frustumCulled = false;
    weatherSpeeds = spd;
    group.add(weatherPts);
  }

  let fx: ParticleFx | null = null;
  if (spec.effect && spec.effect !== 'none' && FX_CONFIG[spec.effect]) {
    fx = createParticleFx(spec.effect, glowTex);
    group.add(fx.points);
  }

  const loadModel = (
    asset: VideoAsset,
    opts: { id: string; position: number[]; rotation?: number[]; scale?: number; spin?: number; bob?: number; targetSize: number },
    isHero: boolean,
  ) => {
    if (!asset?.id) return;
    void resolveModelSource(asset.id, asset.url).then((src) => {
      if (disposed || !src) {
        if (!disposed && isHero) label = `НЕТ МОДЕЛИ: ${asset.id}`;
        return;
      }
      const loader = new GLTFLoader();
      loader.load(
        src.url,
        (gltf) => {
          if (disposed) {
            disposeObject(gltf.scene);
            return;
          }
          placeholder.visible = false;
          const root = gltf.scene;
          dampGlbMaterials(root);
          const rawBox = new THREE.Box3().setFromObject(root);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const rawCenter = rawBox.getCenter(new THREE.Vector3());
          const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
          const absolute = isHero ? asset.scale : undefined;
          const scale = absolute ?? (opts.targetSize / maxDim);
          root.scale.setScalar(scale);
          const groundY = asset.yGroundOffset ?? 0;
          root.position.set(
            -rawCenter.x * scale + opts.position[0],
            -rawBox.min.y * scale + groundY + opts.position[1],
            -rawCenter.z * scale + opts.position[2],
          );
          if (opts.rotation) root.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
          group.add(root);
          const emissives: Array<{ m: THREE.MeshStandardMaterial; base: number; col: number }> = [];
          root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => {
              const std = mat as THREE.MeshStandardMaterial;
              if (std && std.emissive && 'emissiveIntensity' in std) {
                emissives.push({ m: std, base: std.emissiveIntensity ?? 1, col: std.emissive.getHex() });
              }
            });
          });
          roots.push({
            id: opts.id,
            root,
            basePos: root.position.clone(),
            baseRot: root.rotation.clone(),
            baseScale: scale,
            spin: opts.spin ?? 0,
            bob: opts.bob ?? 0,
            phase: roots.length * 1.7,
            emissives,
          });
          if (gltf.animations?.length) {
            const mixer = new THREE.AnimationMixer(root);
            mixer.clipAction(gltf.animations[0]).play();
            mixers.push(mixer);
          }
        },
        undefined,
        () => {
          if (!disposed && isHero) label = `ОШИБКА .GLB: ${asset.id}`;
        },
      );
    });
  };

  if (spec.hero) {
    loadModel(
      spec.hero,
      {
        id: 'hero',
        position: [spec.hero.position?.[0] ?? 0, spec.hero.position?.[1] ?? 0, spec.hero.position?.[2] ?? 0],
        scale: spec.hero.scale,
        targetSize: 3.2,
      },
      true,
    );
  }
  spec.props.forEach((prop, i) => {
    const slot = DEFAULT_PROP_SLOTS[i % DEFAULT_PROP_SLOTS.length];
    const pos = prop.position ?? slot;
    loadModel(
      prop.asset,
      {
        id: `prop-${i}`,
        position: pos,
        rotation: prop.rotation,
        scale: prop.scale,
        spin: prop.spin,
        bob: prop.bob,
        targetSize: 2.0 * (prop.scale ?? 1),
      },
      false,
    );
  });

  const preset: CameraPreset = spec.cameraPreset ?? 'orbit';

  return {
    update(phase: number): ShotSpec {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const time = now / 1000;

      for (const m of mixers) m.update(dt);
      for (const r of roots) {
        r.root.position.copy(r.basePos);
        r.root.rotation.copy(r.baseRot);
        r.root.scale.setScalar(r.baseScale);
        for (const em of r.emissives) { em.m.emissiveIntensity = em.base; em.m.emissive.setHex(em.col); }
        if (r.spin) r.root.rotation.y = r.baseRot.y + r.spin * time;
        if (r.bob) r.root.position.y = r.basePos.y + Math.sin(time * 1.8 + r.phase) * r.bob;
      }
      // События-взаимодействия: модель-цель (hero / prop-N / all) реагирует на фазе at.
      for (const a of spec.actions ?? []) {
        if (phase < a.at) continue;
        const dur = Math.max(0.02, a.duration ?? 0.25);
        const pr = Math.min(1, Math.max(0, (phase - a.at) / dur));
        const eased = pr * pr * (3 - 2 * pr);
        const list = a.target === 'all' ? roots : roots.filter((r) => r.id === (a.target || 'hero'));
        for (const r of list) {
          if (a.kind === 'move' && Array.isArray(a.to)) {
            r.root.position.set(r.basePos.x + a.to[0] * eased, r.basePos.y + a.to[1] * eased, r.basePos.z + a.to[2] * eased);
          } else if (a.kind === 'rotate') {
            if (Array.isArray(a.to)) r.root.rotation.set(r.baseRot.x + a.to[0] * eased, r.baseRot.y + a.to[1] * eased, r.baseRot.z + a.to[2] * eased);
            else if (typeof a.to === 'number') r.root.rotation.y = r.baseRot.y + a.to * eased;
          } else if (a.kind === 'scale' && typeof a.to === 'number') {
            r.root.scale.setScalar(r.baseScale * (1 + (a.to - 1) * eased));
          } else if (a.kind === 'pulse') {
            const amp = a.amplitude ?? 0.08;
            r.root.scale.setScalar(r.baseScale * (1 + Math.sin(pr * Math.PI * 3) * amp * (1 - pr * 0.5)));
          } else if (a.kind === 'glow') {
            const amp = a.amplitude ?? 0.8;
            const k = Math.sin(pr * Math.PI);
            for (const em of r.emissives) { em.m.emissive.setHex(0xffb066); em.m.emissiveIntensity = em.base + amp * k; }
          } else if (a.kind === 'shake') {
            const amp = (a.amplitude ?? 0.05) * (1 - pr);
            r.root.position.x += Math.sin(time * 47 + r.phase) * amp;
            r.root.position.z += Math.cos(time * 53 + r.phase) * amp;
          }
        }
      }
      cloudGroup.rotation.y += dt * 0.006;
      if (weatherPts && weatherSpeeds) {
        const attr = weatherPts.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const snow = weather === 'snow';
        for (let i = 0; i < weatherSpeeds.length; i++) {
          arr[i * 3 + 1] -= weatherSpeeds[i] * dt;
          if (snow) arr[i * 3] += Math.sin(time * 1.3 + i) * 0.12 * dt;
          if (arr[i * 3 + 1] < 0) { arr[i * 3 + 1] = 10; arr[i * 3] = ((i * 9301 + 11) % 1000) / 1000 * 18 - 9; }
        }
        attr.needsUpdate = true;
      }
      fx?.update(dt, time);
      if (!roots.length) {
        placeholder.rotation.y += dt * 1.1;
        placeholder.rotation.x += dt * 0.4;
      }

      const swing = Math.sin(phase * Math.PI);
      let pos: THREE.Vector3;
      let target: THREE.Vector3;
      let fov = 45;
      if (preset === 'wide') {
        const a = phase * Math.PI * 0.9 + 0.6;
        pos = new THREE.Vector3(Math.cos(a) * 9.4, 4.6, Math.sin(a) * 9.4);
        target = new THREE.Vector3(0, 1.5, 0);
        fov = 48;
      } else if (preset === 'closeup') {
        const a = phase * Math.PI * 1.2 + 0.3;
        pos = new THREE.Vector3(Math.cos(a) * 3.7, 2.0 + swing * 0.2, Math.sin(a) * 3.7);
        target = new THREE.Vector3(0, 1.7, 0);
        fov = 36;
      } else if (preset === 'low') {
        const a = phase * Math.PI * 1.0 - 0.4;
        pos = new THREE.Vector3(Math.cos(a) * 6.2, 0.9 + swing * 0.2, Math.sin(a) * 6.2);
        target = new THREE.Vector3(0, 2.0, 0);
        fov = 50;
      } else if (preset === 'top') {
        const a = phase * Math.PI * 0.7 + 0.2;
        pos = new THREE.Vector3(Math.cos(a) * 5.6, 7.4, Math.sin(a) * 5.6);
        target = new THREE.Vector3(0, 0.9, 0);
        fov = 46;
      } else {
        const a = phase * Math.PI * 1.4 + 0.55;
        pos = new THREE.Vector3(Math.cos(a) * 6.8, 3.2 + swing * 0.6, Math.sin(a) * 6.8);
        target = new THREE.Vector3(0, 1.5, 0);
        fov = 45;
      }

      return { label, pos, target, fov, shake: 0, flash: 0, flashColor: 'rgba(56,189,248,0)' };
    },
    dispose() {
      disposed = true;
      scene.remove(group);
      for (const r of roots) disposeObject(r.root);
      roots.length = 0;
      mixers.length = 0;
      fx?.dispose();
      for (const d of bgDisposables) d.dispose();
      glowTex.dispose();
      placeholderGeo.dispose();
      placeholderMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
    },
  };
}
