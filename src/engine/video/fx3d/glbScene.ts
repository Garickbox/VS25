import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { VideoAsset } from '../videoSchema';
import type { ShotSpec } from './cameraRig';
import { resolveModelSource } from '../../../services/assetCatalogService';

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


function dampGlbMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (std && 'envMapIntensity' in std) {
        std.envMapIntensity = 0.28;
        if (typeof std.metalness === 'number') {
          std.metalness = Math.min(std.metalness, 0.45);
        }
        if (typeof std.roughness === 'number') {
          std.roughness = Math.max(std.roughness, 0.48);
        }
        if (std.emissiveIntensity && std.emissiveIntensity > 0.3) {
          std.emissiveIntensity = 0.25;
        }
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        std.needsUpdate = true;
      }
    });
  });
}

export function buildGlbScene(scene: THREE.Scene, asset?: VideoAsset | null): ActiveGlbScene {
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

  // Лёгкий ориентир, пока модель подгружается
  const placeholderGeo = new THREE.OctahedronGeometry(0.9, 1);
  const placeholderMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.45 });
  const placeholder = new THREE.Mesh(placeholderGeo, placeholderMat);
  placeholder.position.y = 1.4;
  group.add(placeholder);

  let loadedRoot: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let disposed = false;
  let label = asset?.title ? asset.title.toUpperCase() : '3D-МОДЕЛЬ';
  let lastT = performance.now();

  if (asset?.id) {
    label = `ЗАГРУЗКА: ${asset.title || asset.id}`;
    void resolveModelSource(asset.id, asset.url).then((src) => {
      if (disposed || !src) {
        if (!disposed) label = `НЕТ МОДЕЛИ: ${asset.id}`;
        return;
      }
      const loader = new GLTFLoader();
      loader.load(
        src.url,
        (gltf) => {
          if (disposed) { disposeObject(gltf.scene); return; }
          group.remove(placeholder);
          const root = gltf.scene;
          dampGlbMaterials(root);
          const rawBox = new THREE.Box3().setFromObject(root);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const rawCenter = rawBox.getCenter(new THREE.Vector3());
          const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
          const scale = asset.scale ?? (3.6 / maxDim);
          root.scale.setScalar(scale);
          root.position.set(
            -rawCenter.x * scale + (asset.position?.[0] ?? 0),
            -rawBox.min.y * scale + (asset.yGroundOffset ?? 0) + (asset.position?.[1] ?? 0),
            -rawCenter.z * scale + (asset.position?.[2] ?? 0),
          );
          group.add(root);
          loadedRoot = root;
          if (gltf.animations && gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(root);
            mixer.clipAction(gltf.animations[0]).play();
          }
          label = `${(asset.title || asset.id).slice(0, 28)} · ${src.origin === 'local' ? 'ОФЛАЙН' : 'ОНЛАЙН'}`;
        },
        undefined,
        () => { if (!disposed) label = `ОШИБКА .GLB: ${asset.id}`; },
      );
    });
  }

  return {
    update(phase: number): ShotSpec {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (mixer) mixer.update(dt);
      if (!loadedRoot) {
        placeholder.rotation.y += dt * 1.1;
        placeholder.rotation.x += dt * 0.4;
      }
      const angle = phase * Math.PI * 1.4 + 0.55;
      return {
        label,
        pos: new THREE.Vector3(Math.cos(angle) * 6.4, 3.2 + Math.sin(phase * Math.PI) * 0.6, Math.sin(angle) * 6.4),
        target: new THREE.Vector3(0, 1.5, 0),
        fov: 45,
        shake: 0,
        flash: 0,
        flashColor: 'rgba(56,189,248,0)',
      };
    },
    dispose() {
      disposed = true;
      scene.remove(group);
      disposeObject(loadedRoot);
      placeholderGeo.dispose();
      placeholderMat.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
    },
  };
}
