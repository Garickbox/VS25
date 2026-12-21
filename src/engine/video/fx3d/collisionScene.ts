import * as THREE from 'three';
import type { FxSceneHandle } from './rocketScene';

const RING_VERT = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const RING_FRAG = `
  varying vec2 vUv;
  uniform float uProgress;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float radius = uProgress;
    float ring = smoothstep(radius - 0.12, radius, d) * (1.0 - smoothstep(radius, radius + 0.08, d));
    float alpha = ring * (1.0 - uProgress);
    gl_FragColor = vec4(vec3(0.22, 0.85, 1.0) * 1.6, alpha);
  }
`;

function buildCart(colorHex: number, radius: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 2.0, 0.72, radius * 1.4),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.45 }),
  );
  body.position.y = 0.76;
  g.add(body);
  const bumper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, radius * 1.35, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.85 }),
  );
  bumper.rotation.x = Math.PI / 2;
  bumper.position.set(radius, 0.76, 0);
  g.add(bumper);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.2 });
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 18);
  [[-0.55, 0.6], [0.55, 0.6], [-0.55, -0.6], [0.55, -0.6]].forEach(([x, z]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(x * (radius / 0.85), 0.28, z * (radius / 0.85));
    g.add(w);
  });
  return g;
}

/** 3D-арена столкновений с векторами импульсов, ударной волной GLSL и искрами (чистая функция от t). */
export function createCollisionScene(): FxSceneHandle {
  const group = new THREE.Group();

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 22),
    new THREE.MeshStandardMaterial({ color: 0x0b1224, roughness: 0.88, metalness: 0.12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 });
  [-0.95, 0.95].forEach((z) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(28, 0.12, 0.14), railMat);
    rail.position.set(0, 0.06, z);
    group.add(rail);
  });
  const grid = new THREE.GridHelper(32, 24, 0x1e3a5f, 0x111c33);
  grid.position.y = 0.02;
  group.add(grid);

  const cartA = buildCart(0x0ea5e9, 0.9);
  const cartB = buildCart(0xf59e0b, 1.15);
  cartB.rotation.y = Math.PI;
  group.add(cartA, cartB);

  const arrowA = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1.65, 0), 2.5, 0x38bdf8, 0.5, 0.32);
  const arrowB = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1.65, 0), 2.0, 0xfbbf24, 0.5, 0.32);
  group.add(arrowA, arrowB);

  // Ударная волна (GLSL-кольцо)
  const ringUniforms = { uProgress: { value: 0 } };
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.ShaderMaterial({ uniforms: ringUniforms, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  ring.position.set(0, 0.9, 0);
  ring.rotation.y = 0;
  group.add(ring);

  // Искры удара (детерминированные)
  const SPARKS = 90;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.22, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparks);

  const update = (phase: number, _timeSec: number, variant: string, camera: THREE.PerspectiveCamera, orbitYaw: number, orbitPitch: number) => {
    const p = Math.max(0, Math.min(1, phase));
    const inelastic = variant === 'inelastic';
    const impact = 0.5;
    let xA: number, xB: number, vA: number, vB: number;
    if (p < impact) {
      const k = p / impact;
      xA = -7.2 + k * 5.95;
      xB = inelastic ? 2.2 - k * 0.95 : 6.4 - k * 5.15;
      vA = 3.2; vB = inelastic ? 0 : -2.2;
    } else {
      const k = (p - impact) / (1 - impact);
      if (inelastic) {
        xA = -1.25 + k * 3.8;
        xB = 1.25 + k * 3.8;
        vA = 1.6; vB = 1.6;
      } else {
        xA = -1.25 - k * 4.8;
        xB = 1.25 + k * 5.4;
        vA = -2.0; vB = 3.0;
      }
    }
    cartA.position.set(xA, 0.12, 0);
    cartB.position.set(xB, 0.12, 0);

    arrowA.position.set(xA, 1.75, 0);
    arrowA.setDirection(new THREE.Vector3(vA >= 0 ? 1 : -1, 0, 0));
    arrowA.setLength(Math.max(0.45, Math.abs(vA) * 0.95), 0.45, 0.28);

    arrowB.visible = Math.abs(vB) > 0.05;
    arrowB.position.set(xB, 1.75, 0);
    arrowB.setDirection(new THREE.Vector3(vB >= 0 ? 1 : -1, 0, 0));
    arrowB.setLength(Math.max(0.45, Math.abs(vB) * 0.95), 0.45, 0.28);

    // Эффект столкновения (работает точно в обе стороны при перемотке!)
    const hitAge = (p - impact) * 3.2;
    const showHit = hitAge > 0 && hitAge < 1;
    ring.visible = showHit;
    ringUniforms.uProgress.value = showHit ? hitAge : 0;

    sparkMat.opacity = showHit ? 1 - hitAge : 0;
    const attr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const a = i * 2.39996;
      const el = ((i % 9) / 9) * 1.1;
      const r = showHit ? hitAge * (2.5 + (i % 5) * 0.65) : 0;
      attr.setXYZ(i, Math.cos(a) * r, 0.85 + Math.sin(el) * r - hitAge * hitAge * 1.6, Math.sin(a) * r);
    }
    attr.needsUpdate = true;

    // Slow-mo пролёт камеры через точку удара
    const autoYaw = -0.35 + p * 0.85;
    const dist = 12.2 - Math.exp(-Math.pow((p - impact) * 5, 2)) * 2.8;
    const yaw = autoYaw + orbitYaw;
    const pitch = Math.max(0.08, Math.min(0.95, 0.36 + orbitPitch));
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + 1.0, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt((xA + xB) * 0.35, 1.0, 0);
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
