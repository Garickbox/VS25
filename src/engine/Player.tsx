import React, { useEffect, useRef, useState } from 'react';
import { validateLesson, type Action, type Lesson } from './core/schema';
import {
  TimelineClock,
  prefersReducedMotion,
  type ClockSnapshot,
} from './core/clock';
import {
  animateAmbient,
  animateAnchors,
  animateMotions,
  animateStageTimed,
  setStageVideosPaused,
  createStageState,
  destroyStageState,
  executeAction,
  updateCameraViewBox,
  unlockAudio,
  type FilterValues,
  type TransitionKind,
} from './core/executor';
import { renderCanvas } from './core/canvas';
import type { ThreeStageController } from './core/threeStage';
import { QuizOverlay } from './player/QuizOverlay';
import { LabWidget } from './player/LabWidget';
import { ttsService } from '../services/ttsService';
import { loadTtsSettings, saveTtsSettings } from '../services/settings';
import { logger } from '../services/logger';

type WaitUserAction = Extract<Action, { type: 'wait_user' }>;

export interface PlayerProps {
  lessonJson: unknown;
  mode?: 'student' | 'teacher';
  onExit?: () => void;
  onFinish?: (slidesCompleted: number, totalSlides: number) => void;
}

const NS = 'http://www.w3.org/2000/svg';

const DEFAULT_FILTER: FilterValues = {
  invert: 0,
  hue: 0,
  saturate: 1,
  brightness: 1,
  contrast: 1,
  blur: 0,
  css: 'none',
  durationMs: 0,
};

let threeModulePromise: Promise<typeof import('./core/threeStage')> | null = null;
function loadThreeModule() {
  if (!threeModulePromise) {
    threeModulePromise = import('./core/threeStage');
  }
  return threeModulePromise;
}

function preloadWithSettings(text: string): void {
  const t = loadTtsSettings();
  ttsService.preloadNext(text, t.voiceId, t.speed, {
    pitchSemitones: t.pitchSemitones,
    timbre: t.timbre,
    deHiss: t.deHiss,
  });
}

const TTS_SPEED_PRESETS = [0.9, 1.0, 1.12, 1.25, 1.4];

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildSlideBackdrop(svg: SVGSVGElement, slide: Lesson['slides'][number]) {
  const W = slide.content.width;
  const H = slide.content.height;
  if (slide.background === 'webgl' || slide.background === 'none') return;

  const g = document.createElementNS(NS, 'g');
  g.setAttribute('data-bg', '1');
  g.setAttribute('pointer-events', 'none');

  if (slide.background === 'sky') {
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('x', '-120');
    bg.setAttribute('y', '-120');
    bg.setAttribute('width', String(W + 240));
    bg.setAttribute('height', String(H + 240));
    bg.setAttribute('fill', 'url(#bg-sky-grad)');
    g.appendChild(bg);
  } else if (slide.background === 'stars') {
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('x', '-120');
    bg.setAttribute('y', '-120');
    bg.setAttribute('width', String(W + 240));
    bg.setAttribute('height', String(H + 240));
    bg.setAttribute('fill', '#040818');
    g.appendChild(bg);
    for (let i = 0; i < 48; i++) {
      const s = document.createElementNS(NS, 'circle');
      const sx = ((i * 73 + 19) % (W + 80)) - 40;
      const sy = ((i * 137 + 31) % (H + 80)) - 40;
      s.setAttribute('cx', String(sx));
      s.setAttribute('cy', String(sy));
      s.setAttribute('r', String(i % 4 === 0 ? 1.45 : 0.85));
      s.setAttribute('fill', i % 5 === 0 ? '#bae6fd' : '#ffffff');
      s.setAttribute('opacity', String(0.35 + (i % 5) * 0.12));
      g.appendChild(s);
    }
  } else if (slide.background === 'grid') {
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('x', '-120');
    bg.setAttribute('y', '-120');
    bg.setAttribute('width', String(W + 240));
    bg.setAttribute('height', String(H + 240));
    bg.setAttribute('fill', '#050b1c');
    g.appendChild(bg);
    const grid = document.createElementNS(NS, 'rect');
    grid.setAttribute('x', '-120');
    grid.setAttribute('y', '-120');
    grid.setAttribute('width', String(W + 240));
    grid.setAttribute('height', String(H + 240));
    grid.setAttribute('fill', 'url(#bg-grid-pat)');
    g.appendChild(grid);
  }
  svg.appendChild(g);
}

