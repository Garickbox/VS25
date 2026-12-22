import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CameraPreset, CueEffect, VideoAsset } from '../videoSchema';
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
  root: THREE.Object3D;
  baseY: number;
  spin: number;
  bob: number;
  phase: number;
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
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color(0x0b101b);
  scene.fog = new THREE.FogExp2(0x0b101b, 0.022);

  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.65);
  const key = new THREE.DirectionalLight(0xffe9cc, 1.15);
  key.position.set(8, 12, 9);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.42);
  rim.position.set(-8, 6, -8);
  const grid = new THREE.GridHelper(20, 20, 0x1e3a5f, 0x0f1d36);
  group.add(hemi, key, rim, grid);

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
  let fx: ParticleFx | null = null;
  if (spec.effect && spec.effect !== 'none' && FX_CONFIG[spec.effect]) {
    fx = createParticleFx(spec.effect, glowTex);
    group.add(fx.points);
  }

  const loadModel = (
    asset: VideoAsset,
    opts: { position: number[]; rotation?: number[]; scale?: number; spin?: number; bob?: number; targetSize: number },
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
          roots.push({
            root,
            baseY: root.position.y,
            spin: opts.spin ?? 0,
            bob: opts.bob ?? 0,
            phase: roots.length * 1.7,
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
        if (r.spin) r.root.rotation.y += r.spin * dt;
        if (r.bob) r.root.position.y = r.baseY + Math.sin(time * 1.8 + r.phase) * r.bob;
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
