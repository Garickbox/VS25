import type { Action } from './schema';
import { createCanvasState, addCanvasAction, type CanvasState } from './canvas';
import { prefersReducedMotion, type ActionFireHandle, type SpeechGateOutcome } from './clock';
import { ttsService } from '../../services/ttsService';
import { loadTtsSettings } from '../../services/settings';
import katex from 'katex';
import 'katex/dist/katex.min.css';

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
  /** Elements that disappear at a virtual-time deadline (spotlight, laser).
   *  Driven by animateStageTimed() so they freeze with the lesson clock
   *  instead of expiring on wall-clock setTimeout during pause. */
  timed: Array<{ endsAt: number; cleanup: () => void }>;
  /** wb_draw stroke reveals, progressed by virtual time. */
  draws: Array<{ el: SVGPathElement; len: number; startedAt: number; durationMs: number }>;
  /** wb_text clip reveals, progressed by virtual time. */
  texts: Array<{ rect: SVGRectElement; targetW: number; startedAt: number; durationMs: number }>;
  /** Embedded videos: currentTime is kept in sync with virtual time. */
  videos: Array<{ el: HTMLVideoElement; startedAt: number }>;
  videosPaused: boolean;
  /** Opacity reveals (wb_formula), progressed by virtual time. */
  fades: Array<{ el: SVGElement; startedAt: number; durationMs: number }>;
  /** 2D laser overlays anchored to 3D objects; re-projected every frame. */
  anchors: Array<{ line: SVGLineElement; dot: SVGCircleElement; objectId: string; fallbackX: number; fallbackY: number }>;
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
    timed: [],
    draws: [],
    texts: [],
    videos: [],
    videosPaused: false,
    fades: [],
    anchors: [],
  };
}

export function destroyStageState(state: StageState): void {
  state.timers.forEach((id) => window.clearTimeout(id));
  state.timers.length = 0;
  state.ambient.clear();
  state.motions.clear();
  state.timed.length = 0;
  state.draws.length = 0;
  state.texts.length = 0;
  state.videos.forEach((v) => {
    try {
      v.el.pause();
    } catch { /* noop */ }
  });
  state.videos.length = 0;
  state.fades.length = 0;
  state.anchors.length = 0;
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

/** Create/resume the WebAudio context from a user gesture (lesson tap), so
 *  play_sound effects are not silently scheduled on a suspended context. */
export function unlockAudio(): void {
  const ctx = getAudio();
  if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {});
}

let speechGenCounter = 1;
function playSpeech(
  text: string,
  onStart?: (durationMs?: number) => void,
  onProgress?: (fraction: number) => void,
): Promise<SpeechGateOutcome> {
  const genId = speechGenCounter++;
  const tts = loadTtsSettings();
  const words = text.split(/\s+/).filter(Boolean).length;
  const timeoutMs = Math.max(45000, Math.round((words * 1400 + 15000) * (1.12 / tts.speed)));
  return ttsService.speakAndAwait(text, tts.voiceId, tts.speed, genId, timeoutMs, onStart, onProgress, {
    pitchSemitones: tts.pitchSemitones,
    timbre: tts.timbre,
    deHiss: tts.deHiss,
  });
}

let noiseBufferCache: AudioBuffer | null = null;
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) return noiseBufferCache;
  const len = Math.floor(ctx.sampleRate * 0.5);
  noiseBufferCache = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBufferCache.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noiseBufferCache;
}

interface SoundSpec {
  freq: number;
  endFreq?: number;
  dur: number;
  type: OscillatorType;
  peak: number;
  /** Relative level of the filtered-noise layer (whoosh/thud/launch). */
  noise?: number;
  noiseFreq?: number;
  /** Extra partial at freq*ratio, e.g. a bell-ish harmonic for ding. */
  partial?: number;
}

const SOUND_SPECS: Record<string, SoundSpec> = {
  launch: { freq: 180, endFreq: 42, dur: 0.38, type: 'sawtooth', peak: 0.10, noise: 0.10, noiseFreq: 900 },
  thud: { freq: 72, endFreq: 34, dur: 0.28, type: 'sine', peak: 0.20, noise: 0.08, noiseFreq: 220 },
  ding: { freq: 880, dur: 0.34, type: 'sine', peak: 0.12, partial: 2.76 },
  buzz: { freq: 160, dur: 0.22, type: 'square', peak: 0.07 },
  whoosh: { freq: 420, endFreq: 140, dur: 0.4, type: 'sine', peak: 0.05, noise: 0.16, noiseFreq: 1400 },
};

/**
 * Procedural SFX with an ADSR-style envelope (fast attack, exponential
 * decay to a sustain floor, click-free release) plus a filtered-noise
 * layer where the sound needs air (whoosh, thud, launch).
 */
