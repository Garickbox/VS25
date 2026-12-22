import * as THREE from 'three';
import type { ShotSpec } from './cameraRig';

export interface ActiveDirectorScene {
  update: (phase: number, variant: string) => ShotSpec;
  dispose: () => void;
}

export interface OhmLabOverride {
  active: boolean;
  mode: 'circuit' | 'wire';
  U: number;         // 2..24 V
  R: number;         // 2..24 Ohm
  closed: boolean;
  wireMat: 'copper' | 'aluminum' | 'nichrome';
  wireLen: number;   // 1..20 m
  wireArea: number;  // 0.2..4.0 mm^2
}

const RESISTIVITY: Record<'copper' | 'aluminum' | 'nichrome', { rho: number; color: number; label: string; lattice: number }> = {
  copper: { rho: 0.017, color: 0xd97736, label: 'МЕДЬ', lattice: 12 },
  aluminum: { rho: 0.028, color: 0xcbd5e1, label: 'АЛЮМИНИЙ', lattice: 20 },
  nichrome: { rho: 1.1, color: 0x94a3b8, label: 'НИХРОМ', lattice: 36 },
};

const _tmpPos = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _beadPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function makeGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  grad.addColorStop(0.0, 'rgba(255, 255, 235, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 224, 110, 0.88)');
  grad.addColorStop(0.5, 'rgba(255, 152, 42, 0.36)');
  grad.addColorStop(0.8, 'rgba(255, 100, 12, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(128, 128, 106, 0, Math.PI * 2);
    ctx.fill();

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

    ctx.fillStyle = accent;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(title, 128, 108);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`${clamped.toFixed(1)} ${unit}`, 128, 188);

    const fVal = clamped / maxVal;
    const aNeedle = aStart + fVal * (aEnd - aStart);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128 - Math.cos(aNeedle) * 14, 134 - Math.sin(aNeedle) * 14);
    ctx.lineTo(128 + Math.cos(aNeedle) * 76, 134 + Math.sin(aNeedle) * 76);
    ctx.stroke();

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

function makeWirePlaqueTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const draw = (matLabel: string, rho: number, L: number, S: number, R: number, compareMode: boolean) => {
    ctx.fillStyle = '#07131d';
    ctx.fillRect(0, 0, 512, 176);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 168);

    if (compareMode) {
      ctx.font = 'bold 20px sans-serif';
      ctx.fillStyle = '#34d399';
      ctx.fillText('ТОЛСТЫЙ КОРОТКИЙ (S = 2,5 мм², l = 4 м)', 22, 46);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '17px monospace';
      ctx.fillText('R = 0,027 Ом  →  малый нагрев, лёгкий ход току', 22, 74);

      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('ТОНКИЙ ДЛИННЫЙ (S = 0,4 мм², l = 14 м)', 22, 118);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '17px monospace';
      ctx.fillText('R = 0,595 Ом  →  в 22 раза больше! Греется!', 22, 146);
    } else {
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(`МАТЕРИАЛ: ${matLabel}   ρ = ${rho.toFixed(3)} Ом·мм²/м`, 22, 38);

      ctx.font = 'bold 26px monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`l = ${L.toFixed(1)} м`, 22, 92);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`S = ${S.toFixed(2)} мм²`, 190, 92);

      ctx.font = 'bold 30px monospace';
      ctx.fillStyle = '#34d399';
      ctx.fillText(`R = ρ·l/S = ${R.toFixed(3)} Ом`, 22, 146);
    }
    tex.needsUpdate = true;
  };

  draw('МЕДЬ', 0.017, 10, 1.0, 0.17, false);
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

