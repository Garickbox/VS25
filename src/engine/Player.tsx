import { useEffect, useRef, useState } from 'react';
import { TimelineClock, type ClockSnapshot } from './core/clock';
import { createStageState, executeAction, animateMotions, animateAmbient } from './core/executor';
import { validateLesson, type Lesson } from './core/schema';
import { ttsService } from '../services/ttsService';
import { logger } from '../services/logger';
import { renderCanvas } from './core/canvas';

type Mode = 'student' | 'teacher';

interface PlayerProps {
  lessonJson: unknown;
  mode?: Mode;
  onExit?: () => void;
  onFinish?: (slidesCompleted: number, totalSlides: number) => void;
}

export function OpenMAICPlayer({ lessonJson, mode = 'student', onExit, onFinish }: PlayerProps) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [snap, setSnap] = useState<ClockSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [seek, setSeek] = useState(0);
  const [fade, setFade] = useState(0);
  const finishedSlides = useRef<Set<number>>(new Set());
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef<TimelineClock | null>(null);
  const stageRef = useRef(createStageState());
  const rafRef = useRef<number | null>(null);
  const goNextRef = useRef<() => void>(() => {});

  useEffect(() => {
    try { setLesson(validateLesson(lessonJson)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [lessonJson]);

  // Переход на следующий слайд (пересоздаётся при смене lesson)
  goNextRef.current = () => {
    if (!lesson) return;
    setSlideIdx((i) => {
      if (i >= lesson.slides.length - 1) return i;
      setFade(1);
      setTimeout(() => setFade(0), 400);
      return i + 1;
    });
  };

  useEffect(() => {
    if (!lesson || !svgRef.current) return;
    const slide = lesson.slides[slideIdx];
    if (!slide) return;
    const svg = svgRef.current;
    svg.innerHTML = '';
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = '<filter id="glow-soft"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
    svg.appendChild(defs);
    stageRef.current = createStageState();

    slide.content.elements.forEach((el) => {
      const NS = 'http://www.w3.org/2000/svg';
      let node: SVGGraphicsElement;
      if (el.kind === 'circle') node = document.createElementNS(NS, 'circle') as SVGCircleElement;
      else if (el.kind === 'rect') node = document.createElementNS(NS, 'rect') as SVGRectElement;
      else if (el.kind === 'text') node = document.createElementNS(NS, 'text') as SVGTextElement;
      else node = document.createElementNS(NS, 'path') as SVGPathElement;
      Object.entries(el.attrs).forEach(([k, v]) => {
        if (k === 'text' && node instanceof SVGTextElement) node.textContent = String(v);
        else node.setAttribute(k, String(v));
      });
      node.setAttribute('id', el.id);
      svg.appendChild(node);
      stageRef.current.elements.set(el.id, node);
    });

    logger.info('Player', 'slide loaded', `idx=${slideIdx} id=${slide.id}`);
    if (clockRef.current) clockRef.current.destroy();
    const clock = new TimelineClock(
      (s) => {
        setSnap(s);
        setSeek(s.progress);
        if (s.status === 'ended' && !finishedSlides.current.has(slideIdx)) {
          finishedSlides.current.add(slideIdx);
          if (slideIdx === lesson.slides.length - 1) {
            onFinishRef.current?.(lesson.slides.length, lesson.slides.length);
          } else {
            setTimeout(() => goNextRef.current(), 600);
          }
        }
      },
      (seg) => {
        logger.info('Player', 'action', seg.action.type);
        if (svgRef.current) executeAction(stageRef.current, seg.action, svgRef.current);
      },
    );
    clockRef.current = clock;
    clock.load(slide);
    clock.play();
    setPaused(false);

    const loop = () => {
      if (svgRef.current) { animateMotions(stageRef.current, svgRef.current); animateAmbient(stageRef.current); }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const W = 400 * dpr, H = 300 * dpr;
          if (canvasRef.current.width !== W || canvasRef.current.height !== H) {
            canvasRef.current.width = W; canvasRef.current.height = H;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderCanvas(ctx, stageRef.current.canvas, performance.now());
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      clock.destroy();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      void ttsService.stop();
    };
  }, [lesson, slideIdx]);

  const togglePause = () => {
    if (!clockRef.current) return;
    if (paused) { clockRef.current.resume(); setPaused(false); }
    else { clockRef.current.pause(); setPaused(true); }
  };

  const restart = () => {
    finishedSlides.current.clear();
    setSlideIdx(0);
    setPaused(false);
    setFade(1);
    setTimeout(() => setFade(0), 400);
    void ttsService.stop();
  };

  const handleScreenTap = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-control]')) return;
    togglePause();
  };

  if (error) return <div style={{ padding: 24, color: '#f87171' }}>Ошибка JSON: {error}</div>;
  if (!lesson) return <div style={{ padding: 24, color: '#94a3b8' }}>Загрузка...</div>;

  const slide = lesson.slides[slideIdx];
  const isLast = slideIdx === lesson.slides.length - 1;
  const isStudent = mode === 'student';

  return (
    <div onClick={handleScreenTap} style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#050818', color: '#e2e8f0', cursor: paused ? 'pointer' : 'default' }}>
      <div style={{ padding: '8px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(5,8,24,.75)', borderBottom: '1px solid rgba(99,116,168,.2)', zIndex: 2 }}>
        <div style={{ fontSize: 12, color: '#94a3b8', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
          {lesson.title} · {slideIdx + 1}/{lesson.slides.length}
        </div>
        <button data-control onClick={(e) => { e.stopPropagation(); onExit?.(); }} style={iconBtn}>✕</button>
      </div>

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', minHeight: 0 }}>
        <svg ref={svgRef} viewBox={`0 0 ${slide.content.width} ${slide.content.height}`} preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', inset: 0, background: '#050818', opacity: fade, transition: 'opacity 380ms ease', pointerEvents: 'none' }} />
        {paused && (<div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(5,8,24,.5)', backdropFilter: 'blur(2px)' }}><div style={{ fontSize: 64, opacity: .9 }}>⏸</div></div>)}
      </div>

      <div style={{ background: 'rgba(5,8,24,.85)', borderTop: '1px solid rgba(99,116,168,.2)' }}>
        <div style={{ height: 3, background: 'rgba(255,255,255,.05)' }}>
          <div style={{ height: '100%', width: `${seek * 100}%`, background: 'linear-gradient(90deg,#22d3ee,#a78bfa)', transition: 'width .1s' }} />
        </div>
        <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          {!isStudent && (<>
            <button data-control disabled={slideIdx === 0} onClick={(e) => { e.stopPropagation(); setSlideIdx((i) => Math.max(0, i - 1)); }} style={{ ...iconBtn, opacity: slideIdx === 0 ? .4 : 1 }}>←</button>
            <button data-control onClick={(e) => { e.stopPropagation(); togglePause(); }} style={iconBtn}>{paused ? '▶' : '⏸'}</button>
            <button data-control disabled={isLast} onClick={(e) => { e.stopPropagation(); goNextRef.current(); }} style={{ ...iconBtn, opacity: isLast ? .4 : 1 }}>→</button>
            <div style={{ fontSize: 11, color: '#64748b', marginLeft: 6 }}>Слайд {slideIdx + 1}/{lesson.slides.length}</div>
          </>)}
          {isStudent && (<>
            <button data-control onClick={(e) => { e.stopPropagation(); restart(); }} style={{ ...iconBtn, fontSize: 14 }} title="Повторить">↻</button>
            <div style={{ flex: 1, fontSize: 11, color: '#64748b', textAlign: 'center' }}>
              {paused ? 'тап — продолжить' : 'тап — пауза'}
            </div>
          </>)}
          {!isStudent && (<button data-control onClick={(e) => { e.stopPropagation(); restart(); }} style={{ ...iconBtn, marginLeft: 'auto', fontSize: 14 }} title="Повторить">↻</button>)}
        </div>
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = { padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer', fontWeight: 700, fontSize: 16, minWidth: 40 };
