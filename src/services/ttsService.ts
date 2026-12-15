import { VS25Native, isNativePlatform, type TtsEvent } from './nativeBridge';

export type TtsVoiceId = 'irina' | 'ruslan';
export type TtsOutcome = { status: 'ok' | 'error' | 'cancelled'; message?: string };

export interface TtsVoiceOptions {
  pitchSemitones?: number;
  timbre?: number;
  deHiss?: boolean;
}

class TtsService {
  private ready = false;
  private warming: Promise<void> | null = null;
  private warmingKey = '';
  private stopChain: Promise<void> = Promise.resolve();
  private currentVoice: TtsVoiceId = 'irina';
  private currentDeHiss = true;
  private paused = false;
  private listenerBound = false;
  private resolveMap = new Map<number, (r: TtsOutcome) => void>();
  private startMap = new Map<number, (durationMs?: number) => void>();
  private progressMap = new Map<number, (fraction: number) => void>();
  private durationMap = new Map<number, number>();

  async warmup(voiceId: TtsVoiceId = 'irina', deHiss = true): Promise<void> {
    if (!isNativePlatform()) return;
    if (this.ready && this.currentVoice === voiceId && this.currentDeHiss === deHiss) return;
    const key = voiceId + '|' + String(deHiss);
    if (this.warming && this.warmingKey === key) return this.warming;
    this.warmingKey = key;
    this.warming = (async () => {
      try {
        await VS25Native.initTts({ voiceId, deHiss });
        await this.bindListener();
        this.currentVoice = voiceId;
        this.currentDeHiss = deHiss;
        this.ready = true;
      } catch (e) {
        console.warn('[TTS] warmup failed:', e);
      } finally {
        if (this.warmingKey === key) this.warming = null;
      }
    })();
    return this.warming;
  }

  preloadNext(text: string, voiceId: TtsVoiceId = 'irina', speed = 1.12, opts: TtsVoiceOptions = {}): void {
    if (!isNativePlatform() || !text.trim()) return;
    const deHiss = opts.deHiss ?? true;
    void this.warmup(voiceId, deHiss).then(() => {
      VS25Native.preloadPhrase?.({
        text,
        voiceId,
        speed,
        pitchSemitones: opts.pitchSemitones ?? 0,
        timbre: opts.timbre ?? 0,
        deHiss,
      }).catch(() => {});
    });
  }

  /** Suspend playback in place (AudioTrack.pause / speechSynthesis.pause).
   *  The pending speakAndAwait promise stays pending and resolves only when
   *  playback actually finishes after resumePlayback(). */
  async pausePlayback(): Promise<void> {
    if (this.paused) return;
    this.paused = true;
    try {
      if (isNativePlatform()) await VS25Native.pauseTts();
      else if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.pause();
    } catch { /* noop */ }
  }

  async resumePlayback(): Promise<void> {
    if (!this.paused) return;
    this.paused = false;
    try {
      if (isNativePlatform()) await VS25Native.resumeTts();
      else if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.resume();
    } catch { /* noop */ }
  }

  async speakAndAwait(
    text: string,
    voiceId: TtsVoiceId,
    speed: number,
    genId: number,
    timeoutMs = 20000,
    onStart?: (durationMs?: number) => void,
    onProgress?: (fraction: number) => void,
    voiceOpts: TtsVoiceOptions = {},
  ): Promise<TtsOutcome> {
    if (!text.trim()) return { status: 'ok' };
    await this.stopChain;
    this.paused = false;
    if (!isNativePlatform()) return this.webSpeak(text, speed, timeoutMs, onStart, onProgress);
    const deHiss = voiceOpts.deHiss ?? true;
    await this.warmup(voiceId, deHiss);
    return new Promise<TtsOutcome>((resolve) => {
      const cleanup = () => {
        this.resolveMap.delete(genId);
        this.startMap.delete(genId);
        this.progressMap.delete(genId);
        this.durationMap.delete(genId);
      };
      const timeout = window.setTimeout(() => {
        cleanup();
        resolve({ status: 'error', message: 'TTS timeout' });
      }, timeoutMs);
      if (onStart) {
        this.startMap.set(genId, onStart);
      }
      if (onProgress) {
        this.progressMap.set(genId, onProgress);
      }
      this.resolveMap.set(genId, (r) => {
        window.clearTimeout(timeout);
        cleanup();
        resolve(r);
      });
      VS25Native.speak({
        text,
        voiceId,
        speed,
        pitchSemitones: voiceOpts.pitchSemitones ?? 0,
        timbre: voiceOpts.timbre ?? 0,
        deHiss,
        generationId: genId,
      }).catch((e) => {
        window.clearTimeout(timeout);
        cleanup();
        resolve({ status: 'error', message: String(e) });
      });
    });
  }

