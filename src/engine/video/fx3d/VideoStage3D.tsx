import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { VideoAsset } from '../videoSchema';
import { resolveModelSource } from '../../../services/assetCatalogService';
import { attachCameraRig, type CameraHudState, type CameraRigHandle } from './cameraRig';
import { buildGlbScene } from './glbScene';

interface VideoStage3DProps {
  asset?: VideoAsset | null;
  phaseRef: React.MutableRefObject<number>;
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

/**
 * Единственная 3D-сцена VS25 — внешняя GLB-модель (облачная или локальный кэш).
 * Встроенных сцен и вшитых моделей нет: всё приходит из lesson.assets[].
 * Профиль Zero-Glare: без Bloom, exposure 0.90, environmentIntensity 0.34.
 */
export function VideoStage3D({ asset, phaseRef, cameraHandleRef, onHudState }: VideoStage3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const assetRef = useRef<VideoAsset | null | undefined>(asset);
  const onHudRef = useRef(onHudState);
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
    renderer.toneMappingExposure = 0.90;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, w / h, 0.12, 220);
    scene.environmentIntensity = 0.34;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Контракт APK: разрешение модели идёт через resolveModelSource (кэш → URL урока → индекс).
    const resolveUrl = (id: string, fallbackUrl?: string) =>
      resolveModelSource(id, fallbackUrl).then((s) => s?.url ?? fallbackUrl ?? null);
    void resolveUrl;

    const rig = attachCameraRig(renderer.domElement);
    if (cameraHandleRef) cameraHandleRef.current = rig.handle;

    let activeAssetId = assetRef.current?.id ?? '';
    let current = buildGlbScene(scene, assetRef.current ?? null);

    const resize = () => {
      const nw = Math.max(1, host.clientWidth || window.innerWidth);
      const nh = Math.max(1, host.clientHeight || window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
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
      if (nextAssetId !== activeAssetId) {
        current.dispose();
        activeAssetId = nextAssetId;
        current = buildGlbScene(scene, assetRef.current ?? null);
      }

      const shot = current.update(phaseRef.current, '');
      rig.applyShot(camera, shot, dt, phaseRef.current);
      renderer.render(scene, camera);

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
      renderer.dispose();
    };
  }, [phaseRef, cameraHandleRef]);

  return (
    <div
      ref={hostRef}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden', zIndex: 0 }}
    />
  );
}