export function playSound(kind: string) {
  const ctx = getAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const spec = SOUND_SPECS[kind] ?? { freq: 440, dur: 0.22, type: 'sine' as OscillatorType, peak: 0.1 };
  const t0 = ctx.currentTime;
  const attack = 0.008;
  const decay = Math.min(0.09, spec.dur * 0.3);
  const sustain = spec.peak * 0.55;
  const releaseStart = t0 + Math.max(attack + decay, spec.dur - 0.05);

  const adsr = (gain: GainNode, peak: number) => {
    const s = sustain * (peak / spec.peak);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(Math.max(s, 0.0002), t0 + attack + decay);
    gain.gain.setValueAtTime(Math.max(s, 0.0002), releaseStart);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + spec.dur);
  };

  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = spec.type;
  o.frequency.setValueAtTime(spec.freq, t0);
  if (spec.endFreq) o.frequency.exponentialRampToValueAtTime(spec.endFreq, t0 + spec.dur);
  adsr(g, spec.peak);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + spec.dur + 0.02);

  if (spec.partial) {
    const p = ctx.createOscillator();
    const pg = ctx.createGain();
    p.type = 'sine';
    p.frequency.setValueAtTime(spec.freq * spec.partial, t0);
    adsr(pg, spec.peak * 0.35);
    p.connect(pg).connect(ctx.destination);
    p.start(t0);
    p.stop(t0 + spec.dur + 0.02);
  }

  if (spec.noise) {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = kind === 'whoosh' ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(spec.noiseFreq ?? 800, t0);
    if (kind === 'whoosh') {
      filter.Q.value = 1.1;
      filter.frequency.exponentialRampToValueAtTime((spec.noiseFreq ?? 1400) * 0.35, t0 + spec.dur);
    }
    const ng = ctx.createGain();
    adsr(ng, spec.noise);
    src.connect(filter).connect(ng).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + spec.dur + 0.02);
  }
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

export interface ExecuteActionOptions {
  /** Seek replay mode: rebuild visual state instantly — no speech audio, no
   *  quiz stops, no transition flashes, no sound bursts. */
  instant?: boolean;
}

