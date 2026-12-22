import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Fx3dSceneId, VideoAsset } from '../videoSchema';
import { attachCameraRig, type CameraHudState, type CameraRigHandle } from './cameraRig';
import { buildRocketScene } from './rocketScene';
import { buildCollisionScene } from './collisionScene';
import { buildFieldScene } from './fieldScene';
import { buildGlbScene } from './glbScene';

interface VideoStage3DProps {
  sceneId: Fx3dSceneId;
  asset?: VideoAsset | null;
  phaseRef: React.MutableRefObject<number>;
  variantRef: React.MutableRefObject<string>;
  cameraHandleRef?: React.MutableRefObject<CameraRigHandle | null>;
  onHudState?: (state: CameraHudState) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function VideoStage3D({ sceneId, asset, phaseRef, variantRef, cameraHandleRef, onHudState }: VideoStage3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneIdRef = useRef<Fx3dSceneId>(sceneId);
  const assetRef = useRef<VideoAsset | null | undefined>(asset);
  const onHudRef = useRef(onHudState);
  sceneIdRef.current = sceneId;
  assetRef.current = asset;
  onHudRef.current = onHudState;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    const w = Math.max(1, host.clientWidth || window.innerWidth);
    const h = Math.max(1, host.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, w / h, 0.25, 220);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const composer = !isSoftwareGl ? new EffectComposer(renderer) : null;
    let bloomPass: UnrealBloomPass | null = null;
    if (composer) {
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, w / 2), Math.max(1, h / 2)), 0.58, 0.5, 0.72);
      composer.addPass(bloomPass);
    }

    const rig = attachCameraRig(renderer.domElement);
    if (cameraHandleRef) cameraHandleRef.current = rig.handle;

    let activeId: Fx3dSceneId = sceneIdRef.current;
    let activeAssetId = assetRef.current?.id ?? '';
    const mountScene = (id: Fx3dSceneId, a?: VideoAsset | null) =>
      id === 'rocket' ? buildRocketScene(scene)
        : id === 'collision' ? buildCollisionScene(scene)
        : id === 'glb' ? buildGlbScene(scene, a)
        : buildFieldScene(scene);

    let current = mountScene(activeId, assetRef.current);

    const resize = () => {
      const nw = Math.max(1, host.clientWidth || window.innerWidth);
      const nh = Math.max(1, host.clientHeight || window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      composer?.setSize(nw, nh);
      bloomPass?.resolution.set(Math.max(1, nw / 2), Math.max(1, nh / 2));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    let lastTime = performance.now();
    let lastHudPush = 0;
    let alive = true;

    const afterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!alive) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) raf = window.setTimeout(poll, 6);
          else {
            if (sync) gl.deleteSync(sync);
            raf = window.setTimeout(cb, 80);
          }
        };
        raf = window.setTimeout(poll, 6);
      } catch {
        raf = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const nextAssetId = assetRef.current?.id ?? '';
      if (sceneIdRef.current !== activeId || (sceneIdRef.current === 'glb' && nextAssetId !== activeAssetId)) {
        current.dispose();
        activeId = sceneIdRef.current;
        activeAssetId = nextAssetId;
        current = mountScene(activeId, assetRef.current);
      }
      const shot = current.update(phaseRef.current, variantRef.current);
      rig.applyShot(camera, shot, dt, phaseRef.current);
      if (composer) composer.render();
      else renderer.render(scene, camera);
      if (now - lastHudPush > 90 && onHudRef.current) {
        lastHudPush = now;
        onHudRef.current({
          shotLabel: rig.getMode() === 'free' ? 'СВОБОДНАЯ КАМЕРА' : shot.label,
          cameraMode: rig.getMode(),
          zoomPct: rig.getZoomPct(),
          fxFlash: shot.flash,
          fxFlashColor: shot.flashColor,
        });
      }
      if (isSoftwareGl) afterDraw(tick);
      else raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(raf);
      ro.disconnect();
      rig.dispose();
      if (cameraHandleRef) cameraHandleRef.current = null;
      current.dispose();
      envTex.dispose();
      composer?.dispose();
      renderer.dispose();
    };
  }, [phaseRef, variantRef, cameraHandleRef]);

  return (
    <div
      ref={hostRef}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden', zIndex: 0 }}
    />
  );
}