function createSvgElement(
  kind: Lesson['slides'][number]['content']['elements'][number]['kind'],
): SVGGraphicsElement {
  switch (kind) {
    case 'circle':
      return document.createElementNS(NS, 'circle') as SVGCircleElement;
    case 'rect':
      return document.createElementNS(NS, 'rect') as SVGRectElement;
    case 'text':
      return document.createElementNS(NS, 'text') as SVGTextElement;
    case 'ellipse':
      return document.createElementNS(NS, 'ellipse') as SVGEllipseElement;
    case 'line':
      return document.createElementNS(NS, 'line') as SVGLineElement;
    case 'polygon':
      return document.createElementNS(NS, 'polygon') as SVGPolygonElement;
    case 'group':
      return document.createElementNS(NS, 'g') as SVGGElement;
    default:
      return document.createElementNS(NS, 'path') as SVGPathElement;
  }
}

export function OpenMAICPlayer({ lessonJson, mode = 'student', onExit, onFinish }: PlayerProps) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [restartSeq, setRestartSeq] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [ttsSpeed, setTtsSpeed] = useState<number>(() => loadTtsSettings().speed);
  const [waitingUser, setWaitingUser] = useState<WaitUserAction | null>(null);
  const [caption, setCaption] = useState<string>('');
  const [clockSnap, setClockSnap] = useState<Pick<ClockSnapshot, 'progress' | 'elapsedMs' | 'totalMs'>>({
    progress: 0,
    elapsedMs: 0,
    totalMs: 1,
  });
  const [fadeOverlay, setFadeOverlay] = useState<{ opacity: number; ms: number; color: string }>({
    opacity: 0,
    ms: 350,
    color: '#050818',
  });
  const [irisOverlay, setIrisOverlay] = useState<{ active: boolean; pct: number; color: string }>({
    active: false,
    pct: 120,
    color: '#050818',
  });
  const [stageFilter, setStageFilter] = useState<FilterValues>(DEFAULT_FILTER);
  const [stageTransitionStyle, setStageTransitionStyle] = useState<React.CSSProperties>({});

  const finishedSlides = useRef<Set<number>>(new Set());
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const webglMountRef = useRef<HTMLDivElement>(null);
  const threeCtrlRef = useRef<ThreeStageController | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef<TimelineClock | null>(null);
  const stageRef = useRef(createStageState());
  const rafRef = useRef<number | null>(null);
  const irisRafRef = useRef<number | null>(null);
  const goNextRef = useRef<() => void>(() => {});
  const pausedRef = useRef(false);
  const waitingRef = useRef(false);
  const isWebglRef = useRef(false);
  const sceneTimeRef = useRef(0);
  /** Target of a pending intra-slide seek, consumed by the slide effect. */
  const pendingSeekRef = useRef<number | null>(null);
  const seekWasPausedRef = useRef(false);
  const lastFramePerfRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const transitionTimersRef = useRef<number[]>([]);

  useEffect(() => {
    try {
      setLesson(validateLesson(lessonJson));
      setSlideIdx(0);
      finishedSlides.current.clear();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [lessonJson]);

  // Dispose persistent WebGL renderer strictly when unmounting Player
  useEffect(() => {
    return () => {
      threeCtrlRef.current?.dispose();
      threeCtrlRef.current = null;
      void ttsService.stop();
    };
  }, []);

  const clearTransitionTimers = () => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    transitionTimersRef.current = [];
    if (irisRafRef.current) {
      cancelAnimationFrame(irisRafRef.current);
      irisRafRef.current = null;
    }
  };

  const triggerTransition = (kind: TransitionKind, durationMs: number, color: string) => {
    clearTransitionTimers();
    const dur = prefersReducedMotion() ? 0 : durationMs;
    if (dur <= 0) return;

    if (kind === 'fade-black') {
      const half = Math.max(80, Math.round(dur / 2));
      setFadeOverlay({ opacity: 1, ms: half, color });
      const t = window.setTimeout(() => {
        setFadeOverlay({ opacity: 0, ms: half, color });
      }, half);
      transitionTimersRef.current.push(t);
    } else if (kind === 'whip-pan') {
      if (isWebglRef.current) {
        threeCtrlRef.current?.pulseFov(18, dur);
        setFadeOverlay({ opacity: 0.45, ms: Math.max(80, Math.round(dur / 3)), color: '#050818' });
        const t = window.setTimeout(() => {
          setFadeOverlay({ opacity: 0, ms: Math.max(100, Math.round((dur * 2) / 3)), color: '#050818' });
        }, Math.max(80, Math.round(dur / 3)));
        transitionTimersRef.current.push(t);
        return;
      }
      const half = Math.max(80, Math.round(dur / 2));
      setStageTransitionStyle({
        transition: `transform ${half}ms cubic-bezier(0.7, 0, 0.3, 1), opacity ${half}ms ease`,
        transform: 'translateX(-14%) scale(1.06)',
        opacity: 0.25,
      });
      const t1 = window.setTimeout(() => {
        setStageTransitionStyle({
          transition: 'none',
          transform: 'translateX(14%) scale(1.06)',
          opacity: 0.25,
        });
        const t2 = window.setTimeout(() => {
          setStageTransitionStyle({
            transition: `transform ${half}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${half}ms ease`,
            transform: 'translateX(0%) scale(1)',
            opacity: 1,
          });
        }, 20);
        transitionTimersRef.current.push(t2);
      }, half);
      transitionTimersRef.current.push(t1);
    } else if (kind === 'dolly-zoom') {
      if (isWebglRef.current) {
        threeCtrlRef.current?.pulseFov(22, dur);
        return;
      }
      const half = Math.max(100, Math.round(dur / 2));
      setStageTransitionStyle({
        transition: `transform ${half}ms ease-in-out`,
        transform: 'scale(1.16)',
      });
      const t = window.setTimeout(() => {
        setStageTransitionStyle({
          transition: `transform ${half}ms ease-out`,
          transform: 'scale(1)',
        });
      }, half);
      transitionTimersRef.current.push(t);
    } else if (kind === 'iris') {
      // Safe overlay radial iris — never sets clipPath on WebGL canvas ancestors
      const start = performance.now();
      setIrisOverlay({ active: true, pct: 0, color });
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        const pct = Math.round(eased * 135);
        if (p >= 1) {
          setIrisOverlay({ active: false, pct: 135, color });
          irisRafRef.current = null;
          return;
        }
        setIrisOverlay({ active: true, pct, color });
        irisRafRef.current = requestAnimationFrame(step);
      };
      irisRafRef.current = requestAnimationFrame(step);
    }
  };

  goNextRef.current = () => {
    if (!lesson) return;
    void ttsService.stop();
    setSlideIdx((i) => (i >= lesson.slides.length - 1 ? i : i + 1));
  };

  useEffect(() => {
    pausedRef.current = paused;
    if (stageRef.current) setStageVideosPaused(stageRef.current, paused || Boolean(waitingUser));
    threeCtrlRef.current?.setPaused(paused || Boolean(waitingUser));
  }, [paused, waitingUser]);

  useEffect(() => {
    waitingRef.current = Boolean(waitingUser);
  }, [waitingUser]);

  useEffect(() => {
    if (!lesson || !svgRef.current) return;
    const slide = lesson.slides[slideIdx];
    if (!slide) return;

    let cancelled = false;
    const isWebgl = slide.background === 'webgl';
    isWebglRef.current = isWebgl;

    clearTransitionTimers();
    setWaitingUser(null);
    setCaption('');
    setWebglError(null);
    setStageFilter(DEFAULT_FILTER);
    setStageTransitionStyle({});
    setFadeOverlay({ opacity: 0, ms: 220, color: '#050818' });
    setIrisOverlay({ active: false, pct: 120, color: '#050818' });
    if (stageWrapRef.current) stageWrapRef.current.style.transform = '';

    const svg = svgRef.current;
    svg.innerHTML = '';
    const W = slide.content.width;
    const H = slide.content.height;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = [
      '<filter id="glow-soft"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
      '<linearGradient id="bg-sky-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#07142e"/><stop offset="65%" stop-color="#0f294a"/><stop offset="100%" stop-color="#050818"/></linearGradient>',
      '<pattern id="bg-grid-pat" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(56,189,248,0.12)" stroke-width="0.7"/></pattern>',
    ].join('');
    svg.appendChild(defs);
    buildSlideBackdrop(svg, slide);

    destroyStageState(stageRef.current);
    const pendingThreeActions: Array<
      | { kind: 'cam'; action: Extract<Action, { type: 'camera' | 'scene3d_camera' }> }
      | { kind: 'prop'; action: Extract<Action, { type: 'scene3d_prop' }> }
      | { kind: 'exposure'; val: number }
    > = [];

    stageRef.current = createStageState(
      {
        onFilter: (fv) => {
          setStageFilter(fv);
          if (isWebgl) {
            const exp = 1.15 * fv.brightness * (0.9 + fv.contrast * 0.1);
            if (threeCtrlRef.current) threeCtrlRef.current.setExposure(exp);
            else pendingThreeActions.push({ kind: 'exposure', val: exp });
          }
        },
        onTransition: triggerTransition,
        onSpeechCaption: (text) => setCaption(text),
        onWaitUser: (act) => {
          clockRef.current?.pause();
          void ttsService.pausePlayback();
          setWaitingUser(act);
        },
        onScene3dCamera: (act) => {
          if (threeCtrlRef.current) threeCtrlRef.current.applyCameraAction(act);
          else pendingThreeActions.push({ kind: 'cam', action: act });
        },
        onScene3dProp: (act) => {
          if (threeCtrlRef.current) threeCtrlRef.current.applyPropAction(act);
          else pendingThreeActions.push({ kind: 'prop', action: act });
        },
      },
      slide.scene3d?.fov ?? 48,
    );

    // Persistent single ThreeStageController reused across all 3D slides
    if (isWebgl && webglMountRef.current) {
      const mountEl = webglMountRef.current;
      loadThreeModule()
        .then(({ ThreeStageController }) => {
          if (cancelled || !mountEl) return;
          if (!threeCtrlRef.current) {
            threeCtrlRef.current = new ThreeStageController(mountEl, slide.scene3d);
          } else {
            threeCtrlRef.current.loadScene(slide.scene3d);
          }
          const ctrl = threeCtrlRef.current;
          ctrl.setPaused(pausedRef.current || waitingRef.current);
          pendingThreeActions.forEach((p) => {
            if (p.kind === 'cam') ctrl.applyCameraAction(p.action);
            else if (p.kind === 'prop') ctrl.applyPropAction(p.action);
            else ctrl.setExposure(p.val);
          });
          pendingThreeActions.length = 0;
        })
        .catch((err) => {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : String(err);
          logger.error('Player', 'WebGL init error', msg);
          setWebglError('3D-сцена недоступна на этом устройстве');
        });
    } else if (threeCtrlRef.current) {
      threeCtrlRef.current.setActive(false);
    }

    // Build SVG elements with parentId and data-layer support
    const createdNodes = new Map<string, SVGGraphicsElement>();
    slide.content.elements.forEach((el) => {
      const node = createSvgElement(el.kind);
      Object.entries(el.attrs).forEach(([k, v]) => {
        if (k === 'text' && node instanceof SVGTextElement) node.textContent = String(v);
        else if (k === 'layer') node.setAttribute('data-layer', String(v));
        else node.setAttribute(k, String(v));
      });
      node.setAttribute('id', el.id);
      if (isWebgl && el.kind === 'text' && !el.attrs.stroke) {
        node.setAttribute('stroke', '#050818');
        node.setAttribute('stroke-width', '3');
        node.setAttribute('paint-order', 'stroke fill');
        node.setAttribute('stroke-linejoin', 'round');
      }
      createdNodes.set(el.id, node);
      stageRef.current.elements.set(el.id, node);
    });
    slide.content.elements.forEach((el) => {
      const node = createdNodes.get(el.id);
      if (!node) return;
      const parent = el.parentId ? createdNodes.get(el.parentId) : null;
      (parent ?? svg).appendChild(node);
    });

    logger.info('Player', 'slide loaded', `idx=${slideIdx} id=${slide.id} bg=${slide.background}`);
    if (clockRef.current) clockRef.current.destroy();
    const clock = new TimelineClock(
      (s) => {
        setClockSnap({ progress: s.progress, elapsedMs: s.elapsedMs, totalMs: s.totalMs });
        if (s.status === 'ended' && !finishedSlides.current.has(slideIdx)) {
          finishedSlides.current.add(slideIdx);
          if (slideIdx === lesson.slides.length - 1) {
            onFinishRef.current?.(lesson.slides.length, lesson.slides.length);
          } else {
            const t = window.setTimeout(() => goNextRef.current(), 650);
            transitionTimersRef.current.push(t);
          }
        }
      },
      (seg) => {
        logger.info('Player', 'action', seg.action.type);
        if (seg.action.type === 'speech') {
          const curIdx = slide.actions.indexOf(seg.action);
          if (curIdx >= 0) {
            const nextSpeech = slide.actions.slice(curIdx + 1).find((a) => a.type === 'speech');
            if (nextSpeech && nextSpeech.type === 'speech') {
              preloadWithSettings(nextSpeech.text);
            }
          }
        }
        if (svgRef.current) {
          return executeAction(stageRef.current, seg.action, svgRef.current, sceneTimeRef.current);
        }
        return undefined;
      },
    );
    clockRef.current = clock;
    clock.load(slide);
    // Intra-slide seek: rebuild the visual state by replaying every action
    // that starts before the target instantly (silent), then continue.
    const seekTarget = pendingSeekRef.current;
    pendingSeekRef.current = null;
    const resumePaused = seekTarget !== null && seekWasPausedRef.current;
    seekWasPausedRef.current = false;
    if (seekTarget !== null && svgRef.current) {
      const passed = clock.seekTo(seekTarget);
      passed.forEach((seg) => {
        if (svgRef.current) {
          executeAction(stageRef.current, seg.action, svgRef.current, seg.startMs, { instant: true });
        }
      });
    }
    const firstSpeech = slide.actions.find((a) => a.type === 'speech');
    if (seekTarget === null && firstSpeech && firstSpeech.type === 'speech') {
      preloadWithSettings(firstSpeech.text);
    }
    // Don't gate the clock on stop() roundtrip: speakAndAwait already waits its stopChain.
    void ttsService.stop().catch(() => {});
    if (!cancelled && !resumePaused) clock.play();
    setPaused(resumePaused);
    pausedRef.current = resumePaused;
    sceneTimeRef.current = seekTarget ?? 0;
    lastFramePerfRef.current = performance.now();

    const loop = (nowPerf: number) => {
      if (cancelled) return;
      const dt = Math.min(100, Math.max(0, nowPerf - lastFramePerfRef.current));
      lastFramePerfRef.current = nowPerf;
      if (!pausedRef.current && !waitingRef.current) {
        sceneTimeRef.current += dt;
      }
      const virtualNow = sceneTimeRef.current;

      let camPose = stageRef.current.camera.current;
      if (svgRef.current) {
        camPose = updateCameraViewBox(
          stageRef.current,
          svgRef.current,
          W,
          H,
          virtualNow,
          stageWrapRef.current,
          isWebgl,
        );
        animateMotions(stageRef.current, svgRef.current, virtualNow);
        animateAmbient(stageRef.current, virtualNow);
        animateStageTimed(stageRef.current, virtualNow);
        if (stageRef.current.anchors.length && threeCtrlRef.current) {
          const ctrl = threeCtrlRef.current;
          animateAnchors(stageRef.current, (id) => {
            const p = ctrl.projectObject(id);
            return p ? { x: p.x * W, y: p.y * H } : null;
          });
        }
      }

      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const cw = Math.round(W * dpr);
          const ch = Math.round(H * dpr);
          if (canvasRef.current.width !== cw || canvasRef.current.height !== ch) {
            canvasRef.current.width = cw;
            canvasRef.current.height = ch;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderCanvas(
            ctx,
            stageRef.current.canvas,
            virtualNow,
            isWebgl
              ? { zoom: 1, panX: 0, panY: 0, width: W, height: H }
              : {
                  zoom: camPose.zoom,
                  panX: camPose.panX,
                  panY: camPose.panY,
                  width: W,
                  height: H,
                },
          );
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      clearTransitionTimers();
      clock.destroy();
      destroyStageState(stageRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      void ttsService.stop();
    };
  }, [lesson, slideIdx, restartSeq]);

  const togglePause = () => {
    if (!clockRef.current || waitingUser) return;
    if (paused) {
      void ttsService.resumePlayback();
      clockRef.current.resume();
      setPaused(false);
    } else {
      clockRef.current.pause();
      void ttsService.pausePlayback();
      setPaused(true);
    }
  };

  const handleContinueFromQuiz = () => {
    setWaitingUser(null);
    if (!paused && clockRef.current) {
      void ttsService.resumePlayback();
      clockRef.current.resume();
    }
  };

  const restart = () => {
    clearTransitionTimers();
    finishedSlides.current.clear();
    setWaitingUser(null);
    void ttsService.stop();
    setSlideIdx(0);
    setRestartSeq((n) => n + 1);
    setPaused(false);
  };

  /** Rewind/forward inside the current slide by rebuilding it at `targetMs`. */
  const seekToMs = (targetMs: number) => {
    if (!lesson) return;
    const clamped = Math.max(0, Math.min(targetMs, clockSnap.totalMs));
    pendingSeekRef.current = clamped;
    seekWasPausedRef.current = paused;
    finishedSlides.current.delete(slideIdx);
    setWaitingUser(null);
    setRestartSeq((n) => n + 1);
  };

  const stepSlide = (delta: number) => {
    if (!lesson) return;
    void ttsService.stop();
    setSlideIdx((i) => Math.max(0, Math.min(lesson.slides.length - 1, i + delta)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    unlockAudio();
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleScreenTap = (e: React.MouseEvent) => {
    if (isWebglRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-control]')) return;
    if (pointerDownPosRef.current) {
      const dist = Math.hypot(
        e.clientX - pointerDownPosRef.current.x,
        e.clientY - pointerDownPosRef.current.y,
      );
      if (dist > 10) return;
    }
    togglePause();
  };

  if (error) return <div style={{ padding: 24, color: '#f87171' }}>Ошибка JSON: {error}</div>;
  if (!lesson) return <div style={{ padding: 24, color: '#94a3b8' }}>Загрузка...</div>;

  const slide = lesson.slides[slideIdx];
  const isLast = slideIdx === lesson.slides.length - 1;
  const isWebgl = slide.background === 'webgl';
  const isStudent = mode === 'student';

  return (
    <div
      onPointerDown={handlePointerDown}
      onClick={handleScreenTap}
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: '#050818',
        color: '#e2e8f0',
        cursor: paused ? 'pointer' : 'default',
        userSelect: 'none',
      }}
    >
      {/* Top HUD */}
      <div
        style={{
          padding: '8px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'rgba(5,8,24,.88)',
          borderBottom: '1px solid rgba(99,116,168,.2)',
          zIndex: 4,
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: '#e2e8f0',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
            }}
          >
            {slide.title} · {slideIdx + 1}/{lesson.slides.length}
          </div>
          {slide.subtitle && (
            <div
              style={{
                fontSize: 10,
                color: '#38bdf8',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
              }}
            >
              {slide.subtitle}
            </div>
          )}
        </div>
        <button
          data-control
          onClick={(e) => {
            e.stopPropagation();
            void ttsService.stop();
            onExit?.();
          }}
          style={iconBtn}
        >
          ✕
        </button>
      </div>

      {/* Stage Viewport */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', minHeight: 0, isolation: 'isolate' }}>
        {/* Persistent Three.js WebGL layer — NEVER uses display:none, clipPath, or CSS filter on self/parent */}
        <div
          ref={webglMountRef}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: isWebgl ? 1 : -1,
            visibility: isWebgl ? 'visible' : 'hidden',
            opacity: isWebgl ? 1 : 0,
            pointerEvents: isWebgl ? 'auto' : 'none',
          }}
        />

        {/* Safe WebGL filter overlays (invert / hue) without breaking hardware canvas compositing */}
        {isWebgl && stageFilter.invert > 0.05 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: '#ffffff',
              mixBlendMode: 'difference',
              opacity: stageFilter.invert,
              transition: `opacity ${stageFilter.durationMs}ms ease`,
              pointerEvents: 'none',
              zIndex: 2,
            }}
          />
        )}
        {isWebgl && Math.abs(stageFilter.hue) > 5 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `hsl(${((stageFilter.hue % 360) + 360) % 360}, 85%, 52%)`,
              mixBlendMode: 'color',
              opacity: 0.34,
              transition: `opacity ${stageFilter.durationMs}ms ease`,
              pointerEvents: 'none',
              zIndex: 2,
            }}
          />
        )}

        {/* Unified 2D SVG + Canvas wrapper */}
        <div
          ref={stageWrapRef}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: isWebgl ? 'none' : 'auto',
            transformOrigin: '50% 50%',
            filter: !isWebgl ? stageFilter.css : undefined,
            transition: !isWebgl ? `filter ${stageFilter.durationMs}ms ease` : undefined,
            ...(!isWebgl ? stageTransitionStyle : {}),
            zIndex: 3,
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${slide.content.width} ${slide.content.height}`}
            preserveAspectRatio="xMidYMid meet"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              display: 'block',
              pointerEvents: 'none',
            }}
          />
          <canvas
            ref={canvasRef}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* WebGL graceful fallback notice if GPU unavailable */}
        {isWebgl && webglError && (
          <div
            style={{
              position: 'absolute',
              top: 46,
              left: 12,
              right: 12,
              padding: '6px 10px',
              borderRadius: 8,
              background: 'rgba(127, 29, 29, 0.72)',
              color: '#fecaca',
              fontSize: 11,
              textAlign: 'center',
              pointerEvents: 'none',
              zIndex: 4,
            }}
          >
            {webglError}
          </div>
        )}



        {/* Transition black/color fade overlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: fadeOverlay.color,
            opacity: fadeOverlay.opacity,
            transition: `opacity ${fadeOverlay.ms}ms ease`,
            pointerEvents: 'none',
            zIndex: 8,
          }}
        />

        {/* Safe iris transition overlay */}
        {irisOverlay.active && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(circle at 50% 50%, transparent ${irisOverlay.pct}%, ${irisOverlay.color} ${irisOverlay.pct + 4}%)`,
              pointerEvents: 'none',
              zIndex: 9,
            }}
          />
        )}

        {/* Pause overlay */}
        {paused && !waitingUser && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(5, 8, 24, 0.62)',
              zIndex: 12,
            }}
          >
            <div style={{ fontSize: 64, opacity: 0.92 }}>⏸</div>
          </div>
        )}

        {/* Interactive wait_user / quiz card */}
        {waitingUser && (
          <QuizOverlay action={waitingUser} onContinue={handleContinueFromQuiz} />
        )}
        <LabWidget />
      </div>

      {/* Dedicated subtitle bar (fixed height prevents WebGL resize jitter and stage overlap) */}
      <div
        style={{
          height: 44,
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(5, 8, 24, 0.94)',
          borderTop: '1px solid rgba(56, 189, 248, 0.16)',
          zIndex: 4,
          overflow: 'hidden',
        }}
      >
        {caption && !waitingUser ? (
          <div
            style={{
              fontSize: 11.5,
              lineHeight: 1.28,
              color: '#f1f5f9',
              textAlign: 'center',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {caption}
          </div>
        ) : (
          <div style={{ fontSize: 11, color: '#475569' }}>
            {waitingUser ? 'Ожидается ответ ученика…' : ''}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div
        style={{
          background: 'rgba(5,8,24,.92)',
          borderTop: '1px solid rgba(99,116,168,.2)',
          zIndex: 4,
        }}
      >
        <div
          style={{ padding: '2px 12px 0' }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(clockSnap.progress * 1000)}
            onChange={(e) => seekToMs((Number(e.target.value) / 1000) * clockSnap.totalMs)}
            style={{ width: '100%', height: 22, accentColor: '#22d3ee', cursor: 'pointer' }}
            title="Перемотка внутри слайда"
            aria-label="Перемотка внутри слайда"
          />
        </div>
        <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            data-control
            onClick={(e) => {
              e.stopPropagation();
              seekToMs(clockSnap.elapsedMs - 5000);
            }}
            style={{ ...iconBtn, fontSize: 11, minWidth: 42 }}
            title="Назад на 5 секунд"
          >
            −5с
          </button>
          <button
            data-control
            onClick={(e) => {
              e.stopPropagation();
              seekToMs(clockSnap.elapsedMs + 5000);
            }}
            style={{ ...iconBtn, fontSize: 11, minWidth: 42 }}
            title="Вперёд на 5 секунд"
          >
            +5с
          </button>
          <button
            data-control
            disabled={slideIdx === 0}
            onClick={(e) => {
              e.stopPropagation();
              stepSlide(-1);
            }}
            style={{ ...iconBtn, opacity: slideIdx === 0 ? 0.4 : 1 }}
            title="Назад"
          >
            ←
          </button>
          <button
            data-control
            disabled={Boolean(waitingUser)}
            onClick={(e) => {
              e.stopPropagation();
              togglePause();
            }}
            style={{ ...iconBtn, opacity: waitingUser ? 0.4 : 1 }}
            title={paused ? 'Продолжить' : 'Пауза'}
          >
            {paused ? '▶' : '⏸'}
          </button>
          <button
            data-control
            disabled={isLast}
            onClick={(e) => {
              e.stopPropagation();
              goNextRef.current();
            }}
            style={{ ...iconBtn, opacity: isLast ? 0.4 : 1 }}
            title="Дальше"
          >
            →
          </button>
          <div style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11, color: '#94a3b8' }}>
            <div style={{ fontWeight: 700, color: '#cbd5e1' }}>
              {slideIdx + 1}/{lesson.slides.length} · {formatTime(clockSnap.elapsedMs)} / {formatTime(clockSnap.totalMs)}
              {isWebgl ? ' · 3D' : ''}
            </div>
            {isStudent && (
              <div style={{ fontSize: 10, color: '#64748b' }}>
                {waitingUser
                  ? 'ответьте на вопрос'
                  : paused
                    ? 'тап — продолжить'
                    : isWebgl
                      ? 'пальцем — крутить 3D'
                      : 'тап — пауза'}
              </div>
            )}
          </div>
          <button
            data-control
            onClick={(e) => {
              e.stopPropagation();
              const cur = loadTtsSettings();
              const next = TTS_SPEED_PRESETS.find((s) => s > cur.speed + 0.01) ?? TTS_SPEED_PRESETS[0];
              saveTtsSettings({ ...cur, speed: next });
              setTtsSpeed(next);
            }}
            style={{ ...iconBtn, fontSize: 12, minWidth: 52 }}
            title="Скорость речи (применится со следующей фразы)"
          >
            {ttsSpeed.toFixed(2).replace(/\.?0+$/, '')}×
          </button>
          <button
            data-control
            onClick={(e) => {
              e.stopPropagation();
              restart();
            }}
            style={{ ...iconBtn, fontSize: 14 }}
            title="С начала"
          >
            ↻
          </button>
        </div>
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  padding: '8px 11px',
  borderRadius: 8,
  background: 'rgba(255,255,255,.06)',
  border: '1px solid rgba(99,116,168,.3)',
  color: '#e2e8f0',
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 15,
  minWidth: 38,
};
