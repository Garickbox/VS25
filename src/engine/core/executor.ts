import type { Action } from './schema';
import { createCanvasState, addCanvasAction, type CanvasState } from './canvas';
import { ttsService } from '../../services/ttsService';

const NS = 'http://www.w3.org/2000/svg';

export interface StageState {
  canvas: CanvasState;
  elements: Map<string, SVGGraphicsElement>;
  ambient: Map<string, { startedAt: number; action: Action }>;
  motions: Map<string, { startedAt: number; action: Action }>;
}

export function createStageState(): StageState {
  return { canvas: createCanvasState(), elements: new Map(), ambient: new Map(), motions: new Map() };
}

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext | null {
  if (!audioCtx && typeof window !== 'undefined') {
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctor();
    } catch { /* noop */ }
  }
  return audioCtx;
}

let speechGenCounter = 1;
function playSpeech(text: string) {
  const genId = speechGenCounter++;
  void ttsService.speakAndAwait(text, 'irina', 1.25, genId, 20000);
}

function playSound(kind: string) {
  const ctx = getAudio();
  if (!ctx) return;
  const map: Record<string, [number, number, OscillatorType]> = {
    launch: [180, 0.35, 'sawtooth'],
    thud: [70, 0.3, 'sine'],
    ding: [880, 0.2, 'sine'],
    buzz: [160, 0.25, 'sawtooth'],
    whoosh: [400, 0.4, 'sine'],
  };
  const [freq, dur, type] = map[kind] ?? [440, 0.2, 'sine'];
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (kind === 'launch' || kind === 'thud') {
    o.frequency.exponentialRampToValueAtTime(kind === 'launch' ? 40 : 30, ctx.currentTime + dur);
  }
  g.gain.setValueAtTime(0.12, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + dur);
}

