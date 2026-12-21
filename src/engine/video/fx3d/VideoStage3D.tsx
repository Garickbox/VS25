import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Fx3dSceneId } from '../videoSchema';
import { createRocketScene, type FxSceneHandle } from './rocketScene';
import { createCollisionScene } from './collisionScene';
import { createFieldScene } from './fieldScene';

interface VideoStage3DProps {
  sceneId: Fx3dSceneId;
  phaseRef: React.MutableRefObject<number>;
  variantRef: React.MutableRefObject<string>;
}

/**
 * Полноэкранная WebGL-сцена с кастомными GLSL-шейдерами и частицами.
 * Читает phaseRef напрямую на 60 fps (ноль лишних React-перерисовок во время перемотки).
 */
export function VideoStage3D({ sceneId, phaseRef, variantRef }: VideoStage3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneIdRef = useRef<Fx3dSceneId>(sceneId);
  const orbitRef = useRef({ yaw: 0, pitch: 0, dragging: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    sceneIdRef.current = sceneId;
  }, [sceneId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040714);
    scene.fog = new THREE.FogExp2(0x040714, 0.022);

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 140);

    // Студийно-космический свет
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.95));
    const key = new THREE.DirectionalLight(0xfff7ed, 2.1);
    key.position.set(12, 18, 10);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rim.position.set(-14, 9, -12);
    scene.add(rim);

    const handles: Record<Fx3dSceneId, FxSceneHandle> = {
      collision: createCollisionScene(),
      field: createFieldScene(),
      rocket: createRocketScene(),
    };
    Object.values(handles).forEach((h) => {
      h.group.visible = false;
      scene.add(h.group);
    });

    const resize = () => {
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const onDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      orbitRef.current.yaw -= (e.clientX - orbitRef.current.lastX) * 0.006;
      orbitRef.current.pitch += (e.clientY - orbitRef.current.lastY) * 0.005;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const onUp = () => { orbitRef.current.dragging = false; };
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const activeId = sceneIdRef.current;
      const tSec = (performance.now() - t0) / 1000;
      (Object.keys(handles) as Fx3dSceneId[]).forEach((k) => {
        handles[k].group.visible = k === activeId;
      });
      handles[activeId].update(
        phaseRef.current,
        tSec,
        variantRef.current,
        camera,
        orbitRef.current.yaw,
        orbitRef.current.pitch,
      );
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      Object.values(handles).forEach((h) => h.dispose());
      renderer.dispose();
      if (dom.parentNode === host) host.removeChild(dom);
    };
  }, [phaseRef, variantRef]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0, cursor: 'grab', touchAction: 'none' }} />;
}
