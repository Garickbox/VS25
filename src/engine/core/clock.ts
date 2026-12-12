import type { Action, Slide } from './schema';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface TimelineSegment {
  action: Action;
  startMs: number;
  durationMs: number;
  endMs: number;
  blocking: boolean;
}

export interface ClockSnapshot {
  elapsedMs: number;
  totalMs: number;
  status: 'idle' | 'playing' | 'paused' | 'ended';
  generationId: number;
  activeSegmentIds: string[];
  progress: number;
}

export function resolveTimeline(slide: Slide): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  let cursor = 0;
  for (const action of slide.actions) {
    const durationMs = estimateDuration(action);
    const blocking = 'blocking' in action ? Boolean(action.blocking) : false;
    segments.push({ action, startMs: cursor, durationMs, endMs: cursor + durationMs, blocking });
    if (blocking) cursor += durationMs;
  }
  return segments;
}

function estimateDuration(a: Action): number {
  const reduced = prefersReducedMotion();
  switch (a.type) {
    case 'speech':
      return Math.max(2600, a.text.split(/\s+/).filter(Boolean).length * 480 + 600);
    case 'wb_draw':
      return reduced ? 0 : 800;
    case 'wb_text':
      return reduced ? 0 : 400;
    case 'wb_shape':
      return reduced ? 0 : 500;
    case 'motion_projectile':
    case 'motion_linear':
      return reduced ? 0 : a.durationMs;
    case 'motion_trail':
      return 3000;
    case 'motion_vector':
      return 2000;
    case 'play_video':
      return 3000;
    case 'camera':
    case 'filter':
    case 'transition':
    case 'scene3d_camera':
    case 'scene3d_prop':
      return reduced ? 0 : a.durationMs;
    case 'wait_user':
      return 0;
    case 'canvas_glow':
    case 'canvas_particles':
    case 'canvas_wave':
    case 'ambient_twinkle':
    case 'ambient_pulse':
    case 'ambient_orbit':
      return 0;
    default:
      return 300;
  }
}

export class TimelineClock {
  private startPerf = 0;
  private pausedAt = 0;
  private totalMs = 0;
  private raf: number | null = null;
  private segments: TimelineSegment[] = [];
  private fired = new Set<number>();
  private status: ClockSnapshot['status'] = 'idle';

  public generation = 1;

  constructor(
    private onTick: (snap: ClockSnapshot) => void,
    private onActionFire: (seg: TimelineSegment, genId: number) => void,
  ) {}

  load(slide: Slide) {
    this.pause();
    this.generation++;
    this.segments = resolveTimeline(slide);
    this.totalMs = this.segments.reduce((m, s) => Math.max(m, s.endMs), 0) || 1;
    this.fired.clear();
    this.pausedAt = 0;
    this.status = 'idle';
    this.onTick(this.snapshot(0));
  }

  play() {
    if (this.raf) return;
    this.status = 'playing';
    this.startPerf = performance.now() - this.pausedAt;
    const gen = this.generation;
    const tick = () => {
      if (gen !== this.generation || this.status !== 'playing') return;
      const elapsed = performance.now() - this.startPerf;
      this.pausedAt = elapsed;

      for (let i = 0; i < this.segments.length; i++) {
        if (gen !== this.generation || this.status !== 'playing') return;
        const seg = this.segments[i];
        if (!this.fired.has(i) && elapsed >= seg.startMs) {
          this.fired.add(i);
          this.onActionFire(seg, gen);
          if (this.status !== 'playing') {
            this.onTick(this.snapshot(this.pausedAt));
            return;
          }
        }
      }

      this.onTick(this.snapshot(elapsed));

      if (elapsed >= this.totalMs) {
        this.status = 'ended';
        this.raf = null;
        this.onTick(this.snapshot(this.totalMs));
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    if (this.status === 'playing') {
      this.status = 'paused';
      this.pausedAt = this.startPerf ? performance.now() - this.startPerf : this.pausedAt;
      this.onTick(this.snapshot(this.pausedAt));
    }
  }

  resume() {
    if (this.status !== 'paused') return;
    this.startPerf = performance.now() - this.pausedAt;
    this.play();
  }

  getElapsed(): number {
    if (this.status === 'playing' && this.startPerf) {
      return performance.now() - this.startPerf;
    }
    return this.pausedAt;
  }

  destroy() {
    this.generation++;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    this.status = 'idle';
    this.segments = [];
    this.fired.clear();
  }

  private snapshot(elapsed: number): ClockSnapshot {
    const active = this.segments
      .filter((s, i) => this.fired.has(i) && elapsed <= s.endMs + 200)
      .map((s) => s.action.id ?? `${s.action.type}-${s.startMs}`);
    return {
      elapsedMs: elapsed,
      totalMs: this.totalMs,
      status: this.status,
      generationId: this.generation,
      activeSegmentIds: active,
      progress: Math.min(1, elapsed / this.totalMs),
    };
  }
}