export function executeAction(state: StageState, action: Action, svg: SVGSVGElement): void {
  const now = performance.now();

  switch (action.type) {
    case 'canvas_glow':
    case 'canvas_particles':
    case 'canvas_wave':
      addCanvasAction(state.canvas, action, now);
      break;
    case 'speech': playSpeech(action.text); break;

    case 'spotlight': {
      const target = state.elements.get(action.targetId);
      if (!target) break;
      const bbox = target.getBBox();
      const mask = document.createElementNS(NS, 'mask');
      mask.setAttribute('id', `spot-mask-${Date.now()}`);
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('width', '400'); rect.setAttribute('height', '300'); rect.setAttribute('fill', '#fff');
      const hole = document.createElementNS(NS, 'circle');
      hole.setAttribute('cx', String(bbox.x + bbox.width / 2));
      hole.setAttribute('cy', String(bbox.y + bbox.height / 2));
      hole.setAttribute('r', String(action.radius));
      hole.setAttribute('fill', '#000');
      mask.appendChild(rect); mask.appendChild(hole);
      const defs = svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
      defs.appendChild(mask);
      const dim = document.createElementNS(NS, 'rect');
      dim.setAttribute('width', '400'); dim.setAttribute('height', '300');
      dim.setAttribute('fill', '#000'); dim.setAttribute('opacity', '0.6');
      dim.setAttribute('mask', `url(#${mask.id})`);
      svg.appendChild(dim);
      setTimeout(() => { dim.remove(); mask.remove(); }, 2500);
      break;
    }

    case 'laser': {
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', '200'); line.setAttribute('y1', '150');
      line.setAttribute('x2', String(action.x)); line.setAttribute('y2', String(action.y));
      line.setAttribute('stroke', '#ef4444'); line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('filter', 'url(#glow-soft)');
      svg.appendChild(line);
      setTimeout(() => line.remove(), 1800);
      break;
    }

    case 'highlight': {
      const target = state.elements.get(action.targetId);
      if (target) {
        target.setAttribute('stroke', action.color);
        target.setAttribute('stroke-width', '3');
        target.setAttribute('filter', 'url(#glow-soft)');
      }
      break;
    }

    case 'wb_draw': {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', action.path);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', action.stroke);
      p.setAttribute('stroke-width', String(action.width));
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('data-wb', '1');
      svg.appendChild(p);
      try {
        const len = (p as SVGPathElement).getTotalLength();
        p.style.strokeDasharray = String(len);
        p.style.strokeDashoffset = String(len);
        p.getBoundingClientRect();
        p.style.transition = 'stroke-dashoffset 0.8s ease';
        requestAnimationFrame(() => { p.style.strokeDashoffset = '0'; });
      } catch { /* noop */ }
      break;
    }

    case 'wb_text': {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(action.x));
      t.setAttribute('y', String(action.y));
      t.setAttribute('fill', action.color);
      t.setAttribute('font-size', String(action.size));
      t.setAttribute('font-family', 'system-ui, sans-serif');
      t.setAttribute('font-weight', '700');
      t.setAttribute('data-wb', '1');
      t.textContent = action.text;
      svg.appendChild(t);
      break;
    }

    case 'wb_shape': {
      let el: SVGElement;
      if (action.shape === 'circle') {
        el = document.createElementNS(NS, 'circle');
        el.setAttribute('cx', String(action.params.cx ?? 0));
        el.setAttribute('cy', String(action.params.cy ?? 0));
        el.setAttribute('r', String(action.params.r ?? 10));
      } else if (action.shape === 'rect') {
        el = document.createElementNS(NS, 'rect');
        el.setAttribute('x', String(action.params.x ?? 0));
        el.setAttribute('y', String(action.params.y ?? 0));
        el.setAttribute('width', String(action.params.w ?? 20));
        el.setAttribute('height', String(action.params.h ?? 20));
      } else {
        el = document.createElementNS(NS, 'line');
        el.setAttribute('x1', String(action.params.x1 ?? 0));
        el.setAttribute('y1', String(action.params.y1 ?? 0));
        el.setAttribute('x2', String(action.params.x2 ?? 100));
        el.setAttribute('y2', String(action.params.y2 ?? 100));
      }
      el.setAttribute('stroke', action.stroke);
      el.setAttribute('fill', action.fill);
      el.setAttribute('stroke-width', '2');
      el.setAttribute('data-wb', '1');
      svg.appendChild(el);
      break;
    }

    case 'wb_clear':
      svg.querySelectorAll('[data-wb]').forEach((e) => e.remove());
      break;

    case 'motion_projectile':
    case 'motion_trail':
    case 'motion_vector':
    case 'motion_linear':
      state.motions.set(action.targetId, { startedAt: now, action });
      break;

    case 'ambient_twinkle':
    case 'ambient_pulse':
    case 'ambient_orbit':
      state.ambient.set(action.targetId, { startedAt: now, action });
      break;

    case 'widget_setState':
      window.dispatchEvent(new CustomEvent('vs25:widget-set', { detail: { id: action.targetId, params: action.params } }));
      break;
    case 'widget_highlight':
      window.dispatchEvent(new CustomEvent('vs25:widget-highlight', { detail: { id: action.targetId, part: action.part } }));
      break;

    case 'play_sound': playSound(action.sound); break;

    case 'play_video': {
      const fo = document.createElementNS(NS, 'foreignObject');
      fo.setAttribute('x', '0'); fo.setAttribute('y', '0');
      fo.setAttribute('width', '400'); fo.setAttribute('height', '300');
      const vid = document.createElementNS('http://www.w3.org/1999/xhtml', 'video') as HTMLVideoElement;
      vid.src = action.src;
      vid.autoplay = true;
      vid.muted = true;
      vid.setAttribute('style', 'width:100%;height:100%;object-fit:cover;');
      fo.appendChild(vid);
      svg.appendChild(fo);
      break;
    }

    case 'wait_user': break;
  }
}

