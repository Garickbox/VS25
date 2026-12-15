import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Action, Scene3dConfig, Scene3dObject } from './schema';
import { prefersReducedMotion } from './clock';
import type { EaseKind } from './executor';

// Reusable module-scope math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

interface Animated3dEntry {
  node: THREE.Object3D;
  spec: Scene3dObject;
  customUpdate?: (elapsedSec: number, dt: number) => void;
  mixer?: THREE.AnimationMixer | null;
}

/** Pure fit for externally loaded glTF models: scale so bounding-sphere diameter == 2*targetR, return model center to negate. */
export function gltfFit(box: THREE.Box3, targetR: number): { scale: number; center: THREE.Vector3 } {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const d = size.length();
  return { scale: d > 1e-6 ? (2 * targetR) / d : 1, center };
}

interface PropTween {
  node: THREE.Object3D;
  startedAt: number;
  durationMs: number;
  fromPos: THREE.Vector3;
  toPos?: THREE.Vector3;
  fromRot: THREE.Euler;
  toRot?: THREE.Euler;
  fromScale: THREE.Vector3;
  toScale?: THREE.Vector3;
  spin?: [number, number, number];
}

interface CameraTween {
  active: boolean;
  startedAt: number;
  durationMs: number;
  ease: EaseKind;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromLook: THREE.Vector3;
  toLook: THREE.Vector3;
  fromFov: number;
  toFov: number;
}

let cachedSoftwareGl: boolean | null = null;
function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