  stop(): Promise<void> {
    this.paused = false;
    const pending = Array.from(this.resolveMap.values());
    this.resolveMap.clear();
    this.startMap.clear();
    this.progressMap.clear();
    this.durationMap.clear();
    pending.forEach((r) => r({ status: 'cancelled' }));

    const run = async () => {
      if (isNativePlatform()) {
        try { await VS25Native.stopTts(); } catch { /* noop */ }
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
    this.stopChain = this.stopChain.then(run, run);
    return this.stopChain;
  }

  private async webSpeak(
    text: string,
    speed: number,
    timeoutMs: number,
    onStart?: (durationMs?: number) => void,
    onProgress?: (fraction: number) => void,
  ): Promise<TtsOutcome> {
    if (!('speechSynthesis' in window)) return { status: 'error', message: 'no speechSynthesis' };
    return new Promise<TtsOutcome>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.rate = speed;
      const ru = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('ru'));
      if (ru) u.voice = ru;
      const estDur = Math.max(1800, Math.round(text.length * 78 * (1.12 / speed)));
      const startedAt = performance.now();
      const timeout = window.setTimeout(() => {
        window.clearInterval(progressTimer);
        resolve({ status: 'error', message: 'timeout' });
      }, timeoutMs);
      // Web Speech has no reliable progress events — estimate from elapsed time.
      const progressTimer = onProgress
        ? window.setInterval(() => {
            onProgress(Math.min(0.98, (performance.now() - startedAt) / estDur));
          }, 120)
        : 0;
      u.onstart = () => onStart?.(estDur);
      u.onend = () => { window.clearTimeout(timeout); window.clearInterval(progressTimer); resolve({ status: 'ok' }); };
      u.onerror = (e) => { window.clearTimeout(timeout); window.clearInterval(progressTimer); resolve({ status: 'error', message: e.error }); };
      window.speechSynthesis.speak(u);
    });
  }

  private async bindListener() {
    if (this.listenerBound) return;
    this.listenerBound = true;
    await VS25Native.addListener('ttsEvent', (event: TtsEvent) => {
      if (event.type === 'started') {
        if (event.durationMs) this.durationMap.set(event.generationId, event.durationMs);
        const startCb = this.startMap.get(event.generationId);
        if (startCb) {
          this.startMap.delete(event.generationId);
          startCb(event.durationMs);
        }
        return;
      }
      if (event.type === 'progress') {
        const progressCb = this.progressMap.get(event.generationId);
        if (progressCb) {
          const total = this.durationMap.get(event.generationId);
          const fraction = event.progress ?? (event.durationMs && total ? event.durationMs / total : undefined);
          if (fraction !== undefined && Number.isFinite(fraction)) {
            progressCb(Math.min(1, Math.max(0, fraction)));
          }
        }
        return;
      }
      const resolver = this.resolveMap.get(event.generationId);
      if (!resolver) return;
      if (event.type === 'completed') resolver({ status: 'ok' });
      else if (event.type === 'cancelled') resolver({ status: 'cancelled' });
      else if (event.type === 'error') resolver({ status: 'error', message: event.message });
    });
  }
}

export const ttsService = new TtsService();
