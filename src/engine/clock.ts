import type { NarrationBeat } from './schema';

export type ClockStatus = 'idle' | 'playing' | 'paused' | 'completed';

export interface ClockSnapshot {
  status: ClockStatus;
  elapsedMs: number;
  totalMs: number;
  rate: number;
  generationId: number;
  activeBeatIndex: number;
}

export interface TimelineClockCallbacks {
  onTick?: (snapshot: ClockSnapshot) => void;
  onBeatEnter?: (beat: NarrationBeat, index: number, generationId: number) => void;
  onComplete?: (generationId: number) => void;
}

/**
 * Monotonic, pausable master clock with generationId guard.
 * Guarantees deterministic beat synchronization across 0.7x-1.5x rates
 * and prevents race conditions when seeking, pausing, or switching steps.
 */
export class TimelineClock {
  private beats: NarrationBeat[] = [];
  private status: ClockStatus = 'idle';
  private elapsedMs = 0;
  private totalMs = 0;
  private rate = 1;
  private generationId = 1;
  private activeBeatIndex = -1;
  private rafId: number | null = null;
  private lastFrameTs: number | null = null;
  private callbacks: TimelineClockCallbacks;

  constructor(callbacks: TimelineClockCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public loadBeats(beats: NarrationBeat[], rate = this.rate): ClockSnapshot {
    this.stopRaf();
    this.generationId += 1;
    this.beats = [...beats].sort((a, b) => a.startOffsetMs - b.startOffsetMs);
    this.rate = clampRate(rate);
    this.elapsedMs = 0;
    this.activeBeatIndex = -1;
    this.status = 'idle';
    this.totalMs = this.beats.reduce(
      (max, b) => Math.max(max, b.startOffsetMs + b.durationMs),
      0
    );
    const snap = this.getSnapshot();
    this.callbacks.onTick?.(snap);
    return snap;
  }

  public play(): ClockSnapshot {
    if (this.beats.length === 0) return this.getSnapshot();
    if (this.status === 'completed') {
      this.elapsedMs = 0;
      this.activeBeatIndex = -1;
      this.generationId += 1;
    }
    if (this.status === 'playing') return this.getSnapshot();

    this.status = 'playing';
    this.lastFrameTs = nowMs();
    this.syncBeatForElapsed(this.elapsedMs, this.generationId);
    this.callbacks.onTick?.(this.getSnapshot());
    this.scheduleFrame();
    return this.getSnapshot();
  }

  public pause(): ClockSnapshot {
    if (this.status !== 'playing') return this.getSnapshot();
    this.stopRaf();
    this.status = 'paused';
    this.lastFrameTs = null;
    const snap = this.getSnapshot();
    this.callbacks.onTick?.(snap);
    return snap;
  }

  public seek(targetMs: number, autoPlay = false): ClockSnapshot {
    this.stopRaf();
    this.generationId += 1;
    this.elapsedMs = Math.max(0, Math.min(targetMs, this.totalMs));
    this.activeBeatIndex = -1;
    this.status = this.elapsedMs >= this.totalMs && this.totalMs > 0 ? 'completed' : 'paused';
    this.syncBeatForElapsed(this.elapsedMs, this.generationId);
    this.callbacks.onTick?.(this.getSnapshot());
    if (autoPlay && this.status !== 'completed') {
      return this.play();
    }
    return this.getSnapshot();
  }

  public jumpToBeat(beatIndex: number, autoPlay = true): ClockSnapshot {
    const beat = this.beats[beatIndex];
    if (!beat) return this.getSnapshot();
    return this.seek(beat.startOffsetMs, autoPlay);
  }

  public setRate(newRate: number): ClockSnapshot {
    this.rate = clampRate(newRate);
    const snap = this.getSnapshot();
    this.callbacks.onTick?.(snap);
    return snap;
  }

  /**
   * Advances clock deterministically in unit tests or headless ticks.
   */
  public advanceByRealMs(deltaRealMs: number): ClockSnapshot {
    if (this.status !== 'playing' || deltaRealMs <= 0) return this.getSnapshot();
    const gen = this.generationId;
    this.elapsedMs = Math.min(this.totalMs, this.elapsedMs + deltaRealMs * this.rate);
    this.syncBeatForElapsed(this.elapsedMs, gen);
    if (this.elapsedMs >= this.totalMs && this.totalMs > 0) {
      this.stopRaf();
      this.status = 'completed';
      this.callbacks.onTick?.(this.getSnapshot());
      if (gen === this.generationId) {
        this.callbacks.onComplete?.(gen);
      }
      return this.getSnapshot();
    }
    this.callbacks.onTick?.(this.getSnapshot());
    return this.getSnapshot();
  }

  public getSnapshot(): ClockSnapshot {
    return {
      status: this.status,
      elapsedMs: this.elapsedMs,
      totalMs: this.totalMs,
      rate: this.rate,
      generationId: this.generationId,
      activeBeatIndex: this.activeBeatIndex,
    };
  }

  public destroy(): void {
    this.stopRaf();
    this.generationId += 1;
    this.status = 'idle';
  }

  private scheduleFrame(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    const gen = this.generationId;
    this.rafId = requestAnimationFrame(() => {
      if (gen !== this.generationId || this.status !== 'playing') return;
      const now = nowMs();
      const delta = this.lastFrameTs !== null ? Math.max(0, now - this.lastFrameTs) : 16;
      this.lastFrameTs = now;
      this.advanceByRealMs(delta);
      if (this.status === 'playing' && gen === this.generationId) {
        this.scheduleFrame();
      }
    });
  }

  private stopRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private syncBeatForElapsed(ms: number, gen: number): void {
    if (this.beats.length === 0 || gen !== this.generationId) return;
    let targetIdx = 0;
    for (let i = 0; i < this.beats.length; i += 1) {
      if (ms >= this.beats[i].startOffsetMs) {
        targetIdx = i;
      } else {
        break;
      }
    }
    if (targetIdx !== this.activeBeatIndex) {
      this.activeBeatIndex = targetIdx;
      this.callbacks.onBeatEnter?.(this.beats[targetIdx], targetIdx, gen);
    }
  }
}

function clampRate(rate: number): number {
  return Math.max(0.7, Math.min(1.5, Math.round(rate * 100) / 100));
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
