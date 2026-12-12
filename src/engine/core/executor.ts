import type { Action } from './schema';
import { createCanvasState, addCanvasAction, type CanvasState } from './canvas';
import { prefersReducedMotion, type ActionFireHandle, type SpeechGateOutcome } from './clock';
import { ttsService } from '../../services/ttsService';

const NS = 'http://www.w3.org/2000/svg';

export type EaseKind = 'linear' | 'easeInOutCubic' | 'easeOutCubic' | 'easeInCubic';
export type TransitionKind = 'fade-black' | 'whip-pan' | 'dolly-zoom' | 'iris';

export interface CameraPose {
  zoom: number;
  panX: number;
  panY: number;
  panZ: number;
  rotate: number;
  pitch: number;
  fov: number;
}

export interface CameraAnimState {
  from: CameraPose;
  to: CameraPose;
  current: CameraPose;
  startedAt: number;
  durationMs: number;
  ease: EaseKind;
}

export interface FilterValues {
  invert: number;
  hue: number;
  saturate: number;
  brightness: number;
  contrast: number;
  blur: number;
  css: string;
  durationMs: number;
}

export interface StageCallbacks {
  onFilter?: (filter: FilterValues) => void;
  onTransition?: (kind: TransitionKind, durationMs: number, color: string) => void;
  onWaitUser?: (action: Extract<Action, { type: 'wait_user' }>) => void;
  onSpeechCaption?: (text: string) => void;
  onScene3dCamera?: (action: Extract<Action, { type: 'camera' | 'scene3d_camera' }>) => void;
  onScene3dProp?: (action: Extract<Action, { type: 'scene3d_prop' }>) => void;
}

export interface StageState {
  canvas: CanvasState;
  elements: Map<string, SVGGraphicsElement>;
  ambient: Map<string, { startedAt: number; action: Action; center?: [number, number] }>;
  motions: Map<string, { startedAt: number; action: Action }>;
  camera: CameraAnimState;
  timers: number[];
  callbacks: StageCallbacks;
}

export function defaultCameraPose(fov = 48): CameraPose {
  return { zoom: 1, panX: 0, panY: 0, panZ: 0, rotate: 0, pitch: 0, fov };
}

export function createStageState(callbacks: StageCallbacks = {}, fov = 48): StageState {
  const pose = defaultCameraPose(fov);
  return {
    canvas: createCanvasState(),
    elements: new Map(),
    ambient: new Map(),
    motions: new Map(),
    camera: {
      from: { ...pose },
      to: { ...pose },
      current: { ...pose },
      startedAt: 0,
      durationMs: 0,
      ease: 'easeInOutCubic',
    },
    timers: [],
    callbacks,
  };
}

export function destroyStageState(state: StageState): void {
  state.timers.forEach((id) => window.clearTimeout(id));
  state.timers.length = 0;
  state.ambient.clear();
  state.motions.clear();
}

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext | null {
  if (!audioCtx && typeof window !== 'undefined') {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctor();
    } catch {
      /* noop */
    }
  }
  return audioCtx;
}

let speechGenCounter = 1;
function playSpeech(text: string, onStart?: (durationMs?: number) => void): Promise<SpeechGateOutcome> {
  const genId = speechGenCounter++;
  const words = text.split(/\s+/).filter(Boolean).length;
  const timeoutMs = Math.max(45000, words * 1400 + 15000);
  return ttsService.speakAndAwait(text, 'irina', 1.12, genId, timeoutMs, onStart);
}

export function playSound(kind: string) {
  const ctx = getAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const map: Record<string, [number, number, OscillatorType]> = {
    launch: [180, 0.35, 'sawtooth'],
    thud: [70, 0.3, 'sine'],
    ding: [880, 0.22, 'sine'],
    buzz: [160, 0.25, 'sawtooth'],
    whoosh: [420, 0.38, 'sine'],
  };
  const [freq, dur, type] = map[kind] ?? [440, 0.2, 'sine'];
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (kind === 'launch' || kind === 'thud') {
    o.frequency.exponentialRampToValueAtTime(kind === 'launch' ? 40 : 30, ctx.currentTime + dur);
  } else if (kind === 'whoosh') {
    o.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + dur);
  }
  g.gain.setValueAtTime(0.12, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + dur);
}

