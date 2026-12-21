import * as THREE from 'three';
import type { ShotSpec } from './cameraRig';
import { FLAME_FRAG, FLAME_VERT, createSmokeSeed } from './rocketShaders';

export function buildRocketScene(scene: THREE.Scene) {
  const group = new THREE.Group();
  const baseBg = new THREE.Color(0x050b1d);
  const spaceBg = new THREE.Color(0x01030a);
  const tmpBg = new THREE.Color();
  scene.background = baseBg.clone();
  const fog = new THREE.FogExp2(0x08132a, 0.014);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(0x7cc7ff, 0x1e293b, 0.95);
  const key = new THREE.DirectionalLight(0xffe7c2, 2.2);
  key.position.set(16, 28, 18);
  const rim = new THREE.DirectionalLight(0x38bdf8, 1.35);
  rim.position.set(-14, 14, -12);
  const engineLight = new THREE.PointLight(0xff8c2b, 0, 38, 1.5);
  const padGlow = new THREE.PointLight(0xff6b1a, 0, 26, 1.4);
  padGlow.position.set(0, 1.2, 0);
  group.add(hemi, key, rim, engineLight, padGlow);

  // Земля + космодром + дальние холмы (естественный горизонт)
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(140, 48),
    new THREE.MeshStandardMaterial({ color: 0x0b1224, roughness: 0.94, metalness: 0.08 }),
  );
  ground.rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(110, 44, 0x1e3a5f, 0x0f1f38);
  grid.position.y = 0.03;
  group.add(ground, grid);

  const hills = new THREE.Group();
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x0f1a33, roughness: 0.95, metalness: 0.05 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const h = new THREE.Mesh(new THREE.ConeGeometry(12 + (i % 4) * 4, 8 + (i % 3) * 5, 6), hillMat);
    h.position.set(Math.cos(a) * 62, (8 + (i % 3) * 5) * 0.42, Math.sin(a) * 62);
    hills.add(h);
  }
  group.add(hills);

  // Стартовый стол с огненным каналом и башней
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 6.8, 0.7, 16),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.25 }),
  );
  pad.position.y = 0.35;
  const scorch = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 4.6, 32),
    new THREE.MeshBasicMaterial({ color: 0xff7b29, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }),
  );
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.72;
  group.add(pad, scorch);

  const towerMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.38 });
  const tower = new THREE.Group();
  for (const [tx, tz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 12.2, 0.22), towerMat);
    leg.position.set(tx, 6.1, tz);
    tower.add(leg);
  }
  for (let y = 1.6; y <= 11.4; y += 1.65) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.3), towerMat);
    brace.position.y = y;
    tower.add(brace);
  }
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  );
  beacon.position.y = 12.6;
  tower.add(beacon);
  tower.position.set(-3.3, 0.7, -0.4);
  group.add(tower);

  // Откидные фермы (убираются перед стартом)
  const armMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.35 });
  const arms: THREE.Group[] = [];
  for (const ay of [4.8, 7.6]) {
    const pivot = new THREE.Group();
    pivot.position.set(-2.6, ay, -0.4);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 0.26), armMat);
    beam.position.set(1.15, 0, 0);
    pivot.add(beam);
    arms.push(pivot);
    group.add(pivot);
  }

  // Двухступенчатая составная ракета (12 деталей!)
  const rocketRoot = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe8eef7, roughness: 0.26, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x172133, roughness: 0.34, metalness: 0.78 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.5, roughness: 0.2 });
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.92, roughness: 0.2 });

  const stage1 = new THREE.Group();
  const s1Body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.04, 5.4, 28), hullMat);
  s1Body.position.y = 3.2;
  const s1Band = new THREE.Mesh(new THREE.CylinderGeometry(1.01, 1.01, 0.42, 28), darkMat);
  s1Band.position.y = 1.6;
  const s1Stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.16, 28), accentMat);
  s1Stripe.position.y = 5.4;
  stage1.add(s1Body, s1Band, s1Stripe);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.0, 1.25), darkMat);
    const a = (i * Math.PI) / 2;
    fin.position.set(Math.sin(a) * 1.18, 1.25, Math.cos(a) * 1.18);
    fin.rotation.y = a;
    stage1.add(fin);
  }
  const bell1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, 0.75, 20), nozzleMat);
  bell1.position.y = 0.25;
  stage1.add(bell1);

  const stage2 = new THREE.Group();
  const s2Body = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 3.0, 28), hullMat);
  s2Body.position.y = 7.4;
  const inter = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.96, 0.55, 28), darkMat);
  inter.position.y = 5.9;
  const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.055, 12, 32), accentMat);
  ringGlow.rotation.x = Math.PI / 2;
  ringGlow.position.y = 6.18;
  const fairing = new THREE.Mesh(new THREE.ConeGeometry(0.86, 2.35, 28), hullMat);
  fairing.position.y = 10.07;
  const noseTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 18), darkMat);
  noseTip.position.y = 11.4;
  const bell2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 0.55, 18), nozzleMat);
  bell2.position.y = 5.75;
  stage2.add(s2Body, inter, ringGlow, fairing, noseTip, bell2);

  // Внешнее + внутреннее пламя GLSL (с алмазами Маха!)
  const flameUniforms = {
    uTime: { value: 0 },
    uThrottle: { value: 0.4 },
    uStage2: { value: 0 },
  };
  const flameMat = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT,
    fragmentShader: FLAME_FRAG,
    uniforms: flameUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const flame1 = new THREE.Mesh(new THREE.ConeGeometry(0.86, 6.2, 24, 16, true), flameMat);
  flame1.rotation.x = Math.PI;
  flame1.position.y = -3.1;
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.66, 4.5, 20, 14, true), flameMat);
  flame2.rotation.x = Math.PI;
  flame2.position.y = 3.2;
  stage1.add(flame1);
  stage2.add(flame2);

  // Кольцо пиротехнической вспышки при разделении
  const sepRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const sepRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.5, 36), sepRingMat);
  sepRing.rotation.x = Math.PI / 2;
  sepRing.position.y = 5.95;
  stage2.add(sepRing);

  rocketRoot.add(stage1, stage2);
  rocketRoot.position.y = 0.72;
  group.add(rocketRoot);

  // Дымовой шлейф + приземное облако старта
  const smokeCount = 260;
  const { arr: smokeBase, dirs: smokeDirs } = createSmokeSeed(smokeCount);
  const smokePos = new Float32Array(smokeCount * 3);
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({ color: 0xdbeafe, size: 1.05, transparent: true, opacity: 0.42, depthWrite: false });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  group.add(smoke);

  // Звёздный купол (становится ярче при выходе в стратосферу)
  const starCount = 480;
  const starArr = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = ((i * 73) % 360) * (Math.PI / 180);
    const phi = Math.acos(1 - ((i + 0.5) / starCount) * 1.1);
    const r = 68 + (i % 15) * 1.4;
    starArr[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starArr[i * 3 + 1] = Math.cos(phi) * r + 14;
    starArr[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starArr, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.42, transparent: true, opacity: 0.35 });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  scene.add(group);

  const shotPos = new THREE.Vector3();
  const shotTarget = new THREE.Vector3();

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const isSep = variant === 'separation' || t > 0.66;
    const liftoff = Math.max(0, (t - 0.14) / 0.86);
    const altitude = liftoff * liftoff * 34;

    // Небо темнеет с высотой (переход в стратосферу!)
    const spaceMix = Math.min(1, Math.max(0, (t - 0.35) / 0.55));
    tmpBg.copy(baseBg).lerp(spaceBg, spaceMix);
    scene.background = tmpBg;
    fog.color.copy(tmpBg);
    fog.density = 0.014 * (1 - spaceMix * 0.72);
    starMat.opacity = 0.3 + spaceMix * 0.7;
    stars.position.y = altitude * 0.75;

    // Откидные фермы плавно отходят
    const armAngle = Math.min(1, Math.max(0, (t - 0.08) / 0.12)) * 1.15;
    arms.forEach((a) => { a.rotation.z = armAngle; });

    // Полёт ракеты и разделение ступеней
    rocketRoot.position.y = 0.72 + altitude;
    rocketRoot.rotation.z = -liftoff * 0.16;

    const ignition = t > 0.08 ? Math.min(1, (t - 0.08) / 0.14) : 0.12;
    const throttle = ignition * (0.92 + 0.14 * Math.sin(t * 95));
    flameUniforms.uTime.value = t * 9.5;
    flameUniforms.uThrottle.value = throttle;
    flameUniforms.uStage2.value = isSep ? 1 : 0;

    flame1.scale.set(0.85 + throttle * 0.25, 0.35 + throttle * 1.35, 0.85 + throttle * 0.25);
    flame2.visible = isSep;
    flame2.scale.setScalar(isSep ? 0.85 + Math.sin(t * 50) * 0.1 : 0.01);

    let sepFlash = 0;
    if (isSep) {
      const sp = Math.min(1, Math.max(0, (t - 0.66) / 0.34));
      stage1.position.set(-sp * 3.8, -sp * 8.2, sp * 1.2);
      stage1.rotation.z = sp * 0.65;
      stage1.rotation.x = sp * 0.28;
      stage2.position.y = sp * 2.2;
      sepFlash = Math.max(0, 1 - sp * 4.5);
      sepRing.scale.setScalar(1 + sp * 7.5);
      sepRingMat.opacity = sepFlash * 0.9;
    } else {
      stage1.position.set(0, 0, 0);
      stage1.rotation.set(0, 0, 0);
      stage2.position.set(0, 0, 0);
      sepRingMat.opacity = 0;
    }

    // Свет двигателя + свечение стартового стола
    const ignPulse = Math.max(0, 1 - Math.abs(t - 0.2) * 8.5);
    engineLight.position.set(rocketRoot.position.x, rocketRoot.position.y + 0.6, rocketRoot.position.z);
    engineLight.color.setHex(isSep ? 0x38bdf8 : 0xff8c2b);
    engineLight.intensity = 22 * throttle * (1 + ignPulse * 1.1);
    padGlow.intensity = Math.max(0, (1 - liftoff * 2.6)) * 28 * ignition;
    (scorch.material as THREE.MeshBasicMaterial).opacity = Math.min(0.65, Math.max(0, (t - 0.1) * 1.4) * Math.max(0.15, 1 - liftoff * 1.4));

    // Обновление детерминированного шлейфа и облака дыма у стола
    for (let i = 0; i < smokeCount; i++) {
      const life = ((t * 4.2 + i * 0.013) % 1);
      if (i < 75 && t > 0.08) {
        const radial = 1.2 + life * 11.5 * ignition;
        smokePos[i * 3] = smokeDirs[i * 2] * radial;
        smokePos[i * 3 + 1] = 0.9 + Math.sin(life * Math.PI) * (1.8 + ignition * 1.2);
        smokePos[i * 3 + 2] = smokeDirs[i * 2 + 1] * radial;
      } else {
        smokePos[i * 3] = rocketRoot.position.x + smokeBase[i * 3] * (0.6 + life * 2.1);
        smokePos[i * 3 + 1] = Math.max(0.6, rocketRoot.position.y - 0.3 - life * (7 + altitude * 0.55));
        smokePos[i * 3 + 2] = rocketRoot.position.z + smokeBase[i * 3 + 2] * (0.6 + life * 2.1);
      }
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeMat.opacity = Math.min(0.56, 0.14 + throttle * 0.4);

    // 4-плановый кинорежиссёр (синхронен с перемоткой!)
    const focusY = rocketRoot.position.y + (isSep ? 6.8 : 5.4);
    let label = 'ПЛАН 1 · ОБЩИЙ';
    let fov = 48;
    let shake = 0;
    let flash = 0;
    let flashColor = 'rgba(255,155,66,0.55)';

    if (t < 0.22) {
      const p = t / 0.22;
      label = 'ПЛАН 1 · СТАРТОВЫЙ СТОЛ';
      shotPos.set(17 - p * 4, 8.5 + p * 2.5, 22 - p * 3);
      shotTarget.set(0, 5.8, 0);
      fov = 50;
      shake = t > 0.12 ? (t - 0.12) * 1.4 : 0;
    } else if (t < 0.44) {
      const p = (t - 0.22) / 0.22;
      label = 'ПЛАН 2 · ЗАЖИГАНИЕ!';
      shotPos.set(12.5 - p * 3, 2.4 + p * 6.5, 13.5 + p * 5);
      shotTarget.set(0, focusY - 1.2, 0);
      fov = 56 - p * 6;
      shake = 0.24 * Math.max(0.25, 1 - p * 0.65);
      flash = ignPulse * 0.52;
    } else if (t < 0.68) {
      const p = (t - 0.44) / 0.24;
      label = 'ПЛАН 3 · СЛЕЖЕНИЕ';
      const a = 0.45 + p * 1.05;
      shotPos.set(Math.sin(a) * 20, focusY - 3.5 + p * 4, Math.cos(a) * 20);
      shotTarget.set(rocketRoot.position.x, focusY, 0);
      fov = 48;
      shake = 0.08;
    } else {
      const p = (t - 0.68) / 0.32;
      label = 'ПЛАН 4 · РАЗДЕЛЕНИЕ СТУПЕНЕЙ';
      const a = 1.5 + p * 1.4;
      shotPos.set(Math.sin(a) * 17.5, focusY + 1.5 + p * 2.5, Math.cos(a) * 17.5);
      shotTarget.set(rocketRoot.position.x, focusY + 0.5, 0);
      fov = 44;
      shake = sepFlash * 0.28;
      flash = sepFlash * 0.55;
      flashColor = 'rgba(56,189,248,0.62)';
    }

    return { pos: shotPos.clone(), target: shotTarget.clone(), fov, label, shake, flash, flashColor };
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
