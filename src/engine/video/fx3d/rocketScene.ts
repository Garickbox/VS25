import * as THREE from 'three';

export interface FxSceneHandle {
  group: THREE.Group;
  update: (phase: number, timeSec: number, variant: string, camera: THREE.PerspectiveCamera, orbitYaw: number, orbitPitch: number) => void;
  dispose: () => void;
}

const FLAME_VERT = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uThrust;
  void main() {
    vUv = uv;
    vec3 p = position;
    float wave = sin(p.y * 5.0 - uTime * 28.0) * 0.08 * (1.0 - uv.y) * uThrust;
    p.x += wave;
    p.z += cos(p.y * 4.5 - uTime * 23.0) * 0.08 * (1.0 - uv.y) * uThrust;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FLAME_FRAG = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uThrust;
  void main() {
    float n = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 34.0 + sin(vUv.x * 12.0 + uTime * 11.0));
    float core = smoothstep(0.0, 0.85, vUv.y);
    vec3 innerCol = vec3(0.75, 0.92, 1.0);
    vec3 midCol   = vec3(1.0, 0.62, 0.14);
    vec3 edgeCol  = vec3(0.95, 0.20, 0.04);
    vec3 col = mix(edgeCol, midCol, smoothstep(0.15, 0.55, core + n * 0.18));
    col = mix(col, innerCol, smoothstep(0.68, 0.98, core));
    float alpha = smoothstep(0.0, 0.35, vUv.y) * (0.65 + 0.35 * n) * uThrust;
    gl_FragColor = vec4(col * 1.6, alpha);
  }
