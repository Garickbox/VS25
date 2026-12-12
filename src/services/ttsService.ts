import { VS25Native, isNativePlatform, type TtsEvent } from './nativeBridge';

export type TtsVoiceId = 'irina' | 'ruslan';
export type TtsOutcome = { status: 'ok' | 'error' | 'cancelled'; message?: string };

class TtsService {
  private ready = false;
  private warming: Promise<void> | null = null;
  private stopChain: Promise<void> = Promise.resolve();
  private currentVoice: TtsVoiceId = 'irina';
  private listenerBound = false;
  private resolveMap = new Map<number, (r: TtsOutcome) => void>();
  private startMap = new Map<number, (durationMs?: number) => void>();

  async warmup(voiceId: TtsVoiceId = 'irina'): Promise<void> {
    if (!isNativePlatform()) return;
    if (this.ready && this.currentVoice === voiceId) return;
    if (this.warming) return this.warming;
    this.warming = (async () => {
      try {
        await VS25Native.initTts({ voiceId, deHiss: true });
        await this.bindListener();
        this.currentVoice = voiceId;
        this.ready = true;
      } catch (e) {
        console.warn('[TTS] warmup failed:', e);
      } finally {
        this.warming = null;
      }
    })();
    return this.warming;
  }

  preloadNext(text: string, voiceId: TtsVoiceId = 'irina', speed = 1.12): void {
    if (!isNativePlatform() || !text.trim()) return;
    void this.warmup(voiceId).then(() => {
      VS25Native.preloadPhrase?.({
        text,
        voiceId,
        speed,
        pitchSemitones: 0,
        timbre: 0,
        deHiss: true,
      }).catch(() => {});
    });
  }

  async speakAndAwait(
    text: string,
    voiceId: TtsVoiceId,
    speed: number,
    genId: number,
    timeoutMs = 20000,
    onStart?: (durationMs?: number) => void,
  ): Promise<TtsOutcome> {
    if (!text.trim()) return { status: 'ok' };
    await this.stopChain;
    if (!isNativePlatform()) return this.webSpeak(text, speed, timeoutMs, onStart);
    await this.warmup(voiceId);
    return new Promise<TtsOutcome>((resolve) => {
      const timeout = window.setTimeout(() => {
        this.resolveMap.delete(genId);
        this.startMap.delete(genId);
        resolve({ status: 'error', message: 'TTS timeout' });
      }, timeoutMs);
      if (onStart) {
        this.startMap.set(genId, onStart);
      }
      this.resolveMap.set(genId, (r) => {
        window.clearTimeout(timeout);
        this.resolveMap.delete(genId);
        this.startMap.delete(genId);
        resolve(r);
      });
      VS25Native.speak({
        text,
        voiceId,
        speed,
        pitchSemitones: 0,
        timbre: 0,
        deHiss: true,
        generationId: genId,
      }).catch((e) => {
        window.clearTimeout(timeout);
        this.resolveMap.delete(genId);
        this.startMap.delete(genId);
        resolve({ status: 'error', message: String(e) });
      });
    });
  }

  stop(): Promise<void> {
    const pending = Array.from(this.resolveMap.values());
    this.resolveMap.clear();
    this.startMap.clear();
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
  ): Promise<TtsOutcome> {
    if (!('speechSynthesis' in window)) return { status: 'error', message: 'no speechSynthesis' };
    return new Promise<TtsOutcome>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.rate = speed;
      const ru = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('ru'));
      if (ru) u.voice = ru;
      const estDur = Math.max(1800, Math.round(text.length * 78));
      const timeout = window.setTimeout(() => resolve({ status: 'error', message: 'timeout' }), timeoutMs);
      u.onstart = () => onStart?.(estDur);
      u.onend = () => { window.clearTimeout(timeout); resolve({ status: 'ok' }); };
      u.onerror = (e) => { window.clearTimeout(timeout); resolve({ status: 'error', message: e.error }); };
      window.speechSynthesis.speak(u);
    });
  }

  private async bindListener() {
    if (this.listenerBound) return;
    this.listenerBound = true;
    await VS25Native.addListener('ttsEvent', (event: TtsEvent) => {
      if (event.type === 'started') {
        const startCb = this.startMap.get(event.generationId);
        if (startCb) {
          this.startMap.delete(event.generationId);
          startCb(event.durationMs);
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
