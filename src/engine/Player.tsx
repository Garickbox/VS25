import { useEffect, useRef, useState } from 'react';
import { TimelineClock, type ClockSnapshot } from './core/clock';
import { createStageState, executeAction, animateMotions, animateAmbient } from './core/executor';
import { validateLesson, type Lesson } from './core/schema';
import { ttsService } from '../services/ttsService';
import { logger } from '../services/logger';

interface PlayerProps {
  lessonJson: unknown;
  onExit?: () => void;
  onFinish?: (slidesCompleted: number, totalSlides: number) => void;
}

export function OpenMAICPlayer({ lessonJson, onExit, onFinish }: PlayerProps) {
  const finishedRef = useRef(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [snap, setSnap] = useState<ClockSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const clockRef = useRef<TimelineClock | null>(null);
  const stageRef = useRef(createStageState());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      setLesson(validateLesson(lessonJson));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [lessonJson]);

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
      if (el.kind === 'circle') {
        node = document.createElementNS(NS, 'circle') as SVGCircleElement;
      } else if (el.kind === 'rect') {
        node = document.createElementNS(NS, 'rect') as SVGRectElement;
      } else if (el.kind === 'text') {
        node = document.createElementNS(NS, 'text') as SVGTextElement;
      } else {
        node = document.createElementNS(NS, 'path') as SVGPathElement;
      }
      Object.entries(el.attrs).forEach(([k, v]) => {
        if (k === 'text' && node instanceof SVGTextElement) {
          node.textContent = String(v);
        } else {
          node.setAttribute(k, String(v));
        }
      });
      node.setAttribute('id', el.id);
      svg.appendChild(node);
      stageRef.current.elements.set(el.id, node);
    });

    if (clockRef.current) clockRef.current.destroy();
    logger.info('Player', 'slide loaded', `idx=${slideIdx} id=${slide.id}`);
    const clock = new TimelineClock(
      (s) => {
        setSnap(s);
        if (s.status === 'ended' && !finishedRef.current) { finishedRef.current = true; onFinish?.(lesson.slides.length, lesson.slides.length); }
      },
      (seg) => {
        logger.info('Player', 'action', seg.action.type + (seg.action.id ? ' #' + seg.action.id : ''));
        if (svgRef.current) executeAction(stageRef.current, seg.action, svgRef.current);
      },
    );
    clockRef.current = clock;
    clock.load(slide);
    clock.play();
    setPaused(false);

    const loop = () => {
      if (svgRef.current) {
        animateMotions(stageRef.current, svgRef.current);
        animateAmbient(stageRef.current);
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

  if (error) {
    return <div style={{ padding: 24, color: '#f87171' }}>Ошибка JSON: {error}</div>;
  }
  if (!lesson) {
    return <div style={{ padding: 24, color: '#94a3b8' }}>Загрузка...</div>;
  }

  const slide = lesson.slides[slideIdx];

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '12px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(99,116,168,.25)' }}>
        <div>
          <div style={{ fontWeight: 700 }}>{lesson.title}</div>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>Слайд {slideIdx + 1}/{lesson.slides.length} · {slide.title}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={togglePause} style={{ padding: '8px 14px', borderRadius: 8, background: paused ? '#22d3ee' : 'rgba(255,255,255,.06)', border: '1px solid rgba(99,116,168,.3)', color: paused ? '#04101e' : '#fff', cursor: 'pointer', fontWeight: 700 }}>
            {paused ? '▶' : '⏸'}
          </button>
          {onExit && (
            <button onClick={onExit} style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', cursor: 'pointer' }}>✕</button>
          )}
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflow: 'auto' }}>
        <div style={{ width: '100%', maxWidth: 640, aspectRatio: '4/3', background: '#0a0e27', borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(99,116,168,.2)' }}>
          <svg ref={svgRef} viewBox={`0 0 ${slide.content.width} ${slide.content.height}`} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
      </div>
      <div style={{ padding: '12px 18px', borderTop: '1px solid rgba(99,116,168,.25)' }}>
        <div style={{ height: 4, background: 'rgba(255,255,255,.06)', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${(snap?.progress ?? 0) * 100}%`, background: 'linear-gradient(90deg, #22d3ee, #a78bfa)', transition: 'width 0.15s' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
          <button disabled={slideIdx === 0} onClick={() => setSlideIdx((i) => Math.max(0, i - 1))} style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', cursor: 'pointer', opacity: slideIdx === 0 ? 0.4 : 1 }}>← Назад</button>
          <button disabled={slideIdx >= lesson.slides.length - 1} onClick={() => setSlideIdx((i) => Math.min(lesson.slides.length - 1, i + 1))} style={{ padding: '8px 16px', borderRadius: 8, background: '#22d3ee', border: 'none', color: '#04101e', fontWeight: 700, cursor: 'pointer', opacity: slideIdx >= lesson.slides.length - 1 ? 0.4 : 1 }}>Далее →</button>
        </div>
      </div>
    </div>
  );
}
