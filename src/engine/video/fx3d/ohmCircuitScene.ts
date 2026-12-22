import * as THREE from 'three';
import type { ShotSpec } from './cameraRig';

export interface ActiveDirectorScene {
  update: (phase: number, variant: string) => ShotSpec;
  dispose: () => void;
}

const _tmpPos = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _beadPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function makeDialTexture(title: string, unit: string, maxVal: number, accent: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const draw = (val: number) => {
    const clamped = Math.max(0, Math.min(maxVal, val));
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 256);

    // Outer metallic ring
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.stroke();

    // Scale face
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(128, 128, 106, 0, Math.PI * 2);
    ctx.fill();

    // Arc scale from 205 deg to -25 deg
    const aStart = Math.PI * 0.85;
    const aEnd = Math.PI * 2.15;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 134, 80, aStart, aEnd);
    ctx.stroke();

    const majorTicks = 6;
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= majorTicks * 2; i++) {
      const f = i / (majorTicks * 2);
      const a = aStart + f * (aEnd - aStart);
      const isMajor = i % 2 === 0;
      const rIn = isMajor ? 66 : 73;
      const rOut = 80;
      ctx.strokeStyle = isMajor ? '#0f172a' : '#64748b';
      ctx.lineWidth = isMajor ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * rIn, 134 + Math.sin(a) * rIn);
      ctx.lineTo(128 + Math.cos(a) * rOut, 134 + Math.sin(a) * rOut);
      ctx.stroke();

      if (isMajor) {
        const label = Math.round(f * maxVal);
        ctx.fillText(String(label), 128 + Math.cos(a) * 51, 134 + Math.sin(a) * 51);
      }
    }

    // Symbol and unit
    ctx.fillStyle = accent;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(title, 128, 108);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`${clamped.toFixed(1)} ${unit}`, 128, 188);

    // Needle
    const fVal = clamped / maxVal;
    const aNeedle = aStart + fVal * (aEnd - aStart);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128 - Math.cos(aNeedle) * 14, 134 - Math.sin(aNeedle) * 14);
    ctx.lineTo(128 + Math.cos(aNeedle) * 76, 134 + Math.sin(aNeedle) * 76);
    ctx.stroke();

    // Pivot cap
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(128, 134, 9, 0, Math.PI * 2);
    ctx.fill();

    tex.needsUpdate = true;
  };

  draw(0);
  return { tex, draw };
}

function makePowerPanelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const draw = (U: number, R: number, I: number, closed: boolean, shortAlert: boolean) => {
    ctx.fillStyle = '#07131d';
    ctx.fillRect(0, 0, 384, 192);

    ctx.strokeStyle = shortAlert ? '#ef4444' : '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 376, 184);

    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = shortAlert ? '#f87171' : '#7dd3fc';
    ctx.fillText(shortAlert ? 'КОРОТКОЕ ЗАМЫКАНИЕ!' : closed ? 'ЦЕПЬ ЗАМКНУТА (I = U/R)' : 'ЦЕПЬ РАЗОМКНУТА', 20, 34);

    ctx.font = 'bold 42px monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`${U.toFixed(1)} В`, 20, 96);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${I.toFixed(2)} А`, 200, 96);

    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`R = ${R.toFixed(1)} Ом`, 20, 148);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`P = ${(U * I).toFixed(1)} Вт`, 200, 148);

    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText('ИСТОЧНИК ПОСТОЯННОГО ТОКА · VS25 LAB', 20, 176);

    tex.needsUpdate = true;
  };

  draw(12, 6, 2, true, false);
  return { tex, draw };
}

function disposeTree(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        mat.dispose();
      });
    }
  });
}