export function buildOhmCircuitScene(
  scene: THREE.Scene,
  overrideRef?: React.MutableRefObject<OhmLabOverride | null>,
): ActiveDirectorScene {
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0x0a1120);
  scene.fog = new THREE.FogExp2(0x0a1120, 0.012);

  // Clean balanced lighting rig
  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.72);
  const key = new THREE.DirectionalLight(0xfff4e2, 1.18);
  key.position.set(5, 9, 8);
  const fill = new THREE.DirectionalLight(0xbfd7ff, 0.48);
  fill.position.set(-7, 5, 5);
  const rim = new THREE.DirectionalLight(0x93c5fd, 0.36);
  rim.position.set(0, 6, -7);
  group.add(hemi, key, fill, rim);

  // =========================================================================
  // ZONE A (x = 0): MAIN OHM CIRCUIT WORKBENCH
  // =========================================================================
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 56),
    new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.94, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(6, -1.6, 0);
  group.add(floor);

  const benchOak = new THREE.MeshStandardMaterial({ color: 0x422f21, roughness: 0.84, metalness: 0.04 });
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

  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.50, metalness: 0.48 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.34, metalness: 0.72 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.04 });
  const redPostMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45, metalness: 0.15 });
  const blackPostMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.2 });

  // 1. DC POWER SUPPLY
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

  // 2. KNIFE SWITCH K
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

  // 3. INCANDESCENT TEST BULB — DRAMATIC MULTI-LAYER GLOW WITHOUT BLOOM!
  const bulbGroup = new THREE.Group();
  bulbGroup.position.set(-0.15, 0.03, 1.15);
  const bulbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.18, 28), ceramicMat);
  bulbBase.position.y = 0.09;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.30, 24), brassMat);
  collar.position.y = 0.30;

  // Dual upright lead posts inside bulb
  const stemL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8), brassMat);
  stemL.position.set(-0.11, 0.56, 0);
  const stemR = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8), brassMat);
  stemR.position.set(0.11, 0.56, 0);

  // Bright tungsten filament
  const filMat = new THREE.MeshBasicMaterial({ color: 0x3f4756 });
  const filGeo = new THREE.TorusGeometry(0.145, 0.030, 10, 28, Math.PI * 1.15);
  const filament = new THREE.Mesh(filGeo, filMat);
  filament.position.y = 0.78;
  filament.rotation.z = -0.25;

  // Inner bright glowing core sphere (makes bulb visibly ignite!)
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const bulbCore = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 16), coreMat);
  bulbCore.position.y = 0.78;

  // Glass bulb envelope
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    emissive: new THREE.Color(0xffb703),
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0.32,
    roughness: 0.16,
    metalness: 0.05,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 24), glassMat);
  glass.position.y = 0.78;

  // Volumetric additive corona halo sprites (inner intense + wide warm glow)
  const glowTex = makeGlowSpriteTexture();
  const haloInnerMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffe066,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloInner = new THREE.Sprite(haloInnerMat);
  haloInner.position.set(0, 0.78, 0);

  const haloWideMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xff9f1c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloWide = new THREE.Sprite(haloWideMat);
  haloWide.position.set(0, 0.78, 0);

  // Real warm golden pool of light illuminating the surrounding workbench & meters!
  const bulbLight = new THREE.PointLight(0xffbe4f, 0, 9.5, 1.45);
  bulbLight.position.set(0, 0.92, 0.12);

  bulbGroup.add(bulbBase, collar, stemL, stemR, filament, bulbCore, glass, haloInner, haloWide, bulbLight);
  group.add(bulbGroup);

  // 4. SLIDE RHEOSTAT R
  const rhGroup = new THREE.Group();
  rhGroup.position.set(2.25, 0.03, -1.05);
  const rhFootL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.78), chassisMat);
  rhFootL.position.set(-1.35, 0.425, 0);
  const rhFootR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.78), chassisMat);
  rhFootR.position.set(1.35, 0.425, 0);
  const rhCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.52, 24), ceramicMat);
  rhCore.rotation.z = Math.PI / 2;
  rhCore.position.y = 0.44;
  const turns = 26;
  const coilGeo = new THREE.TorusGeometry(0.295, 0.017, 6, 20);
  const coilMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.42, metalness: 0.65 });
  const coils = new THREE.InstancedMesh(coilGeo, coilMat, turns);
  for (let i = 0; i < turns; i++) {
    _dummy.position.set(-1.14 + (i / (turns - 1)) * 2.28, 0.44, 0);
    _dummy.rotation.set(0, Math.PI / 2, 0);
    _dummy.updateMatrix();
    coils.setMatrixAt(i, _dummy.matrix);
  }
  coils.computeBoundingSphere();

  // Glowing active coil strip showing how much wire is currently engaged!
  const activeCoilMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45 });
  const activeCoilStrip = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.62), activeCoilMat);
  activeCoilStrip.position.set(-0.55, 0.44, 0);

  const slideRail = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.06, 0.06), brassMat);
  slideRail.position.set(0, 0.90, 0);
  const wiper = new THREE.Group();
  const wiperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.38), redPostMat);
  wiperBlock.position.set(0, 0.94, 0);
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.14), brassMat);
  wiperArm.position.set(0, 0.78, 0);
  wiper.add(wiperBlock, wiperArm);
  rhGroup.add(rhFootL, rhFootR, rhCore, coils, activeCoilStrip, slideRail, wiper);
  group.add(rhGroup);

  // 5. AMMETER (Series)
  const amGroup = new THREE.Group();
  amGroup.position.set(2.55, 0.03, 1.15);
  const amBody = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.24, 0.72), chassisMat);
  amBody.position.y = 0.62;
  const amDial = makeDialTexture('A', 'А', 6, '#dc2626');
  const amFace = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), new THREE.MeshBasicMaterial({ map: amDial.tex }));
  amFace.position.set(0, 0.66, 0.365);
  amGroup.add(amBody, amFace);
  group.add(amGroup);

  // 6. VOLTMETER (Parallel over bulb)
  const vmGroup = new THREE.Group();
  vmGroup.position.set(-0.15, 0.03, -0.95);
  const vmBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.20, 0.68), chassisMat);
  vmBody.position.y = 0.60;
  const vmDial = makeDialTexture('V', 'В', 24, '#2563eb');
  const vmFace = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 1.02), new THREE.MeshBasicMaterial({ map: vmDial.tex }));
  vmFace.position.set(0, 0.64, 0.345);
  vmGroup.add(vmBody, vmFace);
  group.add(vmGroup);

  // 7. CLOSED 3D WIRE LOOP + CHARGE-CARRIER BEADS STRICTLY INSIDE
  const loopPoints = [
    new THREE.Vector3(-1.34, 0.38, -0.35),
    new THREE.Vector3(-0.35, 0.14, -0.10),
    new THREE.Vector3(0.90, 0.16, -0.75),
    new THREE.Vector3(0.90, 0.90, -1.05),
    new THREE.Vector3(3.60, 0.90, -1.05),
    new THREE.Vector3(3.60, 0.16, 0.05),
    new THREE.Vector3(3.23, 0.24, 1.15),
    new THREE.Vector3(1.87, 0.24, 1.15),
    new THREE.Vector3(0.28, 0.20, 1.15),
    new THREE.Vector3(-0.58, 0.20, 1.15),
    new THREE.Vector3(-2.32, 0.24, 1.15),
    new THREE.Vector3(-3.08, 0.24, 1.15),
    new THREE.Vector3(-3.42, 0.22, -0.35),
    new THREE.Vector3(-3.42, 0.38, -0.35),
  ];
  const wireCurve = new THREE.CatmullRomCurve3(loopPoints, true, 'catmullrom', 0.16);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 128, 0.042, 10, true),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.48, metalness: 0.55 }),
  );
  group.add(wireMesh);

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

  const beadCount = 34;
  const beadGeo = new THREE.SphereGeometry(0.068, 10, 10);
  const beadMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, beadCount);
  group.add(beads);

  // =========================================================================
  // ZONE B (x = +14): MACRO 3D WIRE CROSS-SECTION CUTAWAY STAND (R = ρ·l/S)
  // =========================================================================
  const wireZone = new THREE.Group();
  wireZone.position.set(14, 0, 0);
  group.add(wireZone);

  const wzKey = new THREE.DirectionalLight(0xfff4e2, 1.35);
  wzKey.position.set(3, 6, 5);
  const wzFill = new THREE.DirectionalLight(0x93c5fd, 0.65);
  wzFill.position.set(-4, 4, 4);
  wireZone.add(wzKey, wzFill);

  const wzPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.24, 4.8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.22 }),
  );
  wzPedestal.position.set(0, -0.12, 0);
  wireZone.add(wzPedestal);

  // Single interactive cutaway cable assembly
  const singleWireGroup = new THREE.Group();
  singleWireGroup.position.set(0, 1.25, 0);
  wireZone.add(singleWireGroup);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, metalness: 0.08 });
  const jacketLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 1.2, 32), jacketMat);
  jacketLeft.rotation.z = Math.PI / 2;
  jacketLeft.position.x = -2.25;
  const jacketRight = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 1.2, 32), jacketMat);
  jacketRight.rotation.z = Math.PI / 2;
  jacketRight.position.x = 2.25;

  // Exposed semi-transparent cutaway conductor tube (scales with S and l!)
  const conductorMat = new THREE.MeshStandardMaterial({
    color: 0xd97736,
    roughness: 0.34,
    metalness: 0.62,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const conductorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 3.3, 32), conductorMat);
  conductorBody.rotation.z = Math.PI / 2;

  // Crisp metallic cross-section end-face ring showing exact area S!
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.26, metalness: 0.78 });
  const cutFaceR = new THREE.Mesh(new THREE.CircleGeometry(0.66, 32), faceMat);
  cutFaceR.rotation.y = Math.PI / 2;
  cutFaceR.position.x = 1.65;
  const cutRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.032, 10, 40),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  cutRing.rotation.y = Math.PI / 2;
  cutRing.position.x = 1.66;

  // Crystal lattice ion obstacles inside conductor (denser = higher ρ!)
  const maxIons = 36;
  const ionGeo = new THREE.SphereGeometry(0.11, 10, 10);
  const ionMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35, metalness: 0.45 });
  const ions = new THREE.InstancedMesh(ionGeo, ionMat, maxIons);
  const ionSeeds = Array.from({ length: maxIons }, (_, i) => ({
    x: ((i % 9) - 4) * 0.36,
    r: 0.14 + ((i * 7) % 10) * 0.042,
    a: i * 1.97,
  }));

  // Flowing electrons inside cutaway wire!
  const eCount = 32;
  const eGeo = new THREE.SphereGeometry(0.068, 10, 10);
  const eMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const electrons = new THREE.InstancedMesh(eGeo, eMat, eCount);
  const eSeeds = Array.from({ length: eCount }, (_, i) => ({
    offset: i / eCount,
    r: 0.08 + ((i * 13) % 10) * 0.044,
    a: i * 2.39,
  }));

  singleWireGroup.add(jacketLeft, jacketRight, conductorBody, cutFaceR, cutRing, ions, electrons);

  // Comparison pair (shown ONLY in wire_compare variant!)
  const compareGroup = new THREE.Group();
  compareGroup.visible = false;
  wireZone.add(compareGroup);

  const thickCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 3.0, 28),
    new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.35, metalness: 0.65, transparent: true, opacity: 0.52 }),
  );
  thickCore.rotation.z = Math.PI / 2;
  thickCore.position.set(0, 1.85, 0);
  const thickFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 28),
    new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.25, metalness: 0.75 }),
  );
  thickFace.rotation.y = Math.PI / 2;
  thickFace.position.set(1.5, 1.85, 0);
  const thickRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.032, 8, 36), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  thickRing.rotation.y = Math.PI / 2;
  thickRing.position.set(1.51, 1.85, 0);

  const thinCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 5.6, 24),
    new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.35, metalness: 0.65, transparent: true, opacity: 0.62 }),
  );
  thinCore.rotation.z = Math.PI / 2;
  thinCore.position.set(0, 0.72, 0);
  const thinFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.24, 24),
    new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.25, metalness: 0.75 }),
  );
  thinFace.rotation.y = Math.PI / 2;
  thinFace.position.set(2.8, 0.72, 0);
  const thinRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  thinRing.rotation.y = Math.PI / 2;
  thinRing.position.set(2.81, 0.72, 0);

  const cmpFast = new THREE.InstancedMesh(eGeo, new THREE.MeshBasicMaterial({ color: 0x34d399 }), 18);
  const cmpSlow = new THREE.InstancedMesh(eGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }), 14);
  compareGroup.add(thickCore, thickFace, thickRing, thinCore, thinFace, thinRing, cmpFast, cmpSlow);

  // Live plaque right under the wire stand
  const wirePlaque = makeWirePlaqueTexture();
  const plaqueMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.78),
    new THREE.MeshBasicMaterial({ map: wirePlaque.tex }),
  );
  plaqueMesh.position.set(0, 0.14, 1.45);
  plaqueMesh.rotation.x = -0.95;
  wireZone.add(plaqueMesh);

  let flowPhase = 0;
  let wireFlow = 0;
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

    const ov = overrideRef?.current?.active ? overrideRef.current : null;

    // =======================================================================
    // WIRE CROSS-SECTION ZONE?
    // =======================================================================
    const isWireVariant =
      (ov && ov.mode === 'wire') ||
      v === 'wire_section' ||
      v === 'wire_thin' ||
      v === 'wire_thick' ||
      v === 'wire_long' ||
      v === 'wire_material' ||
      v === 'wire_compare';

    // =======================================================================
    // 1. CIRCUIT PHYSICS (drives bench + live lab)
    // =======================================================================
    let targetU = 12.0;
    let targetR = 6.0;
    let switchClosed = true;
    let shortAlert = false;

    if (ov && ov.mode === 'circuit') {
      targetU = ov.U;
      targetR = ov.R;
      switchClosed = ov.closed;
    } else if (v === 'switch_open') {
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
      targetR = THREE.MathUtils.lerp(2.0, 22.0, 0.5 + 0.48 * Math.sin(now * 0.00062));
    } else if (v === 'high_r' || v === 'bulb_dim') {
      targetU = 12.0;
      targetR = 20.0;
    } else if (v === 'low_r' || v === 'bulb_bright') {
      targetU = 16.0;
      targetR = 3.0;
    } else if (v === 'bulb') {
      targetU = 5.0 + 17.0 * (0.5 + 0.5 * Math.sin(now * 0.00105));
      targetR = 5.0;
    } else if (v === 'short_circuit') {
      shortAlert = t < 0.68;
      switchClosed = t < 0.68;
      targetU = 12.0;
      targetR = 2.0;
    }

    const targetI = switchClosed ? targetU / Math.max(0.5, targetR) : 0;
    const damp = 1 - Math.exp(-5.5 * dt);
    smoothI += (targetI - smoothI) * damp;
    smoothU += ((switchClosed ? targetU : 0) - smoothU) * damp;
    smoothSwitch += ((switchClosed ? 1 : 0) - smoothSwitch) * damp;

    pivot.rotation.z = THREE.MathUtils.lerp(0.95, 0.0, smoothSwitch);
    knob.rotation.z = -((targetU / 24) * Math.PI * 1.4 - 0.7);
    const rNorm = Math.max(0, Math.min(1, (targetR - 2) / 22));
    wiper.position.x = THREE.MathUtils.lerp(-1.05, 1.05, rNorm);

    // Active engaged coil strip follows slider
    const engW = Math.max(0.15, (wiper.position.x + 1.15));
    activeCoilStrip.scale.x = engW;
    activeCoilStrip.position.x = -1.15 + engW / 2;

    // Dramatic multi-layer incandescent bulb glow (UNMISTAKABLE even without bloom!)
    const powerW = smoothU * smoothI;
    const glow = Math.max(0, Math.min(1, Math.pow(powerW / 42, 0.72)));
    filMat.color.setRGB(
      THREE.MathUtils.lerp(0.24, 1.0, Math.min(1, glow * 1.6)),
      THREE.MathUtils.lerp(0.27, 0.96, glow * glow * 0.95 + glow * 0.15),
      THREE.MathUtils.lerp(0.32, 0.78, glow * glow * glow),
    );
    coreMat.opacity = glow * 0.92;
    coreMat.color.setRGB(1.0, THREE.MathUtils.lerp(0.55, 0.96, glow), THREE.MathUtils.lerp(0.12, 0.72, glow));
    bulbCore.scale.setScalar(0.55 + glow * 1.05);

    glassMat.emissiveIntensity = glow * 2.1;
    glassMat.emissive.setRGB(1.0, THREE.MathUtils.lerp(0.42, 0.85, glow), THREE.MathUtils.lerp(0.05, 0.38, glow));
    glassMat.color.setHex(glow > 0.25 ? 0xfff3b0 : 0xdbeafe);
    glassMat.opacity = THREE.MathUtils.lerp(0.28, 0.56, glow);

    haloInnerMat.opacity = glow * 0.95;
    haloInner.scale.setScalar(0.65 + glow * 1.95);
    haloWideMat.opacity = glow * 0.58;
    haloWide.scale.setScalar(1.2 + glow * 3.6);

    bulbLight.intensity = glow * 24.0;

    flowPhase = (flowPhase + dt * smoothI * 0.068) % 1;
    for (let i = 0; i < beadCount; i++) {
      const u = (flowPhase + i / beadCount) % 1;
      wireCurve.getPointAt(u, _beadPos);
      _dummy.position.copy(_beadPos);
      _dummy.scale.setScalar(smoothI > 0.05 ? 1.0 : 0.001);
      _dummy.updateMatrix();
      beads.setMatrixAt(i, _dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true;
    beadMat.color.setHex(shortAlert ? 0xf87171 : 0x38bdf8);

    // =======================================================================
    // 2. WIRE CROSS-SECTION CUTAWAY PHYSICS
    // =======================================================================
    let wMat: 'copper' | 'aluminum' | 'nichrome' = 'copper';
    let wLen = 10;
    let wArea = 1.0;
    const isCompare = !ov && v === 'wire_compare';

    if (ov && ov.mode === 'wire') {
      wMat = ov.wireMat;
      wLen = ov.wireLen;
      wArea = ov.wireArea;
    } else if (v === 'wire_thin') {
      wArea = THREE.MathUtils.lerp(2.5, 0.35, t);
      wLen = 10;
    } else if (v === 'wire_thick') {
      wArea = THREE.MathUtils.lerp(0.4, 3.0, t);
      wLen = 8;
    } else if (v === 'wire_long') {
      wLen = THREE.MathUtils.lerp(3, 18, t);
      wArea = 0.8;
    } else if (v === 'wire_material') {
      wMat = t < 0.33 ? 'copper' : t < 0.66 ? 'aluminum' : 'nichrome';
      wLen = 10;
      wArea = 1.0;
    }

    const mInfo = RESISTIVITY[wMat];
    const wR = (mInfo.rho * wLen) / Math.max(0.15, wArea);

    singleWireGroup.visible = !isCompare;
    compareGroup.visible = isCompare;

    if (!isCompare) {
      const rScale = 0.42 + Math.sqrt(wArea / 3.5) * 0.95;
      const lenScale = 0.58 + (wLen / 20) * 0.78;
      conductorBody.scale.set(rScale, lenScale, rScale);
      cutFaceR.scale.setScalar(rScale);
      cutFaceR.position.x = 1.65 * lenScale;
      cutRing.scale.setScalar(rScale);
      cutRing.position.x = 1.65 * lenScale + 0.015;
      jacketLeft.position.x = -(1.65 * lenScale + 0.58);
      jacketLeft.scale.set(rScale * 1.06, 1, rScale * 1.06);
      jacketRight.position.x = 1.65 * lenScale + 0.58;
      jacketRight.scale.set(rScale * 1.06, 1, rScale * 1.06);
      conductorMat.color.setHex(mInfo.color);
      faceMat.color.setHex(mInfo.color);

      // Update lattice obstacle ions inside conductor
      for (let i = 0; i < maxIons; i++) {
        const s = ionSeeds[i];
        if (i < mInfo.lattice) {
          _dummy.position.set(s.x * lenScale, Math.sin(s.a) * s.r * rScale, Math.cos(s.a) * s.r * rScale);
          _dummy.scale.setScalar(0.82);
        } else {
          _dummy.scale.setScalar(0.001);
        }
        _dummy.updateMatrix();
        ions.setMatrixAt(i, _dummy.matrix);
      }
      ions.instanceMatrix.needsUpdate = true;

      const eSpeed = Math.max(0.08, Math.min(1.6, 0.45 / Math.max(0.18, Math.sqrt(wR))));
      wireFlow = (wireFlow + dt * eSpeed * 0.45) % 1;
      for (let i = 0; i < eCount; i++) {
        const s = eSeeds[i];
        const px = (((wireFlow + s.offset) % 1) - 0.5) * 3.25 * lenScale;
        _dummy.position.set(px, Math.sin(s.a + px) * s.r * rScale, Math.cos(s.a + px) * s.r * rScale);
        _dummy.scale.setScalar(1.0);
        _dummy.updateMatrix();
        electrons.setMatrixAt(i, _dummy.matrix);
      }
      electrons.instanceMatrix.needsUpdate = true;
    } else {
      wireFlow = (wireFlow + dt * 0.55) % 1;
      for (let i = 0; i < 18; i++) {
        const px = (((wireFlow * 1.8 + i / 18) % 1) - 0.5) * 2.95;
        _dummy.position.set(px, 1.85 + Math.sin(i * 2.1) * 0.36, Math.cos(i * 2.1) * 0.36);
        _dummy.scale.setScalar(1.0);
        _dummy.updateMatrix();
        cmpFast.setMatrixAt(i, _dummy.matrix);
      }
      cmpFast.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 14; i++) {
        const px = (((wireFlow * 0.32 + i / 14) % 1) - 0.5) * 5.4;
        _dummy.position.set(px, 0.72 + Math.sin(i * 1.7) * 0.11, Math.cos(i * 1.7) * 0.11);
        _dummy.scale.setScalar(0.85);
        _dummy.updateMatrix();
        cmpSlow.setMatrixAt(i, _dummy.matrix);
      }
      cmpSlow.instanceMatrix.needsUpdate = true;
    }

    if (now - lastHudDraw > 65) {
      lastHudDraw = now;
      panelTex.draw(targetU, targetR, smoothI, switchClosed, shortAlert);
      amDial.draw(smoothI);
      vmDial.draw(smoothU);
      wirePlaque.draw(mInfo.label, mInfo.rho, wLen, wArea, wR, isCompare);
    }

    // =======================================================================
    // 3. CAMERA SHOTS (steady, clear framing for every concept & overlay!)
    // =======================================================================
    let label = 'СТЕНД · ЗАКОН ОМА I = U / R';
    let fov = 45;
    let shake = 0;

    if (isWireVariant) {
      if (isCompare) {
        _tmpPos.set(14 + 1.8, 2.35, 6.2);
        _tmpTarget.set(14 + 0.0, 1.05, 0.15);
        label = 'СРАВНЕНИЕ КАБЕЛЕЙ · S и l';
      } else {
        const yaw = v === 'wire_section' ? 0.52 + (t - 0.5) * 0.35 : 0.65;
        const dist = v === 'wire_long' ? 6.2 : 4.85;
        _tmpPos.set(14 + Math.sin(yaw) * dist, 2.25, Math.cos(yaw) * dist);
        _tmpTarget.set(14 + 0.2, 0.95, 0.25);
        label = `СЕЧЕНИЕ КАБЕЛЯ · ${mInfo.label} · R = ${wR.toFixed(2)} Ом`;
      }
      fov = 44;
    } else if (v === 'switch_open' || v === 'switch_close') {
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
      _tmpPos.set(1.55 + (t - 0.5) * 0.5, 2.25, 2.95);
      _tmpTarget.set(1.95, 0.62, -0.65);
      fov = 44;
      label = `РЕОСТАТ · R = ${targetR.toFixed(1)} Ом`;
    } else if (v === 'bulb' || v === 'bulb_dim' || v === 'bulb_bright') {
      _tmpPos.set(-0.35 + (t - 0.5) * 0.4, 1.48, 3.25);
      _tmpTarget.set(-0.15, 0.68, 1.15);
      fov = 40;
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
    } else if (v === 'triangle') {
      // Shift circuit right so the Ohm's Triangle sits cleanly on the left!
      _tmpPos.set(-2.1, 3.45, 7.0);
      _tmpTarget.set(-1.15, 0.45, 0.15);
      fov = 46;
      label = 'ТРЕУГОЛЬНИК ОМА · НАГЛЯДНО';
    } else if (v === 'board') {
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
    wirePlaque.tex.dispose();
    glowTex.dispose();
    vLeadGeoA.dispose();
    vLeadGeoB.dispose();
    beadGeo.dispose();
    coilGeo.dispose();
    ionGeo.dispose();
    eGeo.dispose();
  };

  return { update, dispose };
}
