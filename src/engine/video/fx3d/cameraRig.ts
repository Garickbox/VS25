import * as THREE from 'three';

export type CameraMode = 'auto' | 'free';

export interface ShotSpec {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  label: string;
  shake: number;
  flash: number;
  flashColor: string;
}

export interface CameraHudState {
  shotLabel: string;
  cameraMode: CameraMode;
  zoomPct: number;
  fxFlash: number;
  fxFlashColor: string;
}

export interface CameraRigHandle {
  zoomBy: (factor: number) => void;
  reset: () => void;
  setMode: (mode: CameraMode) => void;
  getMode: () => CameraMode;
}

const _offset = new THREE.Vector3();
const _sph = new THREE.Spherical();
const _shakeVec = new THREE.Vector3();

/**
 * Единый риг кинокамеры VS25:
 * - Pinch-to-zoom (2 пальца), колесо мыши, перетаскивание орбиты, двойной тап (сброс)
 * - Режимы: «Авто» (режиссёрские планы + ручное отдаление/поворот в любой момент) и «Свободная»
 * - Диапазон дистанции: можно далеко отдалить сцену (0.34×–2.6×) и осмотреть всю ракету!
 */
export function attachCameraRig(el: HTMLElement, onInteraction?: () => void) {
  let mode: CameraMode = 'auto';
  let userYaw = 0;
  let userPitch = 0;
  let userZoom = 1; // 1 = норма, <1 = ближе, >1 = ДАЛЬШЕ (отдалить!)
  let targetYaw = 0;
  let targetPitch = 0;
  let targetZoom = 1;
  let freeYaw = 0.42;
  let freePitch = 1.24;
  let freeDist = 26;
  let lastTapMs = 0;

  const pointers = new Map<number, { x: number; y: number }>();
  let lastPinchDist = 0;

  const clampPitch = (p: number) => Math.max(0.22, Math.min(Math.PI * 0.495, p));
  const clampZoom = (z: number) => Math.max(0.38, Math.min(3.4, z));

  const onPointerDown = (e: PointerEvent) => {
    const now = performance.now();
    if (pointers.size === 0 && now - lastTapMs < 290) {
      targetYaw = 0;
      targetPitch = 0;
      targetZoom = 1;
      mode = 'auto';
      onInteraction?.();
    }
    if (pointers.size === 0) lastTapMs = now;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 4 && dist > 4) {
        const scale = lastPinchDist / dist;
        targetZoom = clampZoom(targetZoom * scale);
        freeDist = Math.max(1.6, Math.min(92, freeDist * scale));
      }
      lastPinchDist = dist;
      onInteraction?.();
      return;
    }

    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
    if (mode === 'free') {
      freeYaw -= dx * 0.0075;
      freePitch = clampPitch(freePitch - dy * 0.006);
    } else {
      targetYaw -= dx * 0.007;
      targetPitch = Math.max(-0.55, Math.min(0.55, targetPitch - dy * 0.005));
    }
    onInteraction?.();
  };

  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    targetZoom = clampZoom(targetZoom * factor);
    freeDist = Math.max(1.6, Math.min(92, freeDist * factor));
    onInteraction?.();
  };

  el.style.touchAction = 'none';
  el.style.cursor = 'grab';
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerUp);
  el.addEventListener('wheel', onWheel, { passive: false });

  const applyShot = (camera: THREE.PerspectiveCamera, shot: ShotSpec, dt: number, phase: number) => {
    const k = 1 - Math.exp(-8.5 * Math.max(0.001, Math.min(0.1, dt)));
    userYaw += (targetYaw - userYaw) * k;
    userPitch += (targetPitch - userPitch) * k;
    userZoom += (targetZoom - userZoom) * k;

    if (mode === 'free') {
      _sph.set(freeDist, freePitch, freeYaw);
      camera.position.copy(shot.target).add(_offset.setFromSpherical(_sph));
      camera.fov += (50 - camera.fov) * k;
    } else {
      _offset.copy(shot.pos).sub(shot.target);
      _sph.setFromVector3(_offset);
      _sph.theta += userYaw;
      _sph.phi = clampPitch(_sph.phi + userPitch);
      _sph.radius = Math.max(1.4, Math.min(96, _sph.radius * userZoom));
      camera.position.copy(shot.target).add(_offset.setFromSpherical(_sph));
      freeYaw = _sph.theta;
      freePitch = _sph.phi;
      freeDist = _sph.radius;
      camera.fov += (shot.fov - camera.fov) * k;
    }

    // Детерминированная киношная тряска (синхронна с перемоткой!)
    if (shot.shake > 0.001) {
      const f = phase * 185;
      _shakeVec.set(
        Math.sin(f * 1.37) * Math.cos(f * 0.71),
        Math.cos(f * 1.93) * Math.sin(f * 0.89),
        Math.sin(f * 1.11),
      ).multiplyScalar(shot.shake);
      camera.position.add(_shakeVec);
    }

    camera.lookAt(shot.target);
    camera.updateProjectionMatrix();
  };

  const handle: CameraRigHandle = {
    zoomBy: (factor) => {
      // factor > 1 = отдалить, factor < 1 = приблизить
      targetZoom = clampZoom(targetZoom * factor);
      freeDist = Math.max(1.6, Math.min(92, freeDist * factor));
      onInteraction?.();
    },
    reset: () => {
      targetYaw = 0;
      targetPitch = 0;
      targetZoom = 1;
      mode = 'auto';
      onInteraction?.();
    },
    setMode: (next) => {
      mode = next;
      if (next === 'auto') {
        targetYaw = 0;
        targetPitch = 0;
      }
      onInteraction?.();
    },
    getMode: () => mode,
  };

  return {
    applyShot,
    handle,
    getZoomPct: () => Math.round((1 / Math.max(0.25, userZoom)) * 100),
    getMode: () => mode,
    dispose: () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('wheel', onWheel);
    },
  };
}
