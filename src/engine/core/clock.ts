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

export interface SpeechGateOutcome {
  status: 'ok' | 'error' | 'cancelled';
}

export interface ActionFireHandle {
  waitForSpeech?: Promise<SpeechGateOutcome>;
  replaySpeech?: () => Promise<SpeechGateOutcome>;
}

interface ActiveSpeechGate {
  segIdx: number;
  startMs: number;
  endMs: number;
  settled: boolean;
  audioCompleted: boolean;
  canFastForward: boolean;
  gateGen: number;
  replay?: () => Promise<SpeechGateOutcome>;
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
    case 'speech': {
      const words = a.text.split(/\s+/).filter(Boolean).length;
      return Math.max(2000, words * 450 + 500);
    }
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
  private activeGate: ActiveSpeechGate | null = null;
  private gateCounter = 0;
  private breathTimer: ReturnType<typeof setTimeout> | null = null;

  public generation = 1;

  constructor(
    private onTick: (snap: ClockSnapshot) => void,
    private onActionFire: (seg: TimelineSegment, genId: number) => ActionFireHandle | void,
  ) {}

  load(slide: Slide) {
    this.clearTimers();
    this.pause();
    this.generation++;
    this.gateCounter++;
    this.activeGate = null;
    this.segments = resolveTimeline(slide);
    this.totalMs = this.segments.reduce((m, s) => Math.max(m, s.endMs), 0) || 1;
    this.fired.clear();
    this.pausedAt = 0;
    this.status = 'idle';
    this.onTick(this.snapshot(0));
  }

  private clearTimers() {
    if (this.breathTimer !== null) {
      clearTimeout(this.breathTimer);
      this.breathTimer = null;
    }
  }

  private attachGatePromise(gate: ActiveSpeechGate, promise: Promise<SpeechGateOutcome>) {
    const myClockGen = this.generation;
    const myGateGen = gate.gateGen;
    void promise.then(
      (res) => {
        if (this.generation !== myClockGen || this.gateCounter !== myGateGen) return;
        if (this.activeGate !== gate) return;
        if (res.status === 'ok') {
          gate.audioCompleted = true;
          this.breathTimer = setTimeout(() => {
            this.breathTimer = null;
            if (this.generation !== myClockGen || this.gateCounter !== myGateGen) return;
            if (this.activeGate !== gate) return;
            gate.settled = true;
            gate.canFastForward = true;
          }, 160);
        } else {
          gate.settled = true;
          gate.canFastForward = false;
        }
      },
      () => {
        if (this.generation !== myClockGen || this.gateCounter !== myGateGen) return;
        if (this.activeGate !== gate) return;
        gate.settled = true;
        gate.canFastForward = false;
      },
    );
  }

  play() {
    if (this.raf) return;
    this.status = 'playing';
    this.startPerf = performance.now() - this.pausedAt;
    const gen = this.generation;
    const tick = () => {
      if (gen !== this.generation || this.status !== 'playing') return;
      let elapsed = performance.now() - this.startPerf;

      // Keep cursor pinned at active blocking speech end until audio playback truly finishes
      if (this.activeGate) {
        const gate = this.activeGate;
        if (!gate.settled) {
          if (elapsed >= gate.endMs) {
            elapsed = gate.endMs;
            this.startPerf = performance.now() - elapsed;
          }
        } else {
          const hasPendingInsideGate = this.segments.some(
            (s, idx) => idx > gate.segIdx && !this.fired.has(idx) && s.startMs < gate.endMs,
          );
          if (!hasPendingInsideGate) {
            if (gate.canFastForward && elapsed < gate.endMs) {
              elapsed = gate.endMs;
              this.startPerf = performance.now() - elapsed;
            }
            if (elapsed >= gate.endMs) {
              this.activeGate = null;
            }
          }
        }
      }

      this.pausedAt = elapsed;

      for (let i = 0; i < this.segments.length; i++) {
        if (gen !== this.generation || this.status !== 'playing') return;
        const seg = this.segments[i];
        // Do not advance to any segment after an unsettled speech gate boundary
        if (this.activeGate && !this.activeGate.settled && seg.startMs >= this.activeGate.endMs) {
          break;
        }
        if (!this.fired.has(i) && elapsed >= seg.startMs) {
          this.fired.add(i);
          const handle = this.onActionFire(seg, gen);
          if (handle && handle.waitForSpeech && seg.blocking) {
            const gate: ActiveSpeechGate = {
              segIdx: i,
              startMs: seg.startMs,
              endMs: seg.endMs,
              settled: false,
              audioCompleted: false,
              canFastForward: false,
              gateGen: ++this.gateCounter,
              replay: handle.replaySpeech,
            };
            this.activeGate = gate;
            this.attachGatePromise(gate, handle.waitForSpeech);
          }
          if (this.status !== 'playing') {
            this.onTick(this.snapshot(this.pausedAt));
            return;
          }
        }
      }

      this.onTick(this.snapshot(elapsed));

      if (elapsed >= this.totalMs && (!this.activeGate || this.activeGate.settled)) {
        this.activeGate = null;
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
    this.clearTimers();
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    if (this.status === 'playing') {
      this.status = 'paused';
      this.pausedAt = this.startPerf ? performance.now() - this.startPerf : this.pausedAt;
      if (this.activeGate && !this.activeGate.settled) {
        if (this.activeGate.audioCompleted) {
          // Speech already finished playing; only breath timer was pending
          this.activeGate.settled = true;
          this.activeGate.canFastForward = true;
        } else {
          // Invalidate current pending promise so stopTts() cancellation doesn't settle the gate
          this.gateCounter++;
        }
      }
      this.onTick(this.snapshot(this.pausedAt));
    }
  }

  resume() {
    if (this.status !== 'paused') return;
    if (this.activeGate && !this.activeGate.settled && this.activeGate.replay) {
      this.activeGate.gateGen = ++this.gateCounter;
      this.attachGatePromise(this.activeGate, this.activeGate.replay());
    }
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
    this.clearTimers();
    this.generation++;
    this.gateCounter++;
    this.activeGate = null;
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