export function animateMotions(state: StageState, svg: SVGSVGElement): void {
  const now = performance.now();
  state.motions.forEach((m) => {
    const a = m.action;
    if (a.type === 'motion_projectile') {
      const prog = Math.min(1, (now - m.startedAt) / a.durationMs);
      const rad = (a.angle * Math.PI) / 180;
      const vx = a.speed * Math.cos(rad);
      const vy0 = a.speed * Math.sin(rad);
      const tMax = (2 * vy0) / a.g;
      const t = prog * tMax;
      const x = a.startX + vx * t * a.scaleX;
      const y = a.startY - (vy0 * t - 0.5 * a.g * t * t) * a.scaleY;
      const el = svg.querySelector(`#${a.targetId}`) as SVGCircleElement | null;
      if (el) { el.setAttribute('cx', String(x)); el.setAttribute('cy', String(y)); }
    }
    if (a.type === 'motion_trail') {
      const target = svg.querySelector(`#${a.followId}`);
      const trail = svg.querySelector(`#${a.targetId}`) as SVGPathElement | null;
      if (target && trail) {
        const cx = target.getAttribute('cx') ?? '0';
        const cy = target.getAttribute('cy') ?? '0';
        const d = trail.getAttribute('d') || '';
        const parts = d ? d.split(' L ') : ['M'];
        parts.push(`${cx} ${cy}`);
        while (parts.length > a.maxLength) parts.shift();
        trail.setAttribute('d', parts.join(' L '));
        trail.setAttribute('stroke', a.color);
        trail.setAttribute('fill', 'none');
        trail.setAttribute('stroke-width', '2');
      }
    }
    if (a.type === 'motion_linear') {
      const total = a.durationMs;
      let prog = (now - m.startedAt) / total;
      if (a.loop) prog = prog % 1; else prog = Math.min(1, prog);
      // ease-in-out
      const e = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
      const x = a.fromX + (a.toX - a.fromX) * e;
      const y = a.fromY + (a.toY - a.fromY) * e;
      const el = svg.querySelector(`#${a.targetId}`) as SVGCircleElement | SVGRectElement | null;
      if (el) {
        if (el.tagName === 'circle') { el.setAttribute('cx', String(x)); el.setAttribute('cy', String(y)); }
        else { el.setAttribute('x', String(x)); el.setAttribute('y', String(y)); }
      }
    }
    if (a.type === 'motion_vector') {
      const target = svg.querySelector(`#${a.followId}`) as SVGCircleElement | null;
      if (!target) return;
      const cx = parseFloat(target.getAttribute('cx') ?? '0');
      const cy = parseFloat(target.getAttribute('cy') ?? '0');
      const old = svg.querySelector(`#${a.targetId}`);
      if (old) old.remove();
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('id', a.targetId);
      if (a.kind === 'vx' || a.kind === 'both') {
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', String(cx)); l.setAttribute('y1', String(cy));
        l.setAttribute('x2', String(cx + 30 * a.scale)); l.setAttribute('y2', String(cy));
        l.setAttribute('stroke', '#22d3ee'); l.setAttribute('stroke-width', '2');
        g.appendChild(l);
      }
      if (a.kind === 'vy' || a.kind === 'both') {
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', String(cx)); l.setAttribute('y1', String(cy));
        l.setAttribute('x2', String(cx)); l.setAttribute('y2', String(cy - 30 * a.scale));
        l.setAttribute('stroke', '#a78bfa'); l.setAttribute('stroke-width', '2');
        g.appendChild(l);
      }
      svg.appendChild(g);
    }
  });
}

export function animateAmbient(state: StageState): void {
  const now = performance.now();
  state.ambient.forEach(({ startedAt, action }, targetId) => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const t = now - startedAt;
    if (action.type === 'ambient_twinkle') {
      const phase = (Math.sin((t / action.periodMs) * Math.PI * 2) + 1) / 2;
      el.setAttribute('opacity', String(action.baseOpacity + phase * action.amplitude));
    }
    if (action.type === 'ambient_pulse') {
      const phase = (Math.sin((t / action.periodMs) * Math.PI * 2) + 1) / 2;
      const val = action.from + (action.to - action.from) * phase;
      el.setAttribute(action.property, String(val));
    }
    if (action.type === 'ambient_orbit') {
      const ang = ((t / action.periodMs) * Math.PI * 2) % (Math.PI * 2);
      el.setAttribute('cx', String(action.cx + Math.cos(ang) * action.rx));
      el.setAttribute('cy', String(action.cy + Math.sin(ang) * action.ry));
    }
  });
}
