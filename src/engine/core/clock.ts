import type { Action, Slide } from './schema';
import { loadTtsSettings } from '../../services/settings';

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
  onSpeechStart?: (cb: (actualDurationMs: number) => void) => void;
  /** Playback progress of the current phrase, 0..1 (native playback head or web estimate). */
  onSpeechProgress?: (cb: (fraction: number) => void) => void;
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
  /** True while the clock is paused mid-phrase: the SAME gate promise stays
   *  attached (native audio is suspended in place) instead of being cancelled
   *  and replayed from zero on resume. */
  suspended?: boolean;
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
      const chars = a.text.trim().length;
      // Baseline estimate assumes the historical 1.12x speed; scale by the
      // user-configured TTS speed so the plan is roughly right before the
      // real duration arrives via onSpeechStart.
      const speed = loadTtsSettings().speed;
      const scaled = Math.round((chars * 78 + 600) * (1.12 / speed));
      return Math.max(2200, scaled);
    }
    case 'wb_draw':
      return reduced ? 0 : 800;
    case 'wb_text':
      return reduced ? 0 : 480;
    case 'wb_formula':
      return reduced ? 0 : 900;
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

  private alignGateDuration(gate: ActiveSpeechGate, actualDurationMs: number) {
    if (!Number.isFinite(actualDurationMs) || actualDurationMs <= 0) return;
    const elapsedNow =
      this.status === 'playing' && this.startPerf ? performance.now() - this.startPerf : this.pausedAt;
    const targetEnd = Math.max(elapsedNow + 220, elapsedNow + actualDurationMs + 160);
    const delta = targetEnd - gate.endMs;
    if (Math.abs(delta) < 80) return;

    gate.endMs = targetEnd;
    const seg = this.segments[gate.segIdx];
    if (seg) {
      seg.endMs = targetEnd;
      seg.durationMs = Math.max(220, targetEnd - seg.startMs);
    }
    for (let j = gate.segIdx + 1; j < this.segments.length; j++) {
      // Already-fired segments are history: shifting them would corrupt
      // snapshot/active calculations and re-order things the viewer already saw.
      if (this.fired.has(j)) continue;
      this.segments[j].startMs = Math.max(targetEnd, this.segments[j].startMs + delta);
      this.segments[j].endMs = Math.max(
        this.segments[j].startMs,
        this.segments[j].startMs + this.segments[j].durationMs,
      );
    }
    this.totalMs = this.segments.reduce((m, s) => Math.max(m, s.endMs), 0) || 1;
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
          }, 140);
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
            const gateGen = ++this.gateCounter;
            const gate: ActiveSpeechGate = {
              segIdx: i,
              startMs: seg.startMs,
              endMs: seg.endMs,
              settled: false,
              audioCompleted: false,
              canFastForward: false,
              gateGen,
              replay: handle.replaySpeech,
            };
            this.activeGate = gate;
            handle.onSpeechStart?.((actualDurMs) => {
              if (this.generation !== gen || this.gateCounter !== gateGen) return;
              if (this.activeGate !== gate) return;
              this.alignGateDuration(gate, actualDurMs);
            });
            // Sub-phrase cues: fire referenced actions when the phrase's
            // playback progress crosses their threshold, instead of waiting
            // for the segment's scheduled (post-speech) start.
            if (seg.action.type === 'speech' && seg.action.cues?.length) {
              const cues = seg.action.cues;
              const firedCues = new Set<number>();
              handle.onSpeechProgress?.((fraction) => {
                if (this.generation !== gen || this.gateCounter !== gateGen) return;
                if (this.activeGate !== gate) return;
                cues.forEach((cue, ci) => {
                  if (firedCues.has(ci) || fraction < cue.at) return;
                  firedCues.add(ci);
                  const idx = this.segments.findIndex((s) => s.action.id === cue.actionId);
                  if (idx < 0 || this.fired.has(idx)) return;
                  this.fired.add(idx);
                  this.onActionFire(this.segments[idx], gen);
                });
              });
            }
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
          this.activeGate.settled = true;
          this.activeGate.canFastForward = true;
        } else {
          // Suspend, do NOT cancel: the caller pauses the audio track in
          // place, so the pending gate promise remains valid and resume()
          // continues the same phrase instead of replaying it from zero.
          this.activeGate.suspended = true;
        }
      }
      this.onTick(this.snapshot(this.pausedAt));
    }
  }

  resume() {
    if (this.status !== 'paused') return;
    if (this.activeGate && !this.activeGate.settled && this.activeGate.suspended) {
      // Audio was paused in place by the caller: just continue the timeline,
      // the original gate promise is still attached and will settle when
      // playback actually finishes.
      this.activeGate.suspended = false;
    } else if (this.activeGate && !this.activeGate.settled && this.activeGate.replay) {
      const gate = this.activeGate;
      const gateGen = ++this.gateCounter;
      gate.gateGen = gateGen;
      this.attachGatePromise(gate, gate.replay());
    }
    this.startPerf = performance.now() - this.pausedAt;
    this.play();
  }

  /**
   * Deterministic seek within the loaded slide: every segment starting at or
   * before `targetMs` is marked fired (the caller replays those actions
   * instantly to rebuild the visual state) and playback continues from
   * `targetMs`. Leaves the clock paused — call play() to continue.
   */
  seekTo(targetMs: number): TimelineSegment[] {
    const target = Math.max(0, Math.min(targetMs, this.totalMs));
    this.clearTimers();
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    this.generation++;
    this.gateCounter++;
    this.activeGate = null;
    this.fired.clear();
    const passed: TimelineSegment[] = [];
    this.segments.forEach((seg, i) => {
      if (seg.startMs <= target) {
        this.fired.add(i);
        passed.push(seg);
      }
    });
    this.pausedAt = target;
    this.startPerf = 0;
    this.status = 'paused';
    this.onTick(this.snapshot(target));
    return passed;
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