function easeCubic(t: number, kind: EaseKind): number {
  const c = Math.max(0, Math.min(1, t));
  if (kind === 'linear') return c;
  if (kind === 'easeInCubic') return c * c * c;
  if (kind === 'easeOutCubic') return 1 - Math.pow(1 - c, 3);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function makeStripeTexture(
  colors: string[],
  maxAnisotropy: number,
  noise = 0.08,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  colors.forEach((hex, idx) => {
    grad.addColorStop(idx / Math.max(1, colors.length - 1), hex);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * canvas.height;
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * noise})`;
    ctx.fillRect(0, y, canvas.width, 2 + Math.random() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeRadialGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#060c22';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 16; i++) {
    const p = (i / 16) * 512;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
  ctx.lineWidth = 2;
  for (let r = 40; r <= 240; r += 40) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeLabelSprite(text: string, maxAnisotropy: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(5, 8, 24, 0.78)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") { ctx.roundRect(16, 16, 480, 96, 18); } else { ctx.rect(16, 16, 480, 96); }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64, 440);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}

export class ThreeStageController {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private isSoftwareGl: boolean;
  private objects = new Map<string, Animated3dEntry>();
  private propTweens = new Map<string, PropTween>();
  private baseCameraPos = new THREE.Vector3(0, 2.6, 8.5);
  private baseCameraLook = new THREE.Vector3(0, 0, 0);
  private baseFov = 48;
  private camTween: CameraTween;
  private userInteracting = false;
  private paused = false;
  private active = false;
  private contextLost = false;
  private virtualElapsedMs = 0;
  private lastPerf = 0;
  private frameId = 0;
  private disposed = false;
  private envTex: THREE.Texture | null = null;
  private gltfLoader = new GLTFLoader();
  private gltfGen = 0;
  private resizeObserver: ResizeObserver | null = null;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(private container: HTMLElement, config?: Scene3dConfig) {
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#040716");

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    } catch {
      this.envTex = null;
    }

    this.camera = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.1, 200);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseCameraLook);

    this.camTween = {
      active: false,
      startedAt: 0,
      durationMs: 0,
      ease: "easeInOutCubic",
      fromPos: this.baseCameraPos.clone(),
      toPos: this.baseCameraPos.clone(),
      fromLook: this.baseCameraLook.clone(),
      toLook: this.baseCameraLook.clone(),
      fromFov: this.baseFov,
      toFov: this.baseFov,
    };

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.baseCameraLook);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 35;
    this.controls.addEventListener("start", () => {
      this.userInteracting = true;
      this.camTween.active = false;
    });

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.handleResize();
      if (this.active && !this.disposed) {
        this.renderer.render(this.scene, this.camera);
        this.startLoop();
      }
    };
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLostBound);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestoredBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (config) {
      this.loadScene(config);
    }
  }

  public clearScene() {
    this.gltfGen++;
    this.objects.forEach((e) => { e.mixer?.stopAllAction(); e.mixer = null; });
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight) {
        // Shadow maps are GPU render targets that geometry/material disposal
        // does not touch — release them explicitly or every 3D slide leaks.
        if (obj.shadow) {
          obj.shadow.map?.dispose();
          obj.shadow.map = null;
        }
      }
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          for (const v of Object.values(m)) {
            if (v && typeof v === "object" && "isTexture" in v) {
              (v as THREE.Texture).dispose();
            }
          }
          m.dispose();
        });
      } else if (obj instanceof THREE.Sprite) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    });
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }
    this.objects.clear();
    this.propTweens.clear();
  }

  public loadScene(config?: Scene3dConfig) {
    if (this.disposed) return;
    this.stopLoop();
    this.clearScene();

    const cfg: Scene3dConfig = {
      clearColor: config?.clearColor ?? "#040716",
      fogColor: config?.fogColor ?? config?.clearColor ?? "#040716",
      fogDensity: config?.fogDensity ?? 0.022,
      starfieldCount: config?.starfieldCount ?? 420,
      cameraPos: config?.cameraPos ?? [0, 2.6, 8.5],
      cameraLookAt: config?.cameraLookAt ?? [0, 0, 0],
      fov: config?.fov ?? 48,
      orbitControls: config?.orbitControls ?? true,
      objects: config?.objects ?? [],
    };

    this.virtualElapsedMs = 0;
    this.userInteracting = false;
    this.paused = false;
    this.renderer.toneMappingExposure = 1.15;
    this.scene.background = new THREE.Color(cfg.clearColor);
    this.scene.fog =
      cfg.fogDensity > 0
        ? new THREE.FogExp2(cfg.fogColor ?? cfg.clearColor, cfg.fogDensity)
        : null;

    // Guaranteed baseline ambient + 3-point warm/cool lighting rig
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0b1024, 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(6, 9, 7);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -10;
      key.shadow.camera.right = 10;
      key.shadow.camera.top = 10;
      key.shadow.camera.bottom = -10;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rim.position.set(-7, 4, -6);
    this.scene.add(rim);

    this.baseFov = cfg.fov;
    this.baseCameraPos.set(cfg.cameraPos[0], cfg.cameraPos[1], cfg.cameraPos[2]);
    this.baseCameraLook.set(cfg.cameraLookAt[0], cfg.cameraLookAt[1], cfg.cameraLookAt[2]);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.fov = this.baseFov;
    this.camera.aspect = w / h;
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseCameraLook);
    this.camera.updateProjectionMatrix();

    this.camTween = {
      active: false,
      startedAt: 0,
      durationMs: 0,
      ease: "easeInOutCubic",
      fromPos: this.baseCameraPos.clone(),
      toPos: this.baseCameraPos.clone(),
      fromLook: this.baseCameraLook.clone(),
      toLook: this.baseCameraLook.clone(),
      fromFov: this.baseFov,
      toFov: this.baseFov,
    };

    if (this.controls) {
      this.controls.enabled = cfg.orbitControls;
      this.controls.target.copy(this.baseCameraLook);
      this.controls.update();
    }

    if (cfg.starfieldCount > 0) {
      this.addStarfield(cfg.starfieldCount);
    }

    this.buildObjects(cfg.objects);

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        /* fallback safely */
      }
    }

    this.active = true;
    this.handleResize();
    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }
    requestAnimationFrame(() => {
      if (!this.disposed && this.active) {
        this.handleResize();
      }
    });
    this.startLoop();
  }

  public setActive(active: boolean) {
    if (this.disposed) return;
    if (!active) {
      this.active = false;
      this.stopLoop();
      this.clearScene();
      return;
    }
    this.active = true;
    this.handleResize();
    this.startLoop();
  }

  public setExposure(exposure: number) {
    this.renderer.toneMappingExposure = THREE.MathUtils.clamp(exposure, 0.25, 2.4);
  }

  public pulseFov(deltaFov: number, durationMs: number) {
    if (this.userInteracting || prefersReducedMotion()) return;
    const currentLook = this.controls ? this.controls.target : this.baseCameraLook;
    this.camTween.fromPos.copy(this.camera.position);
    this.camTween.toPos.copy(this.camera.position);
    this.camTween.fromLook.copy(currentLook);
    this.camTween.toLook.copy(currentLook);
    this.camTween.fromFov = THREE.MathUtils.clamp(this.baseFov + deltaFov, 25, 95);
    this.camTween.toFov = this.baseFov;
    this.camTween.startedAt = this.virtualElapsedMs;
    this.camTween.durationMs = Math.max(150, durationMs);
    this.camTween.ease = "easeOutCubic";
    this.camTween.active = true;
  }

  private stopLoop() {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.frameId = 0;
  }

  private startLoop() {
    if (this.frameId || this.disposed || !this.active) return;
    this.lastPerf = performance.now();
    this.tick();
  }

  private addStarfield(count: number) {
    const geo = new THREE.OctahedronGeometry(0.055, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const stars = new THREE.InstancedMesh(geo, mat, count);
    const palette = [0xffffff, 0xbae6fd, 0xfef08a, 0xddd6fe];

    for (let i = 0; i < count; i++) {
      const radius = 22 + Math.random() * 48;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      _dummy.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
      );
      _dummy.scale.setScalar(0.5 + Math.random() * 1.4);
      _dummy.updateMatrix();
      stars.setMatrixAt(i, _dummy.matrix);
      _col.setHex(palette[i % palette.length]);
      stars.setColorAt(i, _col);
    }
    stars.instanceMatrix.needsUpdate = true;
    if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
    stars.computeBoundingSphere();
    this.scene.add(stars);
  }

  private buildObjects(specs: Scene3dObject[]) {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // First pass: create every node
    specs.forEach((spec) => {
      const entry = this.createEntry(spec, maxAniso);
      entry.node.name = spec.id;
      entry.node.position.set(spec.position[0], spec.position[1], spec.position[2]);
      entry.node.rotation.set(
        THREE.MathUtils.degToRad(spec.rotation[0]),
        THREE.MathUtils.degToRad(spec.rotation[1]),
        THREE.MathUtils.degToRad(spec.rotation[2]),
      );
      if (typeof spec.scale === 'number') {
        entry.node.scale.setScalar(spec.scale);
      } else {
        entry.node.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
      }
      if (spec.label) {
        const sprite = makeLabelSprite(spec.label, maxAniso);
        const yOff = spec.kind === 'dna' ? 3.25 : spec.kind === 'prism' ? 2.05 : (spec.radius || 1) + 0.95;
        sprite.position.set(0, yOff, 0);
        entry.node.add(sprite);
      }
      this.objects.set(spec.id, entry);
    });

    // Second pass: parent hierarchy
    specs.forEach((spec) => {
      const entry = this.objects.get(spec.id);
      if (!entry) return;
      if (spec.parentId && this.objects.has(spec.parentId)) {
        this.objects.get(spec.parentId)!.node.add(entry.node);
      } else {
        this.scene.add(entry.node);
      }
    });
  }

  private createEntry(spec: Scene3dObject, maxAniso: number): Animated3dEntry {
    // Composite multi-part procedural archetypes
    switch (spec.kind) {
      case 'blackhole':
        return this.createBlackHole(spec, maxAniso);
      case 'atom':
        return this.createAtom(spec);
      case 'planetSystem':
        return this.createPlanetSystem(spec, maxAniso);
      case 'gravityWell':
        return this.createGravityWell(spec, maxAniso);
      case 'dna':
        return this.createDna(spec);
      case 'prism':
        return this.createPrism(spec);
      case 'pendulum':
        return this.createPendulum(spec);
      case 'group':
        return { node: new THREE.Group(), spec };
      case 'gltf':
        return this.createGltf(spec);
      case 'particles':
        return this.createParticles(spec);
      default:
        return this.createPrimitive(spec);
    }
  }

  private disposeSubtree(root: THREE.Object3D) {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          for (const v of Object.values(m)) {
            if (v && typeof v === 'object' && 'isTexture' in v) (v as THREE.Texture).dispose();
          }
          m.dispose();
        });
      }
    });
  }

  private createGltf(spec: Scene3dObject): Animated3dEntry {
    const node = new THREE.Group();
    node.name = spec.id;
    const entry: Animated3dEntry = { node, spec, mixer: null };
    if (!spec.url) {
      console.warn('[threeStage] gltf object without url:', spec.id);
      return entry;
    }
    const gen = this.gltfGen;
    const isStale = () => this.disposed || gen !== this.gltfGen || this.objects.get(spec.id) !== entry;
    this.gltfLoader.loadAsync(spec.url).then((gltf) => {
      if (isStale()) {
        this.disposeSubtree(gltf.scene);
        return;
      }
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      if (box.isEmpty()) {
        console.warn('[threeStage] gltf model empty:', spec.id, spec.url);
        return;
      }
      const fit = gltfFit(box, spec.radius || 1);
      const holder = new THREE.Group();
      holder.scale.setScalar(fit.scale);
      gltf.scene.position.copy(fit.center.clone().multiplyScalar(-1));
      gltf.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = !this.isSoftwareGl;
          o.receiveShadow = !this.isSoftwareGl;
        }
      });
      holder.add(gltf.scene);
      node.add(holder);
      if (spec.anim !== 'none' && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(gltf.scene);
        gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
        entry.mixer = mixer;
      }
    }).catch((err) => {
      if (!isStale()) console.warn('[threeStage] gltf load failed:', spec.id, spec.url, err);
    });
    return entry;
  }

  private createPrimitive(spec: Scene3dObject): Animated3dEntry {
    let geo: THREE.BufferGeometry;
    switch (spec.kind) {
      case 'sphere':
        geo = new THREE.SphereGeometry(spec.radius, 36, 24);
        break;
      case 'box':
        geo = new THREE.BoxGeometry(spec.width, spec.height, spec.depth);
        break;
      case 'cylinder':
        geo = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.height, 32);
        break;
      case 'cone':
        geo = new THREE.ConeGeometry(spec.radius, spec.height, 32);
        break;
      case 'torus':
        geo = new THREE.TorusGeometry(spec.radius, spec.tubeRadius, 20, 72);
        break;
      case 'torusKnot':
        geo = new THREE.TorusKnotGeometry(spec.radius, spec.tubeRadius, 110, 18);
        break;
      case 'ring':
        geo = new THREE.RingGeometry(spec.radius * 0.55, spec.radius, 48);
        break;
      case 'plane':
        geo = new THREE.PlaneGeometry(spec.width, spec.height, 24, 24);
        break;
      case 'icosahedron':
        geo = new THREE.IcosahedronGeometry(spec.radius, 1);
        break;
      case 'octahedron':
        geo = new THREE.OctahedronGeometry(spec.radius, 0);
        break;
      case 'tube': {
        const pts = (spec.points && spec.points.length >= 2
          ? spec.points
          : [
              [-2, 0, 0],
              [0, 1.2, 0],
              [2, 0, 0],
            ]
        ).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        const curve = new THREE.CatmullRomCurve3(pts);
        geo = new THREE.TubeGeometry(curve, 64, spec.tubeRadius, 12, false);
        break;
      }
      default:
        geo = new THREE.SphereGeometry(spec.radius, 24, 16);
    }

    const usePhysical = spec.clearcoat > 0 || spec.transmission > 0;
    const mat = usePhysical
      ? new THREE.MeshPhysicalMaterial({
          color: spec.color,
          emissive: spec.emissive ?? (spec.transmission > 0 ? spec.color : '#000000'),
          emissiveIntensity: spec.emissive ? spec.emissiveIntensity : spec.transmission > 0 ? 0.24 : 0,
          roughness: Math.min(spec.roughness, spec.transmission > 0 ? 0.08 : spec.roughness),
          metalness: spec.metalness,
          clearcoat: Math.max(spec.clearcoat, spec.transmission > 0 ? 1.0 : 0),
          clearcoatRoughness: 0.06,
          transparent: spec.opacity < 1 || spec.transmission > 0,
          opacity: spec.transmission > 0 ? Math.min(spec.opacity, 0.56) : spec.opacity,
          wireframe: spec.wireframe,
          side: spec.kind === 'ring' || spec.kind === 'plane' || spec.transmission > 0 ? THREE.DoubleSide : THREE.FrontSide,
        })
      : new THREE.MeshStandardMaterial({
          color: spec.color,
          emissive: spec.emissive ?? '#000000',
          emissiveIntensity: spec.emissive ? spec.emissiveIntensity : 0,
          roughness: spec.roughness,
          metalness: spec.metalness,
          transparent: spec.opacity < 1,
          opacity: spec.opacity,
          wireframe: spec.wireframe,
          side: spec.kind === 'ring' || spec.kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
        });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = !this.isSoftwareGl;
    return { node: mesh, spec };
  }

  private createParticles(spec: Scene3dObject): Animated3dEntry {
    const count = Math.max(20, Math.min(800, spec.count));
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 * 4;
      const r = spec.radius * (0.35 + Math.random() * 0.85);
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (Math.random() - 0.5) * spec.height * 0.5;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: spec.color,
      size: 0.08,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    return { node: points, spec };
  }

  // Composite 1: Black Hole + Accretion Disk + Photon Ring + Jets + Swirling Matter
  private createBlackHole(spec: Scene3dObject, maxAniso: number): Animated3dEntry {
    const group = new THREE.Group();

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 48, 36),
      new THREE.MeshBasicMaterial({ color: 0x000000 }),
    );
    group.add(horizon);

    const photonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.24, 0.045, 16, 96),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfbbf24,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );
    group.add(photonRing);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.36, 0.09, 16, 96),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    group.add(halo);

    const diskTex = makeStripeTexture(['#fff7ed', '#fbbf24', '#f97316', '#dc2626', '#450a0a'], maxAniso, 0.14);
    const diskInner = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 2.9, 96),
      new THREE.MeshStandardMaterial({
        map: diskTex,
        emissive: 0xf59e0b,
        emissiveMap: diskTex,
        emissiveIntensity: 1.5,
        roughness: 0.4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      }),
    );
    diskInner.rotation.x = Math.PI * 0.42;
    group.add(diskInner);

    const diskOuter = new THREE.Mesh(
      new THREE.RingGeometry(2.65, 4.4, 96),
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0x991b1b,
        emissiveIntensity: 0.9,
        roughness: 0.75,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    );
    diskOuter.rotation.x = Math.PI * 0.42;
    group.add(diskOuter);

    // Polar relativistic jets
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const jetTop = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.2, 24, 1, true), jetMat);
    jetTop.position.y = 2.8;
    jetTop.rotation.x = Math.PI;
    group.add(jetTop);

    const jetBot = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.2, 24, 1, true), jetMat);
    jetBot.position.y = -2.8;
    group.add(jetBot);

    // Instanced swirling embers
    const emberCount = 160;
    const embers = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      emberCount,
    );
    const radii: number[] = [];
    const angles: number[] = [];
    const speeds: number[] = [];
    for (let i = 0; i < emberCount; i++) {
      radii.push(1.55 + Math.random() * 2.7);
      angles.push(Math.random() * Math.PI * 2);
      speeds.push(0.4 + (3.5 / radii[i]) * 0.8);
    }
    embers.frustumCulled = false;
    diskInner.add(embers);

    const glowLight = new THREE.PointLight(0xf97316, 4.5, 20);
    group.add(glowLight);

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        diskInner.rotation.z = elapsedSec * 0.85;
        diskOuter.rotation.z = -elapsedSec * 0.35;
        photonRing.rotation.y = elapsedSec * 0.35;
        for (let i = 0; i < emberCount; i++) {
          const a = angles[i] + elapsedSec * speeds[i];
          const r = radii[i];
          _dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, Math.sin(a * 3) * 0.08);
          _dummy.scale.setScalar(0.6 + 0.5 * Math.sin(elapsedSec * 3 + i));
          _dummy.updateMatrix();
          embers.setMatrixAt(i, _dummy.matrix);
        }
        embers.instanceMatrix.needsUpdate = true;
      },
    };
  }

  // Composite 2: Bohr-Rutherford Quantum Atom
  private createAtom(spec: Scene3dObject): Animated3dEntry {
    const group = new THREE.Group();
    const nucleus = new THREE.Group();

    const protonMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.3,
    });
    const neutronMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.5,
      roughness: 0.55,
      metalness: 0.15,
    });

    const offsets: [number, number, number][] = [
      [0.24, 0.18, 0.12],
      [-0.22, 0.2, -0.1],
      [0.12, -0.22, -0.18],
      [-0.18, -0.16, 0.2],
      [0, 0.02, 0.28],
      [0, -0.05, -0.26],
    ];
    offsets.forEach((pos, idx) => {
      const nucleon = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 24, 18),
        idx % 2 === 0 ? protonMat : neutronMat,
      );
      nucleon.position.set(...pos);
      nucleus.add(nucleon);
    });
    group.add(nucleus);

    const orbits: { ring: THREE.Mesh; electrons: THREE.Mesh[]; radius: number; speed: number }[] = [];
    const tilts: [number, number, number][] = [
      [Math.PI / 3, 0.2, 0],
      [-Math.PI / 3, 0.5, Math.PI / 4],
      [Math.PI / 6, -0.6, -Math.PI / 5],
    ];
    const electronMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.6,
    });

    tilts.forEach((rot, idx) => {
      const r = 1.9 + idx * 0.65;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.025, 12, 96),
        new THREE.MeshBasicMaterial({
          color: idx === 1 ? 0xa78bfa : 0x22d3ee,
          transparent: true,
          opacity: 0.5,
        }),
      );
      ring.rotation.set(...rot);
      const electrons: THREE.Mesh[] = [];
      for (let e = 0; e < 2; e++) {
        const el = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), electronMat);
        ring.add(el);
        electrons.push(el);
      }
      group.add(ring);
      orbits.push({ ring, electrons, radius: r, speed: 2.2 - idx * 0.45 });
    });

    const coreLight = new THREE.PointLight(0x22d3ee, 3, 14);
    group.add(coreLight);

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        nucleus.rotation.y = elapsedSec * 0.7;
        nucleus.rotation.x = elapsedSec * 0.4;
        orbits.forEach((o, i) => {
          o.electrons.forEach((el, j) => {
            const a = elapsedSec * o.speed + j * Math.PI + i;
            el.position.set(Math.cos(a) * o.radius, Math.sin(a) * o.radius, 0);
          });
        });
      },
    };
  }

  // Composite 3: Volumetric 3D Solar System + Inclined Orbits + Asteroid Belt
  private createPlanetSystem(spec: Scene3dObject, maxAniso: number): Animated3dEntry {
    const group = new THREE.Group();

    const sunTex = makeStripeTexture(['#fef08a', '#fbbf24', '#f97316', '#fbbf24'], maxAniso, 0.16);
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(1.12, 36, 28),
      new THREE.MeshStandardMaterial({
        map: sunTex,
        emissive: 0xf59e0b,
        emissiveMap: sunTex,
        emissiveIntensity: 1.8,
        roughness: 0.3,
      }),
    );
    group.add(sun);

    const coronaInner = new THREE.Mesh(
      new THREE.SphereGeometry(1.34, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const coronaOuter = new THREE.Mesh(
      new THREE.SphereGeometry(1.72, 28, 20),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    group.add(coronaInner, coronaOuter);

    const sunLight = new THREE.PointLight(0xfde68a, 6.5, 32);
    group.add(sunLight);

    const earthTex = makeStripeTexture(['#1d4ed8', '#0284c7', '#15803d', '#0369a1', '#e0f2fe'], maxAniso, 0.12);
    const jupiterTex = makeStripeTexture(['#fde68a', '#d97706', '#9a3412', '#f59e0b', '#fef3c7'], maxAniso, 0.1);

    const planets: {
      pivot: THREE.Group;
      mesh: THREE.Object3D;
      moonPivot?: THREE.Group;
      speed: number;
    }[] = [];

    const specs = [
      { r: 2.05, size: 0.23, color: 0xf43f5e, orbitColor: 0xfb7185, speed: 1.25, tex: null, ring: false, moon: false, tiltX: 0.24, tiltZ: -0.18 },
      { r: 3.25, size: 0.35, color: 0x38bdf8, orbitColor: 0x38bdf8, speed: 0.8, tex: earthTex, ring: false, moon: true, tiltX: -0.14, tiltZ: 0.22 },
      { r: 4.85, size: 0.54, color: 0xfbbf24, orbitColor: 0xf59e0b, speed: 0.44, tex: jupiterTex, ring: true, moon: false, tiltX: 0.22, tiltZ: 0.15 },
    ];

    specs.forEach((p) => {
      const plane = new THREE.Group();
      plane.rotation.set(p.tiltX, 0, p.tiltZ);
      group.add(plane);

      const orbitLine = new THREE.Mesh(
        new THREE.TorusGeometry(p.r, 0.016, 10, 96),
        new THREE.MeshBasicMaterial({ color: p.orbitColor, transparent: true, opacity: 0.48 }),
      );
      orbitLine.rotation.x = Math.PI / 2;
      plane.add(orbitLine);

      const pivot = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(p.size, 28, 20),
        new THREE.MeshStandardMaterial({
          map: p.tex ?? undefined,
          color: p.tex ? 0xffffff : p.color,
          roughness: p.tex ? 0.5 : 0.35,
          metalness: 0.18,
        }),
      );
      body.position.x = p.r;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = !this.isSoftwareGl;

      if (p.ring) {
        const satRing = new THREE.Mesh(
          new THREE.RingGeometry(p.size * 1.35, p.size * 2.3, 48),
          new THREE.MeshStandardMaterial({
            color: 0xfde68a,
            roughness: 0.55,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.78,
          }),
        );
        satRing.rotation.set(Math.PI * 0.36, 0.2, 0);
        body.add(satRing);
      }

      let moonPivot: THREE.Group | undefined;
      if (p.moon) {
        const moonOrbit = new THREE.Mesh(
          new THREE.TorusGeometry(0.68, 0.008, 6, 40),
          new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.4 }),
        );
        moonOrbit.rotation.set(Math.PI / 2 + 0.35, 0, 0);
        body.add(moonOrbit);

        moonPivot = new THREE.Group();
        moonPivot.rotation.x = 0.35;
        const moon = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 14, 12),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 }),
        );
        moon.position.set(0.68, 0, 0);
        moonPivot.add(moon);
        body.add(moonPivot);
      }

      pivot.add(body);
      plane.add(pivot);
      planets.push({ pivot, mesh: body, moonPivot, speed: p.speed });
    });

    // Inclined 3D Asteroid belt
    const beltCount = 240;
    const belt = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.065, 0),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82, metalness: 0.25 }),
      beltCount,
    );
    for (let i = 0; i < beltCount; i++) {
      const a = (i / beltCount) * Math.PI * 2 + Math.random() * 0.25;
      const rad = 3.85 + Math.random() * 0.5;
      _dummy.position.set(Math.cos(a) * rad, (Math.random() - 0.5) * 0.42, Math.sin(a) * rad);
      _dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      _dummy.scale.setScalar(0.65 + Math.random() * 1.15);
      _dummy.updateMatrix();
      belt.setMatrixAt(i, _dummy.matrix);
    }
    belt.instanceMatrix.needsUpdate = true;
    belt.computeBoundingSphere();
    belt.rotation.set(0.14, 0, -0.1);
    group.add(belt);

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        sun.rotation.y = elapsedSec * 0.28;
        coronaInner.scale.setScalar(1 + 0.05 * Math.sin(elapsedSec * 2.4));
        coronaOuter.scale.setScalar(1 + 0.07 * Math.cos(elapsedSec * 1.8));
        belt.rotation.y = elapsedSec * 0.16;
        planets.forEach((p, idx) => {
          p.pivot.rotation.y = elapsedSec * p.speed + idx * 1.7;
          p.mesh.rotation.y = elapsedSec * 1.2;
          if (p.moonPivot) p.moonPivot.rotation.y = elapsedSec * 2.6;
        });
      },
    };
  }

  // Composite 4: Spacetime Gravity Well Funnel + Orbiting Mass
  private createGravityWell(spec: Scene3dObject, maxAniso: number): Animated3dEntry {
    const group = new THREE.Group();
    const gridGeo = new THREE.PlaneGeometry(10, 10, 48, 48);
    gridGeo.rotateX(-Math.PI / 2);
    const pos = gridGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const depth = -2.6 / (r * r * 0.32 + 0.65);
      pos.setY(i, depth);
    }
    gridGeo.computeVertexNormals();

    const gridTex = makeRadialGridTexture(maxAniso);
    const fabric = new THREE.Mesh(
      gridGeo,
      new THREE.MeshStandardMaterial({
        map: gridTex,
        emissive: 0x0e7490,
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.35,
        side: THREE.DoubleSide,
      }),
    );
    group.add(fabric);

    const starMass = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 32, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.3,
      }),
    );
    starMass.position.y = -0.35;
    group.add(starMass);

    const probePivot = new THREE.Group();
    const probe = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 24, 16),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.5,
      }),
    );
    probe.position.set(2.5, -0.55, 0);
    probePivot.add(probe);
    group.add(probePivot);

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        probePivot.rotation.y = elapsedSec * 1.15;
        starMass.rotation.y = elapsedSec * 0.4;
      },
    };
  }

  // Composite 5: Double Helix DNA
  private createDna(spec: Scene3dObject): Animated3dEntry {
    const group = new THREE.Group();
    const ptsA: THREE.Vector3[] = [];
    const ptsB: THREE.Vector3[] = [];
    const steps = 42;
    const height = 5.4;
    const radius = 1.05;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = (t - 0.5) * height;
      const a = t * Math.PI * 4;
      ptsA.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
      ptsB.push(new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius));
    }

    const strandA = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsA), 72, 0.09, 12, false),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.5,
      }),
    );
    const strandB = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsB), 72, 0.09, 12, false),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x6d28d9,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.5,
      }),
    );
    group.add(strandA, strandB);

    const rungColors = [0xf43f5e, 0xfbbf24, 0x34d399, 0x38bdf8];
    const rungGeo = new THREE.CylinderGeometry(0.045, 0.045, radius * 2, 10);
    for (let i = 2; i < steps - 1; i += 3) {
      const p1 = ptsA[i];
      const p2 = ptsB[i];
      const rung = new THREE.Mesh(
        rungGeo,
        new THREE.MeshStandardMaterial({
          color: rungColors[i % rungColors.length],
          emissive: rungColors[i % rungColors.length],
          emissiveIntensity: 0.45,
          roughness: 0.4,
          metalness: 0.2,
        }),
      );
      rung.position.copy(p1).add(p2).multiplyScalar(0.5);
      rung.quaternion.setFromUnitVectors(
        _v1.set(0, 1, 0),
        _v2.copy(p2).sub(p1).normalize(),
      );
      group.add(rung);
    }

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        group.rotation.y = elapsedSec * 0.65;
      },
    };
  }

  // Composite 6: Optical Glass Prism + Rainbow Dispersion Rays
  private createPrism(spec: Scene3dObject): Animated3dEntry {
    const group = new THREE.Group();
    const prism = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 2.1, 3, 1),
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.26,
        roughness: 0.06,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      }),
    );
    prism.rotation.y = Math.PI / 6;
    group.add(prism);

    const inRay = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.LineCurve3(new THREE.Vector3(-4.8, 0.55, 0), new THREE.Vector3(-0.65, 0.15, 0)),
        8,
        0.055,
        10,
      ),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      }),
    );
    group.add(inRay);

    const spectrum = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    spectrum.forEach((hex, idx) => {
      const spread = (idx - 2.5) * 0.38;
      const outRay = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.LineCurve3(
            new THREE.Vector3(0.55, 0.05 - idx * 0.06, 0),
            new THREE.Vector3(4.8, -0.55 - spread, 0),
          ),
          8,
          0.045,
          8,
        ),
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        }),
      );
      group.add(outRay);
    });

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        prism.rotation.y = Math.PI / 6 + Math.sin(elapsedSec * 0.7) * 0.12;
      },
    };
  }

  // Composite 7: Physical Pendulum Rig
  private createPendulum(spec: Scene3dObject): Animated3dEntry {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.8,
      roughness: 0.25,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 1.4), frameMat);
    base.position.y = -2.1;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 16), frameMat);
    postL.position.set(-1.3, 0, 0);
    const postR = postL.clone();
    postR.position.set(1.3, 0, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 16), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 2.05;
    group.add(base, postL, postR, bar);

    const pivot = new THREE.Group();
    pivot.position.y = 2.05;
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 3.1, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }),
    );
    rod.position.y = -1.55;
    const bob = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 28, 20),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
        metalness: 0.85,
        roughness: 0.18,
      }),
    );
    bob.position.y = -3.15;
    pivot.add(rod, bob);
    group.add(pivot);

    return {
      node: group,
      spec,
      customUpdate: (elapsedSec) => {
        pivot.rotation.z = Math.sin(elapsedSec * 2.1) * 0.52;
      },
    };
  }

  public applyCameraAction(action: Extract<Action, { type: 'camera' | 'scene3d_camera' }>) {
    const reduced = prefersReducedMotion();
    this.userInteracting = false;

    const currentLook = this.controls ? this.controls.target : this.baseCameraLook;
    this.camTween.fromPos.copy(this.camera.position);
    this.camTween.fromLook.copy(currentLook);
    this.camTween.fromFov = this.camera.fov;
    this.camTween.startedAt = this.virtualElapsedMs;
    this.camTween.durationMs = reduced ? 0 : action.durationMs;
    this.camTween.ease = action.ease;
    this.camTween.active = true;

    if (action.type === 'scene3d_camera') {
      if (action.position) this.camTween.toPos.set(action.position[0], action.position[1], action.position[2]);
      else this.camTween.toPos.copy(this.camera.position);
      if (action.lookAt) this.camTween.toLook.set(action.lookAt[0], action.lookAt[1], action.lookAt[2]);
      else this.camTween.toLook.copy(currentLook);
      this.camTween.toFov = action.fov ?? this.baseFov;
      return;
    }

    // Unified 2D/3D camera mapping: zoom scales radius around baseCameraLook,
    // panX/panY shift target in scene units (1/35 scale), rotate/pitch orbit smoothly
    const offset = _v1.copy(this.baseCameraPos).sub(this.baseCameraLook);
    const dist = offset.length() / Math.max(0.25, action.zoom);
    const baseAz = Math.atan2(offset.x, offset.z);
    const basePitch = Math.asin(THREE.MathUtils.clamp(offset.y / Math.max(0.01, offset.length()), -0.95, 0.95));

    const az = baseAz + THREE.MathUtils.degToRad(action.rotate);
    const pitch = THREE.MathUtils.clamp(
      basePitch + THREE.MathUtils.degToRad(action.pitch),
      -1.25,
      1.25,
    );

    const lookX = this.baseCameraLook.x + action.panX / 35;
    const lookY = this.baseCameraLook.y - action.panY / 35;
    const lookZ = this.baseCameraLook.z + action.panZ / 35;

    this.camTween.toLook.set(lookX, lookY, lookZ);
    this.camTween.toPos.set(
      lookX + dist * Math.cos(pitch) * Math.sin(az),
      lookY + dist * Math.sin(pitch),
      lookZ + dist * Math.cos(pitch) * Math.cos(az),
    );
    this.camTween.toFov = action.fov ?? this.baseFov;
  }

  public applyPropAction(action: Extract<Action, { type: 'scene3d_prop' }>) {
    const entry = this.objects.get(action.targetId);
    if (!entry) return;
    const reduced = prefersReducedMotion();

    if (action.visible !== undefined) entry.node.visible = action.visible;
    if (action.spin) entry.spec.spin = action.spin;

    if (action.color || action.emissive || action.emissiveIntensity !== undefined) {
      entry.node.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mat = child.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (action.color) mat.color.set(action.color);
            if (action.emissive) mat.emissive.set(action.emissive);
            if (action.emissiveIntensity !== undefined) {
              mat.emissiveIntensity = action.emissiveIntensity;
            }
          }
        }
      });
    }

    if (action.position || action.rotation || action.scale !== undefined) {
      const toScale =
        action.scale === undefined
          ? undefined
          : typeof action.scale === 'number'
            ? new THREE.Vector3(action.scale, action.scale, action.scale)
            : new THREE.Vector3(action.scale[0], action.scale[1], action.scale[2]);

      this.propTweens.set(action.targetId, {
        node: entry.node,
        startedAt: this.virtualElapsedMs,
        durationMs: reduced ? 0 : action.durationMs,
        fromPos: entry.node.position.clone(),
        toPos: action.position ? new THREE.Vector3(action.position[0], action.position[1], action.position[2]) : undefined,
        fromRot: entry.node.rotation.clone(),
        toRot: action.rotation
          ? new THREE.Euler(
              THREE.MathUtils.degToRad(action.rotation[0]),
              THREE.MathUtils.degToRad(action.rotation[1]),
              THREE.MathUtils.degToRad(action.rotation[2]),
            )
          : undefined,
        fromScale: entry.node.scale.clone(),
        toScale,
        spin: action.spin ? [action.spin[0], action.spin[1], action.spin[2]] : undefined,
      });
    }
  }

  public setPaused(p: boolean) {
    this.paused = p;
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  }

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = () => {
    if (this.disposed || !this.active || this.contextLost) {
      this.frameId = 0;
      return;
    }
    const nowPerf = performance.now();
    const rawDtSec = Math.min(0.1, (nowPerf - this.lastPerf) / 1000);
    this.lastPerf = nowPerf;
    const dtSec = this.paused ? 0 : rawDtSec;
    this.virtualElapsedMs += dtSec * 1000;
    const elapsedSec = this.virtualElapsedMs / 1000;

    // Update animated objects
    this.objects.forEach((entry) => {
      const { node, spec, customUpdate } = entry;
      if (customUpdate && !this.paused) {
        customUpdate(elapsedSec, dtSec);
      }
      if (entry.mixer && !this.paused && dtSec > 0) {
        entry.mixer.update(dtSec);
      }
      if (spec.spin && dtSec > 0) {
        node.rotation.x += THREE.MathUtils.degToRad(spec.spin[0]) * dtSec;
        node.rotation.y += THREE.MathUtils.degToRad(spec.spin[1]) * dtSec;
        node.rotation.z += THREE.MathUtils.degToRad(spec.spin[2]) * dtSec;
      }
      if (spec.orbit && !this.paused) {
        const ang =
          ((this.virtualElapsedMs / Math.max(100, spec.orbit.periodMs)) * Math.PI * 2 +
            spec.orbit.phase) %
          (Math.PI * 2);
        node.position.set(
          spec.orbit.center[0] + Math.cos(ang) * spec.orbit.rx,
          spec.orbit.center[1] + Math.sin(ang) * spec.orbit.ry,
          spec.orbit.center[2] + Math.sin(ang) * spec.orbit.rz,
        );
      }
      if (spec.pulse && !this.paused) {
        const phase =
          (Math.sin((this.virtualElapsedMs / Math.max(100, spec.pulse.periodMs)) * Math.PI * 2) + 1) /
          2;
        const s = THREE.MathUtils.lerp(spec.pulse.minScale, spec.pulse.maxScale, phase);
        node.scale.setScalar(s);
      }
    });

    // Update property tweens
    this.propTweens.forEach((tw, id) => {
      const t =
        tw.durationMs <= 0
          ? 1
          : Math.min(1, (this.virtualElapsedMs - tw.startedAt) / tw.durationMs);
      const k = easeCubic(t, 'easeInOutCubic');
      if (tw.toPos) tw.node.position.lerpVectors(tw.fromPos, tw.toPos, k);
      if (tw.toScale) tw.node.scale.lerpVectors(tw.fromScale, tw.toScale, k);
      if (tw.toRot) {
        tw.node.rotation.set(
          THREE.MathUtils.lerp(tw.fromRot.x, tw.toRot.x, k),
          THREE.MathUtils.lerp(tw.fromRot.y, tw.toRot.y, k),
          THREE.MathUtils.lerp(tw.fromRot.z, tw.toRot.z, k),
        );
      }
      if (t >= 1) this.propTweens.delete(id);
    });

    // Update scripted camera
    if (this.camTween.active && !this.userInteracting) {
      const t =
        this.camTween.durationMs <= 0
          ? 1
          : Math.min(1, (this.virtualElapsedMs - this.camTween.startedAt) / this.camTween.durationMs);
      const k = easeCubic(t, this.camTween.ease);
      this.camera.position.lerpVectors(this.camTween.fromPos, this.camTween.toPos, k);
      _v3.lerpVectors(this.camTween.fromLook, this.camTween.toLook, k);
      const nextFov = THREE.MathUtils.lerp(this.camTween.fromFov, this.camTween.toFov, k);
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      if (this.controls) {
        this.controls.target.copy(_v3);
      } else {
        this.camera.lookAt(_v3);
      }
      if (t >= 1) this.camTween.active = false;
    }

    this.controls?.update();
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  /**
   * Project a scene object's world position to normalized screen coords
   * (0..1 across the canvas). Returns null when the object is unknown or
   * behind the camera. Used to anchor 2D overlays (laser, callouts) to 3D
   * objects so they follow OrbitControls rotation.
   */
  public projectObject(id: string): { x: number; y: number } | null {
    const entry = this.objects.get(id);
    if (!entry) return null;
    const v = new THREE.Vector3();
    entry.node.getWorldPosition(v);
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLostBound);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestoredBound);
    this.controls?.dispose();
    this.clearScene();
    this.envTex?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