function easeValue(t: number, kind: EaseKind): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (kind === 'linear') return clamped;
  if (kind === 'easeInCubic') return clamped * clamped * clamped;
  if (kind === 'easeOutCubic') return 1 - Math.pow(1 - clamped, 3);
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

export function executeAction(
  state: StageState,
  action: Action,
  svg: SVGSVGElement,
  nowMs = 0,
): ActionFireHandle | void {
  const reduced = prefersReducedMotion();

  switch (action.type) {
    case 'canvas_glow':
    case 'canvas_particles':
    case 'canvas_wave':
      addCanvasAction(state.canvas, action, nowMs);
      break;

    case 'speech': {
      state.callbacks.onSpeechCaption?.(action.text);
      let startCb: ((dur: number) => void) | undefined;
      const waitForSpeech = playSpeech(action.text, (dur) => {
        if (dur && dur > 0) startCb?.(dur);
      });
      return {
        waitForSpeech,
        onSpeechStart: (cb) => {
          startCb = cb;
        },
        replaySpeech: () => {
          state.callbacks.onSpeechCaption?.(action.text);
          return playSpeech(action.text, (dur) => {
            if (dur && dur > 0) startCb?.(dur);
          });
        },
      };
    }

    case 'camera': {
      state.camera = {
        from: { ...state.camera.current },
        to: {
          zoom: action.zoom,
          panX: action.panX,
          panY: action.panY,
          panZ: action.panZ,
          rotate: action.rotate,
          pitch: action.pitch,
          fov: action.fov ?? state.camera.current.fov,
        },
        current: { ...state.camera.current },
        startedAt: nowMs,
        durationMs: reduced ? 0 : action.durationMs,
        ease: action.ease,
      };
      state.callbacks.onScene3dCamera?.(action);
      break;
    }

    case 'filter': {
      const parts = [
        action.invert !== 0 ? `invert(${action.invert})` : '',
        action.hue !== 0 ? `hue-rotate(${action.hue}deg)` : '',
        action.saturate !== 1 ? `saturate(${action.saturate})` : '',
        action.brightness !== 1 ? `brightness(${action.brightness})` : '',
        action.contrast !== 1 ? `contrast(${action.contrast})` : '',
        action.blur !== 0 ? `blur(${action.blur}px)` : '',
      ].filter(Boolean);
      const css = parts.length > 0 ? parts.join(' ') : 'none';
      state.callbacks.onFilter?.({
        invert: action.invert,
        hue: action.hue,
        saturate: action.saturate,
        brightness: action.brightness,
        contrast: action.contrast,
        blur: action.blur,
        css,
        durationMs: reduced ? 0 : action.durationMs,
      });
      break;
    }

    case 'transition':
      state.callbacks.onTransition?.(
        action.kind,
        reduced ? 0 : action.durationMs,
        action.color,
      );
      break;

    case 'scene3d_camera':
      state.callbacks.onScene3dCamera?.(action);
      break;

    case 'scene3d_prop':
      state.callbacks.onScene3dProp?.(action);
      break;

    case 'spotlight': {
      const target = state.elements.get(action.targetId);
      if (!target) break;
      const bbox = target.getBBox();
      const vb = svg.viewBox.baseVal;
      const w = vb?.width || 400;
      const h = vb?.height || 300;
      const vx = vb?.x || 0;
      const vy = vb?.y || 0;
      const mask = document.createElementNS(NS, 'mask');
      mask.setAttribute('id', `spot-mask-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', String(vx - 400));
      rect.setAttribute('y', String(vy - 300));
      rect.setAttribute('width', String(w + 800));
      rect.setAttribute('height', String(h + 600));
      rect.setAttribute('fill', '#fff');
      const hole = document.createElementNS(NS, 'circle');
      hole.setAttribute('cx', String(bbox.x + bbox.width / 2));
      hole.setAttribute('cy', String(bbox.y + bbox.height / 2));
      hole.setAttribute('r', String(action.radius));
      hole.setAttribute('fill', '#000');
      mask.appendChild(rect);
      mask.appendChild(hole);
      const defs =
        svg.querySelector('defs') ||
        svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
      defs.appendChild(mask);
      const dim = document.createElementNS(NS, 'rect');
      dim.setAttribute('x', String(vx - 400));
      dim.setAttribute('y', String(vy - 300));
      dim.setAttribute('width', String(w + 800));
      dim.setAttribute('height', String(h + 600));
      dim.setAttribute('fill', '#000');
      dim.setAttribute('opacity', '0.40');
      dim.setAttribute('mask', `url(#${mask.id})`);
      svg.appendChild(dim);
      const tid = window.setTimeout(() => {
        dim.remove();
        mask.remove();
      }, 2500);
      state.timers.push(tid);
      break;
    }

    case 'laser': {
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', '200');
      line.setAttribute('y1', '150');
      line.setAttribute('x2', String(action.x));
      line.setAttribute('y2', String(action.y));
      line.setAttribute('stroke', '#ef4444');
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('filter', 'url(#glow-soft)');
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', String(action.x));
      dot.setAttribute('cy', String(action.y));
      dot.setAttribute('r', '5');
      dot.setAttribute('fill', '#ef4444');
      dot.setAttribute('stroke', '#fecaca');
      dot.setAttribute('stroke-width', '1.5');
      dot.setAttribute('filter', 'url(#glow-soft)');
      svg.appendChild(line);
      svg.appendChild(dot);
      const tid = window.setTimeout(() => {
        line.remove();
        dot.remove();
      }, 1800);
      state.timers.push(tid);
      break;
    }

    case 'highlight': {
      const target = state.elements.get(action.targetId);
      if (target) {
        target.setAttribute('stroke', action.color);
        target.setAttribute('stroke-width', '3');
        target.setAttribute('filter', 'url(#glow-soft)');
      } else {
        state.callbacks.onScene3dProp?.({
          type: 'scene3d_prop',
          blocking: false,
          targetId: action.targetId,
          emissive: action.color,
          emissiveIntensity: 1.4,
          durationMs: 400,
        });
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
      if (!reduced) {
        try {
          const len = (p as SVGPathElement).getTotalLength();
          p.style.strokeDasharray = String(len);
          p.style.strokeDashoffset = String(len);
          p.getBoundingClientRect();
          p.style.transition = 'stroke-dashoffset 0.8s ease';
          requestAnimationFrame(() => {
            p.style.strokeDashoffset = '0';
          });
        } catch {
          /* noop */
        }
      }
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
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('stroke', '#050818');
      t.setAttribute('stroke-width', '3');
      t.setAttribute('paint-order', 'stroke fill');
      t.setAttribute('stroke-linejoin', 'round');
      t.setAttribute('data-wb', '1');
      t.textContent = action.text;
      svg.appendChild(t);
      if (!reduced) {
        try {
          const bbox = t.getBBox();
          const clipId = `wb-clip-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
          const cp = document.createElementNS(NS, 'clipPath');
          cp.setAttribute('id', clipId);
          cp.setAttribute('data-wb', '1');
          const r = document.createElementNS(NS, 'rect');
          const targetW = Math.max(24, bbox.width + 18);
          r.setAttribute('x', String(bbox.x - 9));
          r.setAttribute('y', String(bbox.y - 6));
          r.setAttribute('width', '0');
          r.setAttribute('height', String(Math.max(16, bbox.height + 12)));
          r.style.transition = 'width 0.52s cubic-bezier(0.22, 1, 0.36, 1)';
          cp.appendChild(r);
          svg.appendChild(cp);
          t.setAttribute('clip-path', `url(#${clipId})`);
          r.getBoundingClientRect();
          requestAnimationFrame(() => {
            r.setAttribute('width', String(targetW));
          });
        } catch {
          /* fallback cleanly if getBBox unavailable */
        }
      }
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
      state.motions.set(action.targetId, { startedAt: nowMs, action });
      break;

    case 'ambient_twinkle':
    case 'ambient_pulse':
    case 'ambient_orbit': {
      let center: [number, number] | undefined;
      if (action.type === 'ambient_pulse' && action.property === 'scale') {
        const el = state.elements.get(action.targetId);
        if (el) {
          try {
            const b = el.getBBox();
            center = [b.x + b.width / 2, b.y + b.height / 2];
          } catch {
            center = [200, 150];
          }
        }
      }
      state.ambient.set(action.targetId, { startedAt: nowMs, action, center });
      break;
    }

    case 'widget_setState':
      window.dispatchEvent(
        new CustomEvent('vs25:widget-set', {
          detail: { id: action.targetId, params: action.params },
        }),
      );
      break;

    case 'widget_highlight':
      window.dispatchEvent(
        new CustomEvent('vs25:widget-highlight', {
          detail: { id: action.targetId, part: action.part },
        }),
      );
      break;

    case 'play_sound':
      playSound(action.sound);
      break;

    case 'play_video': {
      const fo = document.createElementNS(NS, 'foreignObject');
      fo.setAttribute('x', '0');
      fo.setAttribute('y', '0');
      fo.setAttribute('width', '400');
      fo.setAttribute('height', '300');
      const vid = document.createElementNS(
        'http://www.w3.org/1999/xhtml',
        'video',
      ) as HTMLVideoElement;
      vid.src = action.src;
      vid.autoplay = true;
      vid.muted = true;
      vid.setAttribute('style', 'width:100%;height:100%;object-fit:cover;');
      fo.appendChild(vid);
      svg.appendChild(fo);
      break;
    }

    case 'wait_user':
      state.callbacks.onWaitUser?.(action);
      break;
  }
}

export function updateCameraViewBox(
  state: StageState,
  svg: SVGSVGElement,
  width: number,
  height: number,
  nowMs: number,
  wrapEl: HTMLElement | null,
  isWebglSlide = false,
): CameraPose {
  const cam = state.camera;
  const t = cam.durationMs <= 0 ? 1 : (nowMs - cam.startedAt) / cam.durationMs;
  const k = easeValue(t, cam.ease);

  const zoom = cam.from.zoom + (cam.to.zoom - cam.from.zoom) * k;
  const panX = cam.from.panX + (cam.to.panX - cam.from.panX) * k;
  const panY = cam.from.panY + (cam.to.panY - cam.from.panY) * k;
  const panZ = cam.from.panZ + (cam.to.panZ - cam.from.panZ) * k;
  const rotate = cam.from.rotate + (cam.to.rotate - cam.from.rotate) * k;
  const pitch = cam.from.pitch + (cam.to.pitch - cam.from.pitch) * k;
  const fov = cam.from.fov + (cam.to.fov - cam.from.fov) * k;

  cam.current = { zoom, panX, panY, panZ, rotate, pitch, fov };

  // On WebGL slides, keep 2D SVG/HUD viewBox crisp and un-cropped while 3D camera moves
  if (isWebglSlide) {
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    if (wrapEl && wrapEl.style.transform) {
      wrapEl.style.transform = '';
    }
    return cam.current;
  }

  const vw = width / zoom;
  const vh = height / zoom;
  const vx = (width - vw) / 2 + panX;
  const vy = (height - vh) / 2 + panY;
  svg.setAttribute('viewBox', `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`);

  if (wrapEl) {
    wrapEl.style.transform = rotate !== 0 ? `rotate(${rotate.toFixed(2)}deg)` : '';
  }

  // Layer parallax for 2D SVG elements with data-layer="bg" | "fg"
  if (panX !== 0 || panY !== 0) {
    state.elements.forEach((el) => {
      const layer = el.getAttribute('data-layer');
      if (layer === 'bg') {
        el.setAttribute('transform', `translate(${(panX * 0.35).toFixed(2)}, ${(panY * 0.35).toFixed(2)})`);
      } else if (layer === 'fg') {
        el.setAttribute('transform', `translate(${(-panX * 0.22).toFixed(2)}, ${(-panY * 0.22).toFixed(2)})`);
      }
    });
  } else {
    state.elements.forEach((el) => {
      const layer = el.getAttribute('data-layer');
      if (layer === 'bg' || layer === 'fg') {
        el.removeAttribute('transform');
      }
    });
  }

  return cam.current;
}

export function animateMotions(state: StageState, svg: SVGSVGElement, nowMs: number): void {
  state.motions.forEach((m) => {
    const a = m.action;
    if (a.type === 'motion_projectile') {
      const prog = a.durationMs <= 0 ? 1 : Math.min(1, (nowMs - m.startedAt) / a.durationMs);
      const rad = (a.angle * Math.PI) / 180;
      const vx = a.speed * Math.cos(rad);
      const vy0 = a.speed * Math.sin(rad);
      const tMax = (2 * vy0) / a.g;
      const t = prog * tMax;
      const x = a.startX + vx * t * a.scaleX;
      const y = a.startY - (vy0 * t - 0.5 * a.g * t * t) * a.scaleY;
      const el = svg.querySelector(`#${a.targetId}`) as SVGCircleElement | null;
      if (el) {
        el.setAttribute('cx', String(x));
        el.setAttribute('cy', String(y));
      }
    }
    if (a.type === 'motion_trail') {
      const target = svg.querySelector(`#${a.followId}`);
      const trail = svg.querySelector(`#${a.targetId}`) as SVGPathElement | null;
      if (target && trail) {
        const cx = target.getAttribute('cx') ?? '0';
        const cy = target.getAttribute('cy') ?? '0';
        const d = trail.getAttribute('d') ?? '';
        const parts = d ? d.split(' L ') : [`M ${cx} ${cy}`];
        parts.push(`${cx} ${cy}`);
        while (parts.length > a.maxLength) {
          parts.shift();
          if (parts.length > 0 && !parts[0].startsWith('M ')) {
            parts[0] = `M ${parts[0]}`;
          }
        }
        trail.setAttribute('d', parts.join(' L '));
        trail.setAttribute('stroke', a.color);
        trail.setAttribute('fill', 'none');
        trail.setAttribute('stroke-width', '2');
      }
    }
    if (a.type === 'motion_linear') {
      const total = a.durationMs;
      let prog = total <= 0 ? 1 : (nowMs - m.startedAt) / total;
      if (a.loop) prog = prog % 1;
      else prog = Math.min(1, prog);
      const e = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
      const x = a.fromX + (a.toX - a.fromX) * e;
      const y = a.fromY + (a.toY - a.fromY) * e;
      const el = svg.querySelector(`#${a.targetId}`) as SVGCircleElement | SVGRectElement | null;
      if (el) {
        if (el.tagName === 'circle' || el.tagName === 'ellipse') {
          el.setAttribute('cx', String(x));
          el.setAttribute('cy', String(y));
        } else {
          el.setAttribute('x', String(x));
          el.setAttribute('y', String(y));
        }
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
        l.setAttribute('x1', String(cx));
        l.setAttribute('y1', String(cy));
        l.setAttribute('x2', String(cx + 30 * a.scale));
        l.setAttribute('y2', String(cy));
        l.setAttribute('stroke', '#22d3ee');
        l.setAttribute('stroke-width', '2');
        g.appendChild(l);
      }
      if (a.kind === 'vy' || a.kind === 'both') {
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', String(cx));
        l.setAttribute('y1', String(cy));
        l.setAttribute('x2', String(cx));
        l.setAttribute('y2', String(cy - 30 * a.scale));
        l.setAttribute('stroke', '#a78bfa');
        l.setAttribute('stroke-width', '2');
        g.appendChild(l);
      }
      svg.appendChild(g);
    }
  });
}

export function animateAmbient(state: StageState, nowMs: number): void {
  state.ambient.forEach(({ startedAt, action, center }, targetId) => {
    const el = state.elements.get(targetId) ?? document.getElementById(targetId);
    if (!el) return;
    const t = nowMs - startedAt;
    if (action.type === 'ambient_twinkle') {
      const phase = (Math.sin((t / action.periodMs) * Math.PI * 2) + 1) / 2;
      el.setAttribute('opacity', String(action.baseOpacity + phase * action.amplitude));
    }
    if (action.type === 'ambient_pulse') {
      const phase = (Math.sin((t / action.periodMs) * Math.PI * 2) + 1) / 2;
      const val = action.from + (action.to - action.from) * phase;
      if (action.property === 'scale' && center) {
        const [cx, cy] = center;
        el.setAttribute('transform', `translate(${cx} ${cy}) scale(${val.toFixed(3)}) translate(${-cx} ${-cy})`);
      } else {
        el.setAttribute(action.property, String(val));
      }
    }
    if (action.type === 'ambient_orbit') {
      const ang = ((t / action.periodMs) * Math.PI * 2) % (Math.PI * 2);
      el.setAttribute('cx', String(action.cx + Math.cos(ang) * action.rx));
      el.setAttribute('cy', String(action.cy + Math.sin(ang) * action.ry));
    }
  });
}