export function executeAction(
  state: StageState,
  action: Action,
  svg: SVGSVGElement,
  nowMs = 0,
  opts?: ExecuteActionOptions,
): ActionFireHandle | void {
  const instant = opts?.instant ?? false;
  const reduced = prefersReducedMotion();

  switch (action.type) {
    case 'canvas_glow':
    case 'canvas_particles':
    case 'canvas_wave':
      addCanvasAction(state.canvas, action, nowMs);
      break;

    case 'speech': {
      state.callbacks.onSpeechCaption?.(action.text);
      if (instant) break;
      let startCb: ((dur: number) => void) | undefined;
      let progressCb: ((fraction: number) => void) | undefined;
      const speakOnce = () =>
        playSpeech(
          action.text,
          (dur) => {
            if (dur && dur > 0) startCb?.(dur);
          },
          (fraction) => progressCb?.(fraction),
        );
      const waitForSpeech = speakOnce();
      return {
        waitForSpeech,
        onSpeechStart: (cb) => {
          startCb = cb;
        },
        onSpeechProgress: (cb) => {
          progressCb = cb;
        },
        replaySpeech: () => {
          state.callbacks.onSpeechCaption?.(action.text);
          return speakOnce();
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
        durationMs: reduced || instant ? 0 : action.durationMs,
      });
      break;
    }

    case 'transition':
      if (instant) break;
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
      state.timed.push({
        endsAt: nowMs + 2500,
        cleanup: () => {
          dim.remove();
          mask.remove();
        },
      });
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
      if (action.anchorId) {
        state.anchors.push({ line, dot, objectId: action.anchorId, fallbackX: action.x, fallbackY: action.y });
      }
      state.timed.push({
        endsAt: nowMs + 1800,
        cleanup: () => {
          line.remove();
          dot.remove();
        },
      });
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
          // Progress is driven by virtual time in animateStageTimed(), so
          // the stroke freezes on pause and lands correctly after a seek.
          state.draws.push({ el: p as SVGPathElement, len, startedAt: nowMs, durationMs: 800 });
        } catch {
          /* noop — path stays fully visible */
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
          cp.appendChild(r);
          svg.appendChild(cp);
          t.setAttribute('clip-path', `url(#${clipId})`);
          state.texts.push({ rect: r as unknown as SVGRectElement, targetW, startedAt: nowMs, durationMs: 520 });
        } catch {
          /* fallback cleanly if getBBox unavailable */
        }
      }
      break;
    }

    case 'wb_formula': {
      const fo = document.createElementNS(NS, 'foreignObject');
      const boxW = 380;
      const boxH = Math.max(54, Math.round(action.size * 2.8));
      const alignedLeft = action.align === 'left';
      fo.setAttribute('x', String(alignedLeft ? action.x : action.x - boxW / 2));
      fo.setAttribute('y', String(action.y - boxH / 2));
      fo.setAttribute('width', String(boxW));
      fo.setAttribute('height', String(boxH));
      const div = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
      div.setAttribute('style', `width:100%;height:100%;display:flex;align-items:center;justify-content:${alignedLeft ? 'flex-start' : 'center'};color:${action.color};font-size:${action.size}px;overflow:hidden;`);
      try {
        div.innerHTML = katex.renderToString(action.tex, { throwOnError: false, displayMode: true, strict: 'ignore' });
      } catch {
        div.textContent = action.tex;
      }
      fo.appendChild(div);
      svg.appendChild(fo);
      if (!reduced) {
        fo.setAttribute('opacity', '0');
        state.fades.push({ el: fo, startedAt: nowMs, durationMs: 700 });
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
      if (!instant) playSound(action.sound);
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
      vid.playsInline = true;
      vid.setAttribute('style', 'width:100%;height:100%;object-fit:cover;');
      fo.appendChild(vid);
      svg.appendChild(fo);
      state.videos.push({ el: vid, startedAt: nowMs });
      if (state.videosPaused) {
        try {
          vid.pause();
        } catch { /* noop */ }
      }
      break;
    }

    case 'wait_user':
      if (!instant) state.callbacks.onWaitUser?.(action);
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

/**
 * Advances everything that is driven by virtual (lesson) time rather than
 * wall-clock time: wb_draw/wb_text reveals, spotlight/laser expiry and
 * embedded-video position. Called every Player frame with the frozen-on-
 * pause sceneTime, so pause truly freezes the board and a seek lands on the
 * correct intermediate state (draws registered with their original start).
 */
export function animateStageTimed(state: StageState, nowMs: number): void {
  // Expired one-shot overlays (spotlight dim/mask, laser line/dot).
  for (let i = state.timed.length - 1; i >= 0; i--) {
    if (nowMs >= state.timed[i].endsAt) {
      const [item] = state.timed.splice(i, 1);
      item.cleanup();
    }
  }
  // Stroke reveals.
  for (let i = state.draws.length - 1; i >= 0; i--) {
    const d = state.draws[i];
    const p = d.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - d.startedAt) / d.durationMs));
    d.el.style.strokeDashoffset = String(d.len * (1 - easeValue(p, 'easeOutCubic')));
    if (p >= 1) state.draws.splice(i, 1);
  }
  // Text clip reveals.
  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    const p = t.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - t.startedAt) / t.durationMs));
    t.rect.setAttribute('width', String(t.targetW * easeValue(p, 'easeOutCubic')));
    if (p >= 1) state.texts.splice(i, 1);
  }
  // Opacity reveals (wb_formula).
  for (let i = state.fades.length - 1; i >= 0; i--) {
    const f = state.fades[i];
    const p = f.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - f.startedAt) / f.durationMs));
    f.el.setAttribute('opacity', String(easeValue(p, 'easeOutCubic')));
    if (p >= 1) state.fades.splice(i, 1);
  }
  // Videos: keep playhead aligned with virtual time (also corrects drift
  // and positions the video right after a seek once metadata has loaded).
  for (const v of state.videos) {
    const el = v.el;
    if (!Number.isFinite(el.duration) || el.duration <= 0 || el.readyState < 1) continue;
    const desired = Math.min(el.duration, Math.max(0, (nowMs - v.startedAt) / 1000));
    if (Math.abs(el.currentTime - desired) > 0.35) {
      try {
        el.currentTime = desired;
      } catch { /* seek not ready yet — next frame retries */ }
    }
  }
}

/**
 * Re-project 3D-anchored laser overlays onto their objects for this frame.
 * `project` maps a 3D object id to SVG coordinates, or null when the object
 * is behind the camera / missing (fallback static coords are kept).
 */
export function animateAnchors(
  state: StageState,
  project: (objectId: string) => { x: number; y: number } | null,
): void {
  for (let i = state.anchors.length - 1; i >= 0; i--) {
    const a = state.anchors[i];
    if (!a.line.isConnected) {
      state.anchors.splice(i, 1);
      continue;
    }
    const p = project(a.objectId);
    const x = p ? p.x : a.fallbackX;
    const y = p ? p.y : a.fallbackY;
    a.line.setAttribute('x2', String(x));
    a.line.setAttribute('y2', String(y));
    a.dot.setAttribute('cx', String(x));
    a.dot.setAttribute('cy', String(y));
  }
}

export function setStageVideosPaused(state: StageState, paused: boolean): void {
  state.videosPaused = paused;
  state.videos.forEach((v) => {
    try {
      if (paused) v.el.pause();
      else void v.el.play().catch(() => { /* autoplay may need a gesture */ });
    } catch { /* noop */ }
  });
}
