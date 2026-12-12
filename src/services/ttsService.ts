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

  async warmup(voiceId: TtsVoiceId = 'irina'): Promise<void> {
    if (!isNativePlatform()) return;
    if (this.ready && this.currentVoice === voiceId) return;
    if (this.warming) return this.warming;
    this.warming = (async () => {
      try {
        await VS25Native.initTts({ voiceId, deHiss: true });
        this.currentVoice = voiceId;
        this.ready = true;
        this.bindListener();
      } catch (e) {
        console.warn('[TTS] warmup failed:', e);
      } finally {
        this.warming = null;
      }
    })();
    return this.warming;
  }

  async speakAndAwait(text: string, voiceId: TtsVoiceId, speed: number, genId: number, timeoutMs = 20000): Promise<TtsOutcome> {
    if (!text.trim()) return { status: 'ok' };
    await this.stopChain;
    if (!isNativePlatform()) return this.webSpeak(text, speed, timeoutMs);
    await this.warmup(voiceId);
    return new Promise<TtsOutcome>((resolve) => {
      const timeout = window.setTimeout(() => {
        this.resolveMap.delete(genId);
        resolve({ status: 'error', message: 'TTS timeout' });
      }, timeoutMs);
      this.resolveMap.set(genId, (r) => {
        window.clearTimeout(timeout);
        this.resolveMap.delete(genId);
        resolve(r);
      });
      VS25Native.speak({ text, voiceId, speed, pitchSemitones: 0, timbre: 0, deHiss: true, generationId: genId }).catch((e) => {
        window.clearTimeout(timeout);
        this.resolveMap.delete(genId);
        resolve({ status: 'error', message: String(e) });
      });
    });
  }

  stop(): Promise<void> {
    const pending = Array.from(this.resolveMap.values());
    this.resolveMap.clear();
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

  private async webSpeak(text: string, speed: number, timeoutMs: number): Promise<TtsOutcome> {
    if (!('speechSynthesis' in window)) return { status: 'error', message: 'no speechSynthesis' };
    return new Promise<TtsOutcome>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.rate = speed;
      const ru = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('ru'));
      if (ru) u.voice = ru;
      const timeout = window.setTimeout(() => resolve({ status: 'error', message: 'timeout' }), timeoutMs);
      u.onend = () => { window.clearTimeout(timeout); resolve({ status: 'ok' }); };
      u.onerror = (e) => { window.clearTimeout(timeout); resolve({ status: 'error', message: e.error }); };
      window.speechSynthesis.speak(u);
    });
  }

  private bindListener() {
    if (this.listenerBound) return;
    this.listenerBound = true;
    void VS25Native.addListener('ttsEvent', (event: TtsEvent) => {
      const resolver = this.resolveMap.get(event.generationId);
      if (!resolver) return;
      if (event.type === 'completed') resolver({ status: 'ok' });
      else if (event.type === 'cancelled') resolver({ status: 'cancelled' });
      else if (event.type === 'error') resolver({ status: 'error', message: event.message });
    });
  }
}

export const ttsService = new TtsService();
