import * as THREE from 'three';
import type { FxSceneHandle } from './rocketScene';

/** 3D-поверхность импульса силы F(t) и светящаяся площадь J = ∫ F dt (чистая функция от времени). */
export function createFieldScene(): FxSceneHandle {
  const group = new THREE.Group();

  const floor = new THREE.GridHelper(28, 28, 0x1e3a5f, 0x0f172a);
  group.add(floor);

  const SEGS = 64;
  const geo = new THREE.PlaneGeometry(18, 6, SEGS, 12);
  geo.rotateX(-Math.PI / 2);
  const surfMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.45,
    roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.82, side: THREE.DoubleSide,
  });
  const surface = new THREE.Mesh(geo, surfMat);
  group.add(surface);

  // Огибающая кривая импульса силы
  const linePos = new Float32Array((SEGS + 1) * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const curveLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x7dd3fc }));
  group.add(curveLine);

  // Световой сканер текущего времени t на графике
  const scanner = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 6.2, 6.4),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.38 }),
  );
  scanner.position.y = 3.1;
  group.add(scanner);

  // Силовые векторы вдоль оси
  const arrows: THREE.ArrowHelper[] = [];
  for (let i = 0; i < 9; i++) {
    const ar = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-8 + i * 2, 0, 0), 1.5, 0x38bdf8, 0.35, 0.24);
    group.add(ar);
    arrows.push(ar);
  }

  // Орбитальные частицы энергии
  const PC = 120;
  const pPos = new Float32Array(PC * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xa78bfa, size: 0.16, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
  group.add(new THREE.Points(pGeo, pMat));

  const forceAt = (xNorm: number, sharp: boolean): number => {
    const sigma = sharp ? 0.11 : 0.24;
    const peak = sharp ? 5.6 : 2.55;
    return Math.exp(-Math.pow((xNorm - 0.5) / sigma, 2)) * peak;
  };

  const update = (phase: number, timeSec: number, variant: string, camera: THREE.PerspectiveCamera, orbitYaw: number, orbitPitch: number) => {
    const p = Math.max(0, Math.min(1, phase));
    const sharp = variant === 'sharp';

    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i);
      const z = attr.getZ(i);
      const xNorm = (x + 9) / 18;
      const mask = xNorm <= p + 0.01 ? 1.0 : 0.18;
      const env = Math.cos((z / 3.4) * Math.PI * 0.45);
      const h = forceAt(xNorm, sharp) * mask * Math.max(0.15, env) + Math.sin(timeSec * 3.0 + x * 0.9) * 0.06;
      attr.setY(i, Math.max(0.03, h));
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();

    const lAttr = lineGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= SEGS; i++) {
      const xn = i / SEGS;
      lAttr.setXYZ(i, xn * 18 - 9, forceAt(xn, sharp) + 0.08, 0);
    }
    lAttr.needsUpdate = true;

    scanner.position.x = p * 18 - 9;

    arrows.forEach((ar, idx) => {
      const xn = (idx + 0.5) / arrows.length;
      const f = forceAt(xn, sharp);
      ar.setLength(Math.max(0.35, f), 0.35, 0.2);
      ar.setColor(xn <= p ? 0xfbbf24 : 0x38bdf8);
    });

    const pAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < PC; i++) {
      const a = (i / PC) * Math.PI * 2 + timeSec * 0.5;
      const r = 4.5 + (i % 6) * 1.1;
      const xn = 0.5 + Math.cos(a) * 0.35;
      pAttr.setXYZ(i, Math.cos(a) * r * 1.35, forceAt(xn, sharp) * 0.7 + 0.8 + Math.sin(a * 3 + timeSec) * 0.4, Math.sin(a) * r * 0.55);
    }
    pAttr.needsUpdate = true;

    const yaw = -0.25 + p * 0.75 + orbitYaw;
    const pitch = Math.max(0.15, Math.min(0.95, 0.48 + orbitPitch));
    const dist = 16.5;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + 1.4, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, 1.9, 0);
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };
  return { group, update, dispose };
}