export function buildOhmCircuitScene(scene: THREE.Scene): ActiveDirectorScene {
  const group = new THREE.Group();
  scene.add(group);

  // Clean, matte laboratory studio — zero fog soup, zero floating dust!
  scene.background = new THREE.Color(0x0c1322);
  scene.fog = new THREE.FogExp2(0x0c1322, 0.015);

  // Soft balanced 3-point lighting rig
  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.78);
  const key = new THREE.DirectionalLight(0xfff4e2, 1.25);
  key.position.set(5, 9, 8);
  const fill = new THREE.DirectionalLight(0xbfd7ff, 0.52);
  fill.position.set(-7, 5, 5);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.36);
  rim.position.set(0, 6, -7);
  group.add(hemi, key, fill, rim);

  // Studio floor & laboratory oak workbench
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(20, 48),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  group.add(floor);

  const benchOak = new THREE.MeshStandardMaterial({ color: 0x3f2d20, roughness: 0.84, metalness: 0.05 });
  const benchFrame = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.55 });
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.24, 5.4), benchOak);
  benchTop.position.set(0, -0.12, 0);
  group.add(benchTop);

  const matSurface = new THREE.Mesh(
    new THREE.BoxGeometry(8.9, 0.03, 4.7),
    new THREE.MeshStandardMaterial({ color: 0x142033, roughness: 0.90, metalness: 0.06 }),
  );
  matSurface.position.set(0, 0.015, 0);
  group.add(matSurface);

  for (const lx of [-4.2, 4.2]) {
    for (const lz of [-2.2, 2.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.48, 0.18), benchFrame);
      leg.position.set(lx, -0.92, lz);
      group.add(leg);
    }
  }

  // Shared materials
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.50, metalness: 0.48 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.34, metalness: 0.72 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.04 });
  const redPostMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45, metalness: 0.15 });
  const blackPostMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.2 });

  // ===== 1. DC POWER SUPPLY (Back-Left: x=-2.4, z=-1.05) =====
  const psu = new THREE.Group();
  psu.position.set(-2.4, 0.03, -1.05);
  const psuBody = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.38, 1.25), chassisMat);
  psuBody.position.y = 0.69;
  const psuBezel = new THREE.Mesh(
    new THREE.BoxGeometry(2.38, 1.26, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.3 }),
  );
  psuBezel.position.set(0, 0.69, 0.63);
  const panelTex = makePowerPanelTexture();
  const panelScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 1.0),
    new THREE.MeshBasicMaterial({ map: panelTex.tex }),
  );
  panelScreen.position.set(-0.08, 0.74, 0.665);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 20), brassMat);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(1.06, 0.88, 0.68);
  const knobMark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  knobMark.position.set(0, 0.06, 0.06);
  knob.add(knobMark);

  const postPlus = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 16), redPostMat);
  postPlus.rotation.x = Math.PI / 2;
  postPlus.position.set(1.06, 0.35, 0.69);
  const postMinus = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 16), blackPostMat);
  postMinus.rotation.x = Math.PI / 2;
  postMinus.position.set(-1.02, 0.35, 0.69);
  psu.add(psuBody, psuBezel, panelScreen, knob, postPlus, postMinus);
  group.add(psu);

  // ===== 2. KNIFE SWITCH K (Front-Left: x=-2.7, z=+1.15) =====
  const swGroup = new THREE.Group();
  swGroup.position.set(-2.7, 0.03, 1.15);
  const swBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.56), ceramicMat);
  swBase.position.y = 0.07;
  const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.14), brassMat);
  jawL.position.set(-0.38, 0.25, 0);
  const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.16), brassMat);
  jawR.position.set(0.38, 0.25, 0);
  const pivot = new THREE.Group();
  pivot.position.set(-0.38, 0.24, 0);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.06), brassMat);
  blade.position.set(0.42, 0, 0);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.32, 12), redPostMat);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.92, 0.03, 0);
  pivot.add(blade, handle);
  swGroup.add(swBase, jawL, jawR, pivot);
  group.add(swGroup);

  // ===== 3. INCANDESCENT TEST BULB (Front-Center: x=-0.15, z=+1.15) =====
  const bulbGroup = new THREE.Group();
  bulbGroup.position.set(-0.15, 0.03, 1.15);
  const bulbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.50, 0.16, 28), ceramicMat);
  bulbBase.position.y = 0.08;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.28, 24), brassMat);
  collar.position.y = 0.28;
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 28, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.26,
      roughness: 0.18,
      metalness: 0.05,
      depthWrite: false,
    }),
  );
  glass.position.y = 0.72;
  const filMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
  const filGeo = new THREE.TorusGeometry(0.14, 0.022, 8, 24, Math.PI * 1.15);
  const filament = new THREE.Mesh(filGeo, filMat);
  filament.position.y = 0.70;
  filament.rotation.z = -0.25;
  const bulbLight = new THREE.PointLight(0xffb84d, 0, 5.5, 1.8);
  bulbLight.position.set(0, 0.76, 0.08);
  bulbGroup.add(bulbBase, collar, filament, glass, bulbLight);
  group.add(bulbGroup);

  // ===== 4. SLIDE RHEOSTAT R (Back-Right: x=+2.25, z=-1.05) =====
  const rhGroup = new THREE.Group();
  rhGroup.position.set(2.25, 0.03, -1.05);
  const rhFootL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.78), chassisMat);
  rhFootL.position.set(-1.35, 0.425, 0);
  const rhFootR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.78), chassisMat);
  rhFootR.position.set(1.35, 0.425, 0);
  const rhCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.52, 24), ceramicMat);
  rhCore.rotation.z = Math.PI / 2;
  rhCore.position.y = 0.44;
  // Crisp helical wire turns via InstancedMesh (clean, zero clutter!)
  const turns = 26;
  const coilGeo = new THREE.TorusGeometry(0.295, 0.016, 6, 20);
  const coilMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.42, metalness: 0.65 });
  const coils = new THREE.InstancedMesh(coilGeo, coilMat, turns);
  for (let i = 0; i < turns; i++) {
    _dummy.position.set(-1.14 + (i / (turns - 1)) * 2.28, 0.44, 0);
    _dummy.rotation.set(0, Math.PI / 2, 0);
    _dummy.updateMatrix();
    coils.setMatrixAt(i, _dummy.matrix);
  }
  coils.computeBoundingSphere();

  const slideRail = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.06, 0.06), brassMat);
  slideRail.position.set(0, 0.90, 0);
  const wiper = new THREE.Group();
  const wiperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.36), redPostMat);
  wiperBlock.position.set(0, 0.94, 0);
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.14), brassMat);
  wiperArm.position.set(0, 0.78, 0);
  wiper.add(wiperBlock, wiperArm);
  rhGroup.add(rhFootL, rhFootR, rhCore, coils, slideRail, wiper);
  group.add(rhGroup);

  // ===== 5. ANALOG AMMETER (Series, Front-Right: x=+2.55, z=+1.15) =====
  const amGroup = new THREE.Group();
  amGroup.position.set(2.55, 0.03, 1.15);
  const amBody = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.24, 0.72), chassisMat);
  amBody.position.y = 0.62;
  const amDial = makeDialTexture('A', 'А', 6, '#dc2626');
  const amFace = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), new THREE.MeshBasicMaterial({ map: amDial.tex }));
  amFace.position.set(0, 0.66, 0.365);
  amGroup.add(amBody, amFace);
  group.add(amGroup);

  // ===== 6. ANALOG VOLTMETER (Parallel over bulb: x=-0.15, z=-0.95) =====
  const vmGroup = new THREE.Group();
  vmGroup.position.set(-0.15, 0.03, -0.95);
  const vmBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.20, 0.68), chassisMat);
  vmBody.position.y = 0.60;
  const vmDial = makeDialTexture('V', 'В', 24, '#2563eb');
  const vmFace = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 1.02), new THREE.MeshBasicMaterial({ map: vmDial.tex }));
  vmFace.position.set(0, 0.64, 0.345);
  vmGroup.add(vmBody, vmFace);
  group.add(vmGroup);

  // ===== 7. CLEAN CLOSED 3D WIRE LOOP (NO random floating air particles!) =====
  const loopPoints = [
    new THREE.Vector3(-1.34, 0.38, -0.35), // PSU (+)
    new THREE.Vector3(-0.35, 0.14, -0.10),
    new THREE.Vector3(0.90, 0.16, -0.75),  // Rheostat left in
    new THREE.Vector3(0.90, 0.90, -1.05),
    new THREE.Vector3(3.60, 0.90, -1.05),  // Rheostat right out
    new THREE.Vector3(3.60, 0.16, 0.05),
    new THREE.Vector3(3.23, 0.24, 1.15),   // Ammeter (+)
    new THREE.Vector3(1.87, 0.24, 1.15),   // Ammeter (-)
    new THREE.Vector3(0.28, 0.20, 1.15),   // Bulb right
    new THREE.Vector3(-0.58, 0.20, 1.15),  // Bulb left
    new THREE.Vector3(-2.32, 0.24, 1.15),  // Switch right
    new THREE.Vector3(-3.08, 0.24, 1.15),  // Switch left
    new THREE.Vector3(-3.42, 0.22, -0.35), // PSU (-)
    new THREE.Vector3(-3.42, 0.38, -0.35),
  ];
  const wireCurve = new THREE.CatmullRomCurve3(loopPoints, true, 'catmullrom', 0.16);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 128, 0.042, 10, true),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.48, metalness: 0.55 }),
  );
  group.add(wireMesh);

  // Parallel voltmeter test leads (subtle blue/red arcs connecting voltmeter straight across the bulb!)
  const leadA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.58, 0.22, 1.15),
    new THREE.Vector3(-0.88, 0.18, 0.15),
    new THREE.Vector3(-0.58, 0.28, -0.61),
  ]);
  const leadB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.28, 0.22, 1.15),
    new THREE.Vector3(0.58, 0.18, 0.15),
    new THREE.Vector3(0.28, 0.28, -0.61),
  ]);
  const vLeadMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55, metalness: 0.15 });
  const vLeadGeoA = new THREE.TubeGeometry(leadA, 24, 0.022, 8, false);
  const vLeadGeoB = new THREE.TubeGeometry(leadB, 24, 0.022, 8, false);
  group.add(new THREE.Mesh(vLeadGeoA, vLeadMat), new THREE.Mesh(vLeadGeoB, vLeadMat));

  // Subtle charge-carrier beads strictly INSIDE the closed wire loop (InstancedMesh, crisp & clean!)
  const beadCount = 34;
  const beadGeo = new THREE.SphereGeometry(0.068, 10, 10);
  const beadMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, beadCount);
  group.add(beads);

  let flowPhase = 0;
  let lastNow = performance.now();
  let lastHudDraw = 0;
  let smoothI = 2;
  let smoothU = 12;
  let smoothSwitch = 1;

  const update = (phase: number, variant: string): ShotSpec => {
    const t = Math.max(0, Math.min(1, phase));
    const v = variant || 'wide';
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    // Live circuit physics parameters per chapter/shot
    let targetU = 12.0;
    let targetR = 6.0;
    let switchClosed = true;
    let shortAlert = false;

    if (v === 'switch_open') {
      switchClosed = false;
      targetU = 12.0;
      targetR = 6.0;
    } else if (v === 'switch_close') {
      switchClosed = t > 0.25;
      targetU = 12.0;
      targetR = 6.0;
    } else if (v === 'power' || v === 'ohm_sweep') {
      targetU = t < 0.33 ? 6.0 : t < 0.66 ? 12.0 : 18.0;
      targetR = 6.0;
    } else if (v === 'rheostat') {
      targetU = 12.0;
      targetR = THREE.MathUtils.lerp(2.0, 20.0, 0.5 + 0.48 * Math.sin(now * 0.00055));
    } else if (v === 'high_r') {
      targetU = 12.0;
      targetR = 18.0;
    } else if (v === 'low_r') {
      targetU = 12.0;
      targetR = 3.0;
    } else if (v === 'bulb') {
      targetU = 6.0 + 12.0 * (0.5 + 0.5 * Math.sin(now * 0.0009));
      targetR = 6.0;
    } else if (v === 'short_circuit') {
      shortAlert = t < 0.68;
      switchClosed = t < 0.68; // safety switch pops open!
      targetU = 12.0;
      targetR = 2.0;
    }

    const targetI = switchClosed ? targetU / Math.max(0.5, targetR) : 0;
    const damp = 1 - Math.exp(-5.0 * dt);
    smoothI += (targetI - smoothI) * damp;
    smoothU += ((switchClosed ? targetU : 0) - smoothU) * damp;
    smoothSwitch += ((switchClosed ? 1 : 0) - smoothSwitch) * damp;

    // 1. Animate knife switch
    pivot.rotation.z = THREE.MathUtils.lerp(0.95, 0.0, smoothSwitch);

    // 2. Animate power supply knob rotation proportional to U
    knob.rotation.z = -((targetU / 24) * Math.PI * 1.4 - 0.7);

    // 3. Animate rheostat wiper slider proportional to R (2..24 Ohm)
    const rNorm = Math.max(0, Math.min(1, (targetR - 2) / 22));
    wiper.position.x = THREE.MathUtils.lerp(-1.05, 1.05, rNorm);

    // 4. Animate incandescent bulb filament glow strictly proportional to P = U*I
    const powerW = smoothU * smoothI;
    const glow = Math.max(0, Math.min(1, powerW / 54));
    filMat.color.setRGB(
      THREE.MathUtils.lerp(0.32, 1.0, Math.min(1, glow * 1.35)),
      THREE.MathUtils.lerp(0.35, 0.86, glow),
      THREE.MathUtils.lerp(0.40, 0.48, glow * glow),
    );
    bulbLight.intensity = glow * 9.5;
    (glass.material as THREE.MeshPhysicalMaterial).color.setHex(glow > 0.35 ? 0xfff3c4 : 0xe0f2fe);

    // 5. Move charge-carrier beads strictly INSIDE the closed wire loop (speed ∝ I!)
    flowPhase = (flowPhase + dt * smoothI * 0.068) % 1;
    for (let i = 0; i < beadCount; i++) {
      const u = (flowPhase + i / beadCount) % 1;
      wireCurve.getPointAt(u, _beadPos);
      _dummy.position.copy(_beadPos);
      const s = smoothI > 0.05 ? 1.0 : 0.001;
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      beads.setMatrixAt(i, _dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;
    beadMat.color.setHex(shortAlert ? 0xf87171 : 0x38bdf8);

    // 6. Throttle CanvasTexture updates for crisp live gauges
    if (now - lastHudDraw > 65) {
      lastHudDraw = now;
      panelTex.draw(targetU, targetR, smoothI, switchClosed, shortAlert);
      amDial.draw(smoothI);
      vmDial.draw(smoothU);
    }

    // 7. Clean, steady, cinematic camera plans (zero erratic shaking!)
    let label = 'СТЕНД · ЗАКОН ОМА I = U / R';
    let fov = 45;
    let shake = 0;

    if (v === 'switch_open' || v === 'switch_close') {
      _tmpPos.set(-3.2, 2.0, 3.85);
      _tmpTarget.set(-2.55, 0.35, 1.05);
      fov = 40;
      label = switchClosed ? 'КЛЮЧ ЗАМКНУТ · ТОК ПОШЁЛ' : 'КЛЮЧ РАЗОМКНУТ · I = 0 А';
    } else if (v === 'power' || v === 'ohm_sweep') {
      _tmpPos.set(-1.95 + (t - 0.5) * 0.45, 1.85, 2.75);
      _tmpTarget.set(-2.35, 0.72, -0.55);
      fov = 42;
      label = `ИСТОЧНИК ТОКА · U = ${targetU.toFixed(0)} В`;
    } else if (v === 'rheostat' || v === 'high_r' || v === 'low_r') {
      _tmpPos.set(1.65 + (t - 0.5) * 0.6, 2.15, 2.35);
      _tmpTarget.set(2.25, 0.60, -0.95);
      fov = 42;
      label = `РЕОСТАТ · R = ${targetR.toFixed(1)} Ом`;
    } else if (v === 'bulb') {
      _tmpPos.set(-0.35 + (t - 0.5) * 0.5, 1.48, 3.15);
      _tmpTarget.set(-0.15, 0.62, 1.15);
      fov = 38;
      label = `ЛАМПА · МОЩНОСТЬ P = ${powerW.toFixed(1)} Вт`;
    } else if (v === 'ammeter') {
      _tmpPos.set(2.55, 1.65, 3.75);
      _tmpTarget.set(2.55, 0.65, 1.15);
      fov = 38;
      label = `АМПЕРМЕТР (ПОСЛ.) · I = ${smoothI.toFixed(2)} А`;
    } else if (v === 'voltmeter') {
      _tmpPos.set(-0.15, 2.25, 2.85);
      _tmpTarget.set(-0.15, 0.62, -0.55);
      fov = 42;
      label = `ВОЛЬТМЕТР (ПАРАЛ.) · U = ${smoothU.toFixed(1)} В`;
    } else if (v === 'current_flow') {
      const a = 0.25 + (t - 0.5) * 0.5;
      _tmpPos.set(Math.sin(a) * 5.6, 3.85, Math.cos(a) * 5.6);
      _tmpTarget.set(0.0, 0.35, 0.15);
      fov = 46;
      label = 'ЗАМКНУТЫЙ КОНТУР · ДВИЖЕНИЕ ЗАРЯДОВ';
    } else if (v === 'short_circuit') {
      _tmpPos.set(-0.5, 3.4, 6.2);
      _tmpTarget.set(0.0, 0.55, 0.0);
      fov = 46;
      label = shortAlert ? 'ВНИМАНИЕ · КОРОТКОЕ ЗАМЫКАНИЕ!' : 'ЗАЩИТА · КЛЮЧ РАЗОМКНУЛ ЦЕПЬ';
      if (shortAlert) shake = 0.008;
    } else if (v === 'board') {
      // Shift circuit cleanly to the RIGHT so left-side board problem never hides the action!
      _tmpPos.set(-2.35, 3.65, 7.2);
      _tmpTarget.set(-1.35, 0.45, 0.15);
      fov = 47;
      label = 'ЗАДАЧА У ДОСКИ · ЦЕПЬ АКТИВНА';
    } else {
      const sway = Math.sin(now * 0.00018) * 1.15;
      _tmpPos.set(sway, 4.15, 7.45);
      _tmpTarget.set(0.0, 0.45, 0.05);
      fov = 46;
      label = 'ЛАБОРАТОРИЯ · ЗАКОН ОМА (8 КЛАСС)';
    }

    return {
      pos: _tmpPos.clone(),
      target: _tmpTarget.clone(),
      fov,
      label,
      shake,
      flash: shortAlert ? 0.12 : 0,
      flashColor: 'rgba(239,68,68,0.45)',
    };
  };

  const dispose = () => {
    scene.remove(group);
    disposeTree(group);
    panelTex.tex.dispose();
    amDial.tex.dispose();
    vmDial.tex.dispose();
    vLeadGeoA.dispose();
    vLeadGeoB.dispose();
    beadGeo.dispose();
    coilGeo.dispose();
  };

  return { update, dispose };
}
