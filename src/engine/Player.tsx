import { useEffect, useRef, useState } from 'react';
import { TimelineClock, prefersReducedMotion } from './core/clock';
import {
  createStageState,
  destroyStageState,
  executeAction,
  animateMotions,
  animateAmbient,
  updateCameraViewBox,
  type TransitionKind,
} from './core/executor';
import { validateLesson, type Action, type Lesson, type Slide } from './core/schema';
import { ttsService } from '../services/ttsService';
import { logger } from '../services/logger';
import { renderCanvas } from './core/canvas';
import { QuizOverlay } from './player/QuizOverlay';
import type { ThreeStageController } from './core/threeStage';

type Mode = 'student' | 'teacher';
type WaitUserAction = Extract<Action, { type: 'wait_user' }>;

interface PlayerProps {
  lessonJson: unknown;
  mode?: Mode;
  onExit?: () => void;
  onFinish?: (slidesCompleted: number, totalSlides: number) => void;
}

const NS = 'http://www.w3.org/2000/svg';

function buildSlideBackdrop(svg: SVGSVGElement, slide: Slide) {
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
    for (let i = 0; i < 42; i++) {
      const s = document.createElementNS(NS, 'circle');
      const sx = ((i * 73 + 19) % (W + 80)) - 40;
      const sy = ((i * 137 + 31) % (H + 80)) - 40;
      s.setAttribute('cx', String(sx));
      s.setAttribute('cy', String(sy));
      s.setAttribute('r', String(i % 4 === 0 ? 1.4 : 0.85));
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

function createSvgElement(kind: Slide['content']['elements'][number]['kind']): SVGGraphicsElement {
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
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [waitingUser, setWaitingUser] = useState<WaitUserAction | null>(null);
  const [caption, setCaption] = useState<string>('');
  const [seek, setSeek] = useState(0);
  const [fadeOverlay, setFadeOverlay] = useState<{ opacity: number; ms: number; color: string }>({
    opacity: 0,
    ms: 350,
    color: '#050818',
  });
  const [stageFilter, setStageFilter] = useState<{ css: string; ms: number }>({
    css: 'none',
    ms: 0,
  });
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
  const goNextRef = useRef<() => void>(() => {});
  const pausedRef = useRef(false);
  const waitingRef = useRef(false);
  const sceneTimeRef = useRef(0);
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

  const clearTransitionTimers = () => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    transitionTimersRef.current = [];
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
      setStageTransitionStyle({
        transition: 'none',
        clipPath: 'circle(0% at 50% 50%)',
      });
      const t = window.setTimeout(() => {
        setStageTransitionStyle({
          transition: `clip-path ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          clipPath: 'circle(110% at 50% 50%)',
        });
      }, 24);
      transitionTimersRef.current.push(t);
    }
  };

  goNextRef.current = () => {
    if (!lesson) return;
    setSlideIdx((i) => {
      if (i >= lesson.slides.length - 1) return i;
      const dur = prefersReducedMotion() ? 0 : 320;
      setFadeOverlay({ opacity: 1, ms: dur, color: '#050818' });
      const t = window.setTimeout(() => {
        setFadeOverlay({ opacity: 0, ms: dur, color: '#050818' });
      }, dur + 40);
      transitionTimersRef.current.push(t);
      return i + 1;
    });
  };

  useEffect(() => {
    pausedRef.current = paused;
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
    clearTransitionTimers();
    setWaitingUser(null);
    setCaption('');
    setStageFilter({ css: 'none', ms: 0 });
    setStageTransitionStyle({});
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
    > = [];

    stageRef.current = createStageState(
      {
        onFilter: (css, ms) => setStageFilter({ css, ms }),
        onTransition: triggerTransition,
        onSpeechCaption: (text) => setCaption(text),
        onWaitUser: (act) => {
          clockRef.current?.pause();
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

    // Mount Three.js scene dynamically when background === 'webgl'
    if (slide.background === 'webgl' && webglMountRef.current) {
      const mountEl = webglMountRef.current;
      void import('./core/threeStage').then(({ ThreeStageController }) => {
        if (cancelled || !mountEl) return;
        threeCtrlRef.current?.dispose();
        const ctrl = new ThreeStageController(mountEl, slide.scene3d);
        ctrl.setPaused(pausedRef.current || waitingRef.current);
        pendingThreeActions.forEach((p) => {
          if (p.kind === 'cam') ctrl.applyCameraAction(p.action);
          else ctrl.applyPropAction(p.action);
        });
        pendingThreeActions.length = 0;
        threeCtrlRef.current = ctrl;
      });
    } else if (threeCtrlRef.current) {
      threeCtrlRef.current.dispose();
      threeCtrlRef.current = null;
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
        setSeek(s.progress);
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
        if (svgRef.current) {
          executeAction(stageRef.current, seg.action, svgRef.current, sceneTimeRef.current);
        }
      },
    );
    clockRef.current = clock;
    clock.load(slide);
    clock.play();
    setPaused(false);
    pausedRef.current = false;
    sceneTimeRef.current = 0;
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
        );
        animateMotions(stageRef.current, svgRef.current, virtualNow);
        animateAmbient(stageRef.current, virtualNow);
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
          renderCanvas(ctx, stageRef.current.canvas, virtualNow, {
            zoom: camPose.zoom,
            panX: camPose.panX,
            panY: camPose.panY,
            width: W,
            height: H,
          });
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
      threeCtrlRef.current?.dispose();
      threeCtrlRef.current = null;
      void ttsService.stop();
    };
  }, [lesson, slideIdx]);

  const togglePause = () => {
    if (!clockRef.current || waitingUser) return;
    if (paused) {
      clockRef.current.resume();
      setPaused(false);
    } else {
      clockRef.current.pause();
      setPaused(true);
    }
  };

  const handleContinueFromQuiz = () => {
    setWaitingUser(null);
    if (!paused && clockRef.current) {
      clockRef.current.resume();
    }
  };

  const restart = () => {
    clearTransitionTimers();
    finishedSlides.current.clear();
    setWaitingUser(null);
    setSlideIdx(0);
    setPaused(false);
    setFadeOverlay({ opacity: 1, ms: 350, color: '#050818' });
    const t = window.setTimeout(() => setFadeOverlay({ opacity: 0, ms: 350, color: '#050818' }), 380);
    transitionTimersRef.current.push(t);
    void ttsService.stop();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleScreenTap = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-control]')) return;
    if (pointerDownPosRef.current) {
      const dist = Math.hypot(
        e.clientX - pointerDownPosRef.current.x,
        e.clientY - pointerDownPosRef.current.y,
      );
      if (dist > 10) return; // Dragged 3D OrbitControls — do not pause
    }
    togglePause();
  };

  if (error) return <div style={{ padding: 24, color: '#f87171' }}>Ошибка JSON: {error}</div>;
  if (!lesson) return <div style={{ padding: 24, color: '#94a3b8' }}>Загрузка...</div>;

  const slide = lesson.slides[slideIdx];
  const isLast = slideIdx === lesson.slides.length - 1;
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
            onExit?.();
          }}
          style={iconBtn}
        >
          ✕
        </button>
      </div>

      {/* Stage Viewport */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', minHeight: 0 }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            filter: stageFilter.css,
            transition: `filter ${stageFilter.ms}ms ease`,
            ...stageTransitionStyle,
          }}
        >
          {/* Three.js WebGL layer (active when slide.background === 'webgl') */}
          <div
            ref={webglMountRef}
            style={{
              position: 'absolute',
              inset: 0,
              display: slide.background === 'webgl' ? 'block' : 'none',
            }}
          />

          {/* Unified 2D SVG + Canvas wrapper (rotated together by camera.rotate) */}
          <div
            ref={stageWrapRef}
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: slide.background === 'webgl' ? 'none' : 'auto',
              transformOrigin: '50% 50%',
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
        </div>

        {/* Live speech subtitle bar */}
        {caption && !waitingUser && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              right: 12,
              bottom: 10,
              padding: '7px 12px',
              borderRadius: 10,
              background: 'rgba(5, 8, 24, 0.78)',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              fontSize: 12,
              lineHeight: 1.35,
              color: '#f1f5f9',
              textAlign: 'center',
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            {caption}
          </div>
        )}

        {/* Transition black/color overlay */}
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

        {/* Pause overlay (solid rgba without backdropFilter for MIUI/WebGL FPS) */}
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
      </div>

      {/* Bottom Controls */}
      <div
        style={{
          background: 'rgba(5,8,24,.9)',
          borderTop: '1px solid rgba(99,116,168,.2)',
          zIndex: 4,
        }}
      >
        <div style={{ height: 3, background: 'rgba(255,255,255,.06)' }}>
          <div
            style={{
              height: '100%',
              width: `${seek * 100}%`,
              background: 'linear-gradient(90deg,#22d3ee,#a78bfa)',
              transition: 'width .1s',
            }}
          />
        </div>
        <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          {!isStudent && (
            <>
              <button
                data-control
                disabled={slideIdx === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((i) => Math.max(0, i - 1));
                }}
                style={{ ...iconBtn, opacity: slideIdx === 0 ? 0.4 : 1 }}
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
              >
                →
              </button>
              <div style={{ fontSize: 11, color: '#94a3b8', marginLeft: 6 }}>
                Слайд {slideIdx + 1}/{lesson.slides.length}
                {slide.background === 'webgl' ? ' · 3D' : ''}
              </div>
            </>
          )}
          {isStudent && (
            <>
              <button
                data-control
                onClick={(e) => {
                  e.stopPropagation();
                  restart();
                }}
                style={{ ...iconBtn, fontSize: 14 }}
                title="Повторить"
              >
                ↻
              </button>
              <div style={{ flex: 1, fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
                {waitingUser
                  ? 'ответьте на вопрос'
                  : paused
                    ? 'тап — продолжить'
                    : slide.background === 'webgl'
                      ? 'пальцем — крутить 3D · тап — пауза'
                      : 'тап — пауза'}
              </div>
            </>
          )}
          {!isStudent && (
            <button
              data-control
              onClick={(e) => {
                e.stopPropagation();
                restart();
              }}
              style={{ ...iconBtn, marginLeft: 'auto', fontSize: 14 }}
              title="Повторить"
            >
              ↻
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 8,
  background: 'rgba(255,255,255,.06)',
  border: '1px solid rgba(99,116,168,.3)',
  color: '#e2e8f0',
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 16,
  minWidth: 40,
};
