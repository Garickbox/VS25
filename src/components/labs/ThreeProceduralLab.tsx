import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export function ThreeProceduralLab() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [thrust, setThrust] = useState(1.2);
  const thrustRef = useRef(thrust);
  thrustRef.current = thrust;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = 270;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1220');

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 1.5, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight('#94a3b8', 0.9));
    const keyLight = new THREE.DirectionalLight('#f8fafc', 1.8);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.9);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    // Procedural rocket
    const rocket = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 1.9, 24),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.35, roughness: 0.35 })
    );
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.8, 24),
      new THREE.MeshStandardMaterial({ color: '#0284c7', metalness: 0.25, roughness: 0.4 })
    );
    nose.position.y = 1.35;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 0.32, 20),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 })
    );
    nozzle.position.y = -1.1;

    rocket.add(body, nose, nozzle);
    for (let i = 0; i < 3; i += 1) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.6, 0.42),
        new THREE.MeshStandardMaterial({ color: '#0284c7', metalness: 0.2, roughness: 0.5 })
      );
      const angle = (i * Math.PI * 2) / 3;
      fin.position.set(Math.cos(angle) * 0.42, -0.72, Math.sin(angle) * 0.42);
      fin.rotation.y = -angle;
      rocket.add(fin);
    }

    // Momentum vector arrow
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0.95, -0.6, 0),
      1.6,
      0x34d399,
      0.32,
      0.18
    );
    rocket.add(arrow);
    rocket.rotation.z = -Math.PI / 5;
    scene.add(rocket);

    // Exhaust particles
    const count = 120;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 0.36;
      positions[i * 3 + 1] = -1.3 - Math.random() * 2.4;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.36;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({ color: '#fb923c', size: 0.09, transparent: true, opacity: 0.9 });
    const exhaust = new THREE.Points(pGeo, pMat);
    rocket.add(exhaust);

    // Starfield
    const starCount = 180;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      starPos[i * 3] = (Math.random() - 0.5) * 18;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 10;
      starPos[i * 3 + 2] = -3 - Math.random() * 8;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#cbd5e1', size: 0.05 })));

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = thrustRef.current;
      rocket.rotation.y += 0.004 * (0.6 + t * 0.4);
      arrow.setLength(0.9 + t * 0.65, 0.3, 0.16);
      const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i += 1) {
        let y = posAttr.getY(i) - 0.05 * t;
        if (y < -3.6) y = -1.28;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      renderer.dispose();
    };
  }, []);

  return (
    <div className="space-y-3">
      <div
        ref={mountRef}
        className="w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0b1220]"
      />
      <label className="block space-y-1 text-xs">
        <div className="flex justify-between font-medium">
          <span>Тяга двигателя (скорость истечения газов)</span>
          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {thrust.toFixed(1)}× (Δp растёт)
          </span>
        </div>
        <input
          type="range"
          min={0.5}
          max={2.4}
          step={0.1}
          value={thrust}
          onChange={(e) => setThrust(Number(e.target.value))}
          className="w-full accent-emerald-600"
        />
      </label>
    </div>
  );
}
