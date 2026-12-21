import * as THREE from 'three';
import type { ShotSpec } from './cameraRig';

export function buildFieldScene(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.background = new THREE.Color(0x040816);
  scene.fog = new THREE.FogExp2(0x040816, 0.02);

  const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.9);
  const key = new THREE.DirectionalLight(0x38bdf8, 1.9);
  key.position.set(10, 16, 10);
  const rim = new THREE.DirectionalLight(0xa78bfa, 1.6);
  rim.position.set(-10, 10, -10);
  const coreLight = new THREE.PointLight(0x22d3ee, 14, 24, 1.5);
  group.add(hemi, key, rim, coreLight);

  const grid = new THREE.GridHelper(36, 36, 0x1e3a5f, 0x0d1b34);
  group.add(grid);

  const ribbonGeo = new THREE.PlaneGeometry(16, 4.4, 72, 16);
  ribbonGeo.rotateX(-Math.PI / 2);
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0891b2,
    emissiveIntensity: 0.72,
    wireframe: false,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    roughness: 0.25,
    metalness: 0.4,
  });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.28 });
  const wire = new THREE.Mesh(ribbonGeo, wireMat);
  wire.position.y = 0.04;
  group.add(ribbon, wire);

  // Световой сканер импульса силы
  const scanMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.4, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 6.2), scanMat);
  scanPlane.position.y = 2.8;
  group.add(scanPlane);

  const vectorArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.2, 0), 3, 0xfbbf24, 0.62, 0.42);
  group.add(vectorArrow);

  const pCount = 240;
  const pArr = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const r = 4.2 + (i % 12) * 0.75;
    pArr[i * 3] = Math.cos(a) * r;
    pArr[i * 3 + 1] = 0.8 + ((i * 19) % 100) / 18;
    pArr[i * 3 + 2] = Math.sin(a) * r;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.16, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  group.add(pts);

  scene.add(group);

  const shotPos = new THREE.Vector3();
  const shotTarget = new THREE.Vector3();

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const peakWidth = variant === 'soft' ? 4.4 : variant === 'sharp' ? 1.5 : 2.6;
    const peakHeight = variant === 'soft' ? 2.6 : variant === 'sharp' ? 5.6 : 4.2;

    const posAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const gauss = Math.exp(-((x - (t - 0.5) * 4.2) ** 2) / (peakWidth * peakWidth));
      const wave = 0.24 * Math.sin(z * 1.9 + t * 14.0);
      posAttr.setY(i, 0.2 + gauss * peakHeight * Math.cos(z * 0.45) + wave * gauss);
    }
    posAttr.needsUpdate = true;
    ribbonGeo.computeVertexNormals();

    const scanX = -6.8 + t * 13.6;
    scanPlane.position.x = scanX;
    const fVal = 0.3 + Math.exp(-((scanX - (t - 0.5) * 4.2) ** 2) / (peakWidth * peakWidth)) * peakHeight;
    vectorArrow.position.set(scanX, 0.15, 0);
    vectorArrow.setLength(Math.max(0.7, fVal), 0.55, 0.38);
    coreLight.position.set(scanX, fVal + 0.6, 0);
    pts.rotation.y = t * 1.1;

    let label = 'ПЛАН 1 · ПАНОРАМА F(t)';
    let fov = 48;
    if (t < 0.38) {
      const p = t / 0.38;
      shotPos.set(-11 + p * 8, 6.2 + p * 1.2, 14.5 - p * 3);
      shotTarget.set(0, 1.8, 0);
    } else if (t < 0.72) {
      const p = (t - 0.38) / 0.34;
      label = 'ПЛАН 2 · ПРОЛЁТ НАД ПИКОМ';
      shotPos.set(scanX * 0.75 + 2, 4.4 + Math.sin(p * Math.PI) * 2.2, 9.2);
      shotTarget.set(scanX * 0.6, fVal * 0.55, 0);
      fov = 52;
    } else {
      const p = (t - 0.72) / 0.28;
      label = 'ПЛАН 3 · ОРБИТА ПОЛЯ';
      const a = 0.35 + p * 1.4;
      shotPos.set(Math.sin(a) * 15, 8.2, Math.cos(a) * 15);
      shotTarget.set(0, 1.6, 0);
    }

    return {
      pos: shotPos.clone(),
      target: shotTarget.clone(),
      fov,
      label,
      shake: 0,
      flash: variant === 'sharp' ? Math.max(0, 1 - Math.abs(t - 0.5) * 14) * 0.32 : 0,
      flashColor: 'rgba(167,139,250,0.48)',
    };
  };

  const dispose = () => {
    group.traverse((o) => {
      if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
      const mat = (o as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
    scene.remove(group);
  };

  return { group, update, dispose };
}