`;

function disposeGroup(g: THREE.Object3D) {
  g.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
    const mat = (obj as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}

/**
 * Процедурная 12-детальная двухступенчатая ракета с GLSL-шейдером реактивного пламени,
 * детерминированным дымовым шлейфом из частиц (работает при перемотке вперёд и назад!),
 * стартовой площадкой, отделением ступени и пролётом камеры.
 */
export function createRocketScene(): FxSceneHandle {
  const group = new THREE.Group();

  // Открытый стартовый полигон с горизонтом
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(65, 64),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.08 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const grid = new THREE.GridHelper(52, 26, 0x1e3a5f, 0x111c33);
  grid.position.y = 0.02;
  group.add(grid);

  // Стартовый стол + ферма
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 4.1, 0.55, 24),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.3 }),
  );
  pad.position.y = 0.275;
  group.add(pad);

  const towerMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.55, 9.2, 0.55), towerMat);
  tower.position.set(-2.35, 4.6, 0);
  group.add(tower);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.2), towerMat);
    arm.position.set(-1.35, 2.2 + i * 1.9, 0);
    group.add(arm);
  }

  // Звёзды в верхнем небе
  const starPos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 34 + (i % 17) * 1.2;
    starPos[i * 3] = Math.cos(a) * r;
    starPos[i * 3 + 1] = 10 + ((i * 7) % 48);
    starPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.18, transparent: true, opacity: 0.85 })));

  // Многоступенчатая ракета (1-я ступень + переходник + 2-я ступень)
  const rocketRoot = new THREE.Group();
  rocketRoot.position.y = 0.55;
  group.add(rocketRoot);

  const stage1 = new THREE.Group();
  rocketRoot.add(stage1);

  const tankMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.35 });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.34, metalness: 0.2 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.88 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.5 });

  // Бак 1-й ступени
  const core1 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 4.1, 28), tankMat);
  core1.position.y = 2.65;
  stage1.add(core1);

  // Юбка двигательного отсека
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 0.7, 28), metalMat);
  skirt.position.y = 0.55;
  stage1.add(skirt);

  // 4 сопла (Lathe-like bell profile)
  const bellGeo = new THREE.CylinderGeometry(0.14, 0.32, 0.6, 18, 1, true);
  [[0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]].forEach(([x, z]) => {
    const bell = new THREE.Mesh(bellGeo, metalMat);
    bell.position.set(x, 0.1, z);
    stage1.add(bell);
  });

  // 4 стреловидных стабилизатора
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.15, -0.2);
  finShape.lineTo(1.0, 0.5);
  finShape.lineTo(0, 1.85);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, accentMat);
    fin.position.y = 0.65;
    fin.rotation.y = (i * Math.PI) / 2;
    fin.translateX(0.66);
    fin.translateZ(-0.04);
    stage1.add(fin);
  }

  // Переходник межступенчатый
  const interstage = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.6, 24), metalMat);
  interstage.position.y = 5.0;
  stage1.add(interstage);

  // GLSL-факел 1-й ступени
  const flameUniforms = { uTime: { value: 0 }, uThrust: { value: 0 } };
  const flameMat = new THREE.ShaderMaterial({
    uniforms: flameUniforms,
    vertexShader: FLAME_VERT,
    fragmentShader: FLAME_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.88, 5.2, 24, 14, true), flameMat);
  flameMesh.rotation.x = Math.PI;
  flameMesh.position.y = -2.6;
  stage1.add(flameMesh);

  // 2-я ступень + головной обтекатель
  const stage2 = new THREE.Group();
  rocketRoot.add(stage2);

  const core2 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.62, 2.5, 28), hullMat);
  core2.position.y = 6.55;
  stage2.add(core2);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.61, 0.25, 28), accentMat);
  stripe.position.y = 7.15;
  stage2.add(stripe);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.1, 28), hullMat);
  nose.position.y = 8.85;
  stage2.add(nose);

  const bell2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.55, 20, 1, true), metalMat);
  bell2.position.y = 5.1;
  stage2.add(bell2);

  const flame2Uniforms = { uTime: { value: 0 }, uThrust: { value: 0 } };
  const flame2Mat = flameMat.clone();
  flame2Mat.uniforms = flame2Uniforms;
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.56, 3.6, 20, 10, true), flame2Mat);
  flame2.rotation.x = Math.PI;
  flame2.position.y = 3.2;
  stage2.add(flame2);

  // Свет от двигателя
  const plumeLight = new THREE.PointLight(0xff8c2b, 0, 26);
  plumeLight.position.set(0, -1.2, 0);
  stage1.add(plumeLight);

  // Детерминированные частицы дымового шлейфа (вычисляются от phase — идеальная перемотка!)
  const COUNT = 260;
  const smokePositions = new Float32Array(COUNT * 3);
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
  const smokeMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.9, transparent: true, opacity: 0.38, depthWrite: false });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  group.add(smoke);

  const update = (phase: number, timeSec: number, variant: string, camera: THREE.PerspectiveCamera, orbitYaw: number, orbitPitch: number) => {
    const p = Math.max(0, Math.min(1, phase));
    const isSep = variant === 'separation';
    const launchP = isSep ? Math.min(1, 0.35 + p * 0.65) : p;
    const alt = Math.pow(launchP, 1.8) * (isSep ? 22 : 16);
    const thrust1 = isSep ? Math.max(0, 1 - Math.max(0, p - 0.32) * 5) : (p > 0.03 ? Math.min(1, p * 4) : 0.15);
    const thrust2 = isSep ? Math.max(0, Math.min(1, (p - 0.36) * 4)) : 0;

    rocketRoot.position.y = 0.55 + alt;
    // Отделение ступени
    if (isSep && p > 0.35) {
      const sepT = (p - 0.35) / 0.65;
      stage1.position.y = -sepT * 7.5;
      stage1.position.x = -sepT * 2.2;
      stage1.rotation.z = sepT * 0.72;
      stage2.position.y = sepT * 3.8;
    } else {
      stage1.position.set(0, 0, 0);
      stage1.rotation.set(0, 0, 0);
      stage2.position.set(0, 0, 0);
    }

    flameUniforms.uTime.value = timeSec;
    flameUniforms.uThrust.value = thrust1;
    flameMesh.scale.set(0.9 + thrust1 * 0.35, 0.5 + thrust1 * 1.1, 0.9 + thrust1 * 0.35);

    flame2Uniforms.uTime.value = timeSec * 1.2;
    flame2Uniforms.uThrust.value = thrust2;
    flame2.visible = thrust2 > 0.02;
    plumeLight.intensity = thrust1 * 14 + thrust2 * 8;

    // Детерминированное облако выхлопа от высоты и фазы
    const attr = smokeGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < COUNT; i++) {
      const life = i / COUNT;
      const spread = (0.35 + life * 3.8) * (0.25 + launchP);
      const ang = i * 2.39996 + timeSec * 0.3;
      const y = Math.max(0.25, rocketRoot.position.y - life * (alt + 4.5));
      const groundPush = y < 1.3 ? 1.5 + life * 5.0 : 1.0;
      attr.setXYZ(i, Math.cos(ang) * spread * groundPush, y, Math.sin(ang) * spread * groundPush);
    }
    attr.needsUpdate = true;
    smokeMat.opacity = thrust1 > 0.05 || thrust2 > 0.05 ? 0.42 : 0.14;

    // Кинематографичный облет камеры + пользовательский drag-orbit
    const targetY = rocketRoot.position.y + 4.0 + (isSep ? 1.6 : 0);
    const autoYaw = 0.55 + p * (isSep ? 1.8 : 1.15);
    const dist = isSep ? 17.5 : 16.5 + Math.sin(p * Math.PI) * 3.5;
    const yaw = autoYaw + orbitYaw;
    const pitch = Math.max(-0.25, Math.min(0.85, 0.22 + orbitPitch));
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * dist,
      Math.max(1.8, targetY + Math.sin(pitch) * dist - 1.5),
      Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(0, targetY, 0);
  };

  return { group, update, dispose: () => disposeGroup(group) };
}
