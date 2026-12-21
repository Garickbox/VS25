import * as THREE from 'three';
import type { ShotSpec } from './cameraRig';

const SHOCK_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHOCK_FRAG = `
varying vec2 vUv;
uniform float uProgress;
uniform vec3 uColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(uProgress - 0.16, uProgress, d) * (1.0 - smoothstep(uProgress, uProgress + 0.14, d));
  float alpha = ring * (1.0 - uProgress * 0.92);
  gl_FragColor = vec4(uColor * 2.4, alpha);
}`;

export function buildCollisionScene(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.background = new THREE.Color(0x050918);
  scene.fog = new THREE.FogExp2(0x050918, 0.022);

  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.9);
  const key = new THREE.DirectionalLight(0xf8fafc, 2.0);
  key.position.set(10, 18, 12);
  const rim = new THREE.DirectionalLight(0x22d3ee, 1.4);
  rim.position.set(-12, 8, -10);
  const sparkLight = new THREE.PointLight(0xfbbf24, 0, 18, 1.4);
  sparkLight.position.set(0, 1.3, 0);
  group.add(hemi, key, rim, sparkLight);

  // Рельсовый стенд с неоновыми направляющими и арками
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 34),
    new THREE.MeshStandardMaterial({ color: 0x0b1224, roughness: 0.78, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(48, 32, 0x1e3a5f, 0x0f1d36);
  grid.position.y = 0.02;
  group.add(floor, grid);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.88, roughness: 0.24 });
  const glowRailMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  for (const rz of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(24, 0.14, 0.16), railMat);
    rail.position.set(0, 0.08, rz);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(24, 0.04, 0.05), glowRailMat);
    strip.position.set(0, 0.16, rz);
    group.add(rail, strip);
  }
  const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.42 });
  for (const ax of [-8, 0, 8]) {
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.8, 0.28), archMat);
    left.position.set(ax, 1.9, -2.2);
    const right = left.clone();
    right.position.z = 2.2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 4.68), archMat);
    top.position.set(ax, 3.8, 0);
    group.add(left, right, top);
  }

  const makeCart = (bodyColor: number, accentHex: number) => {
    const cart = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.9, 1.55),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.52 }),
    );
    hull.position.y = 0.75;
    const cockpit = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 }),
    );
    cockpit.position.y = 1.35;
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.72, 1.62),
      new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.6, roughness: 0.2 }),
    );
    bumper.position.set(1.22, 0.75, 0);
    cart.add(hull, cockpit, bumper);

    const wMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65, metalness: 0.6 });
    const wheels: THREE.Mesh[] = [];
    for (const [wx, wz] of [[-0.75, -0.82], [0.75, -0.82], [-0.75, 0.82], [0.75, 0.82]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16), wMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.32, wz);
      wheels.push(w);
      cart.add(w);
    }
    return { cart, wheels };
  };

  const c1 = makeCart(0x0ea5e9, 0x38bdf8);
  const c2 = makeCart(0x8b5cf6, 0xc084fc);
  c2.cart.rotation.y = Math.PI;
  group.add(c1.cart, c2.cart);

  const arrow1 = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 2.25, 0), 3, 0x38bdf8, 0.65, 0.4);
  const arrow2 = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 2.25, 0), 2, 0xc084fc, 0.65, 0.4);
  group.add(arrow1, arrow2);

  // GLSL ударная волна + сфера вспышки
  const shockUniforms = { uProgress: { value: 0 }, uColor: { value: new THREE.Color(0xfbbf24) } };
  const shockPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.ShaderMaterial({
      vertexShader: SHOCK_VERT,
      fragmentShader: SHOCK_FRAG,
      uniforms: shockUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  shockPlane.rotation.x = -Math.PI / 2;
  shockPlane.position.y = 0.25;
  group.add(shockPlane);

  const domeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), domeMat);
  dome.position.y = 0.8;
  group.add(dome);

  // Детерминированные искры удара
  const sparkCount = 96;
  const sparkDirs = new Float32Array(sparkCount * 3);
  const sparkPos = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const up = 0.25 + ((i * 29) % 100) / 80;
    const spd = 2.8 + ((i * 17) % 100) / 14;
    sparkDirs[i * 3] = Math.cos(a) * spd;
    sparkDirs[i * 3 + 1] = up * spd;
    sparkDirs[i * 3 + 2] = Math.sin(a) * spd;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0xfde047, size: 0.24, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparks);

  scene.add(group);

  const shotPos = new THREE.Vector3();
  const shotTarget = new THREE.Vector3();

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const impactAt = 0.48;
    const isInelastic = variant === 'inelastic';

    // Bullet-time замедление вокруг момента удара!
    let x1 = 0, x2 = 0, v1 = 6.5, v2 = -4.2;
    if (t <= impactAt) {
      const p = t / impactAt;
      x1 = -7.6 + p * 6.32;
      x2 = 7.6 - p * 6.32;
    } else {
      const p = (t - impactAt) / (1 - impactAt);
      if (isInelastic) {
        x1 = -1.28 + p * 3.1;
        x2 = 1.28 + p * 3.1;
        v1 = 1.4; v2 = 1.4;
      } else {
        x1 = -1.28 - p * 5.8;
        x2 = 1.28 + p * 6.4;
        v1 = -4.5; v2 = 5.4;
      }
    }

    c1.cart.position.x = x1;
    c2.cart.position.x = x2;
    c1.wheels.forEach((w) => { w.rotation.z = -x1 * 2.4; });
    c2.wheels.forEach((w) => { w.rotation.z = x2 * 2.4; });

    arrow1.position.set(x1, 2.25, 0);
    arrow1.setDirection(new THREE.Vector3(Math.sign(v1) || 1, 0, 0));
    arrow1.setLength(Math.max(0.8, Math.abs(v1) * 0.65), 0.55, 0.36);
    arrow2.position.set(x2, 2.25, 0);
    arrow2.setDirection(new THREE.Vector3(Math.sign(v2) || 1, 0, 0));
    arrow2.setLength(Math.max(0.8, Math.abs(v2) * 0.65), 0.55, 0.36);

    const post = t > impactAt ? Math.min(1, (t - impactAt) / 0.34) : 0;
    const flashPeak = t > impactAt - 0.04 ? Math.max(0, 1 - Math.abs(t - impactAt) * 16) : 0;
    shockUniforms.uProgress.value = post;
    shockUniforms.uColor.value.setHex(isInelastic ? 0xf97316 : 0x38bdf8);
    shockPlane.visible = post > 0 && post < 1;

    dome.scale.setScalar(0.5 + post * 5.4);
    domeMat.opacity = flashPeak * 0.72;
    sparkLight.intensity = flashPeak * 34;

    for (let i = 0; i < sparkCount; i++) {
      sparkPos[i * 3] = sparkDirs[i * 3] * post * 1.45;
      sparkPos[i * 3 + 1] = Math.max(0.15, 0.9 + sparkDirs[i * 3 + 1] * post - 4.4 * post * post);
      sparkPos[i * 3 + 2] = sparkDirs[i * 3 + 2] * post * 1.45;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = post > 0 ? Math.max(0, 1 - post * 1.15) : 0;

    let label = 'ПЛАН 1 · СБЛИЖЕНИЕ';
    let fov = 48;
    let shake = 0;
    if (t < 0.34) {
      const p = t / 0.34;
      shotPos.set(-10 + p * 7, 3.8 + p * 1.4, 13.5 - p * 3);
      shotTarget.set((x1 + x2) * 0.3, 1.1, 0);
    } else if (t < 0.64) {
      const p = (t - 0.34) / 0.30;
      label = 'SLOW-MO · УДАР И ИМПУЛЬС';
      const a = -0.35 + p * 1.55;
      shotPos.set(Math.sin(a) * 10.5, 3.1 + Math.sin(p * Math.PI) * 2.2, Math.cos(a) * 10.5);
      shotTarget.set(0, 1.1, 0);
      fov = 55 - flashPeak * 8;
      shake = flashPeak * 0.32;
    } else {
      const p = (t - 0.64) / 0.36;
      label = 'ПЛАН 3 · ВЕКТОРЫ ПОСЛЕ УДАРА';
      shotPos.set(8 - p * 3, 8.8 + p * 2.2, 16.5);
      shotTarget.set((x1 + x2) * 0.35, 0.9, 0);
      fov = 46;
    }

    return {
      pos: shotPos.clone(),
      target: shotTarget.clone(),
      fov,
      label,
      shake,
      flash: flashPeak * 0.58,
      flashColor: isInelastic ? 'rgba(251,146,60,0.62)' : 'rgba(56,189,248,0.62)',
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
