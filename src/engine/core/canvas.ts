import type { Action } from './schema';

type ParticlesAction = Extract<Action, { type: 'canvas_particles' }>;
type GlowAction = Extract<Action, { type: 'canvas_glow' }>;
type WaveAction = Extract<Action, { type: 'canvas_wave' }>;

interface Particle {
  offset: number;
  speed: number;
  size: number;
}
interface ActiveParticles {
  action: ParticlesAction;
  startedAt: number;
  seed: Particle[];
}
interface ActiveGlow {
  action: GlowAction;
  startedAt: number;
}
interface ActiveWave {
  action: WaveAction;
  startedAt: number;
}

export interface CanvasCameraTransform {
  zoom: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
}

export interface CanvasState {
  particles: ActiveParticles[];
  glows: ActiveGlow[];
  waves: ActiveWave[];
}

export function createCanvasState(): CanvasState {
  return { particles: [], glows: [], waves: [] };
}

export function addCanvasAction(state: CanvasState, action: Action, now: number): void {
  if (action.type === 'canvas_particles') {
    const seed: Particle[] = Array.from({ length: action.count }, (_, i) => ({
      offset: i / action.count + Math.random() * 0.08,
      speed: 0.7 + Math.random() * 0.6,
      size: action.size * (0.7 + Math.random() * 0.6),
    }));
    state.particles.push({ action, startedAt: now, seed });
  } else if (action.type === 'canvas_glow') {
    state.glows.push({ action, startedAt: now });
  } else if (action.type === 'canvas_wave') {
    state.waves.push({ action, startedAt: now });
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  if (Number.isNaN(n)) return [34, 211, 238];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function renderCanvas(
  ctx: CanvasRenderingContext2D,
  state: CanvasState,
  now: number,
  cam?: CanvasCameraTransform,
): void {
  const W = cam?.width ?? 400;
  const H = cam?.height ?? 300;
  ctx.clearRect(0, 0, W, H);

  const hasCam = cam && (cam.zoom !== 1 || cam.panX !== 0 || cam.panY !== 0);
  if (hasCam && cam) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-W / 2 - cam.panX, -H / 2 - cam.panY);
  }

  for (const g of state.glows) {
    const period = g.action.periodMs || 2000;
    const phase = (Math.sin(((now - g.startedAt) / period) * Math.PI * 2) + 1) / 2;
    const r = g.action.r * lerp(0.8, 1.2, phase);
    const [rr, gg, bb] = hexToRgb(g.action.color);
    const grad = ctx.createRadialGradient(g.action.x, g.action.y, 0, g.action.x, g.action.y, r);
    grad.addColorStop(0, `rgba(${rr},${gg},${bb},${0.85 * g.action.intensity})`);
    grad.addColorStop(0.4, `rgba(${rr},${gg},${bb},${0.35 * g.action.intensity})`);
    grad.addColorStop(1, `rgba(${rr},${gg},${bb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(g.action.x - r, g.action.y - r, r * 2, r * 2);
  }

  for (const w of state.waves) {
    const elapsed = now - w.startedAt;
    const t = elapsed / 1000;
    const [rr, gg, bb] = hexToRgb(w.action.color);
    ctx.strokeStyle = `rgba(${rr},${gg},${bb},0.75)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const px = w.action.x + (i / steps) * w.action.w;
      const phase = (i / steps) * w.action.frequency * Math.PI * 2 - t * 4;
      const py = w.action.y + Math.sin(phase) * w.action.amplitude;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  for (const p of state.particles) {
    const { action, startedAt, seed } = p;
    const ageMs = now - startedAt;
    if (action.durationMs !== undefined && ageMs > action.durationMs) continue;
    const lifeAlpha =
      action.durationMs !== undefined && ageMs > action.durationMs * 0.65
        ? Math.max(0, 1 - (ageMs - action.durationMs * 0.65) / (action.durationMs * 0.35))
        : 1;
    const path = action.path;
    const totalLen = path.length;
    if (totalLen < 2) continue;
    const segLens: number[] = [];
    let total = 0;
    for (let i = 0; i < totalLen - 1; i++) {
      const dx = path[i + 1][0] - path[i][0];
      const dy = path[i + 1][1] - path[i][1];
      const l = Math.hypot(dx, dy);
      segLens.push(l);
      total += l;
    }
    if (total <= 0) continue;
    const elapsed = (now - startedAt) / 1000;
    const cycleSec = action.cycleMs ? action.cycleMs / 1000 : 3;
    const [rr, gg, bb] = hexToRgb(action.color);

    for (const s of seed) {
      const prog = ((elapsed * s.speed) / cycleSec + s.offset) % 1;
      const dist = prog * total;
      let acc = 0;
      let seg = 0;
      while (seg < segLens.length - 1 && acc + segLens[seg] < dist) {
        acc += segLens[seg];
        seg++;
      }
      const segT = segLens[seg] > 0 ? (dist - acc) / segLens[seg] : 0;
      const x = lerp(path[seg][0], path[seg + 1][0], segT);
      const y = lerp(path[seg][1], path[seg + 1][1], segT);

      for (let k = 5; k >= 1; k--) {
        const back = dist - k * 6;
        if (back < 0) continue;
        let acc2 = 0;
        let seg2 = 0;
        while (seg2 < segLens.length - 1 && acc2 + segLens[seg2] < back) {
          acc2 += segLens[seg2];
          seg2++;
        }
        const segT2 = segLens[seg2] > 0 ? (back - acc2) / segLens[seg2] : 0;
        const x2 = lerp(path[seg2][0], path[seg2 + 1][0], segT2);
        const y2 = lerp(path[seg2][1], path[seg2 + 1][1], segT2);
        const alpha = (1 - k / 5) * 0.4 * lifeAlpha;
        ctx.fillStyle = `rgba(${rr},${gg},${bb},${alpha})`;
        ctx.beginPath();
        ctx.arc(x2, y2, s.size * (1 - k * 0.1), 0, Math.PI * 2);
        ctx.fill();
      }

      const glowR = s.size * 3;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, glowR);
      grad.addColorStop(0, `rgba(${rr},${gg},${bb},${0.9 * lifeAlpha})`);
      grad.addColorStop(0.5, `rgba(${rr},${gg},${bb},${0.35 * lifeAlpha})`);
      grad.addColorStop(1, `rgba(${rr},${gg},${bb},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - glowR, y - glowR, glowR * 2, glowR * 2);

      ctx.fillStyle = `rgba(255,255,255,${0.95 * lifeAlpha})`;
      ctx.beginPath();
      ctx.arc(x, y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (hasCam) {
    ctx.restore();
  }
}
