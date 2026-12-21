import type { PluginListenerHandle } from '@capacitor/core';
import { logger } from './logger';
import {
  getNativePlugin,
  type SystemTtsEngine,
  type SystemTtsVoice,
  type TtsEventPayload,
  type TtsVoiceId,
} from './nativeBridge';
import { preprocessForSpeech } from './speechPreprocessor';

export interface SpeakOutcome {
  status: 'completed' | 'cancelled' | 'error' | 'unavailable';
  durationMs?: number;
  message?: string;
}

export interface VoiceTuningOptions {
  enginePackage?: string;
  pitchSemitones?: number;
  timbre?: number;
  deHiss?: boolean;
  onRange?: (rangeStart: number, rangeEnd: number) => void;
}

class TtsService {
  private activeGenId = 0;
  private listenerHandle: PluginListenerHandle | null = null;
  private listenerBooted = false;
  private pendingResolvers = new Map<number, (outcome: SpeakOutcome) => void>();
  private rangeCallbacks = new Map<number, (start: number, end: number) => void>();
  private lastError: string | null = null;

  public getLastError(): string | null {
    return this.lastError;
  }

  public async listEngines(): Promise<SystemTtsEngine[]> {
    const native = getNativePlugin();
    if (native) {
      try {
        const res = await native.listTtsEngines();
        return res.engines ?? [];
      } catch (err) {
        logger.warn('TTS', 'listTtsEngines failed', err);
        return [];
      }
    }
    return [
      {
        packageName: 'browser.speechSynthesis',
        label: 'Системный синтезатор браузера (предпросмотр Android TTS)',
        isDefault: true,
      },
    ];
  }

  public async listVoices(enginePackage?: string): Promise<SystemTtsVoice[]> {
    const native = getNativePlugin();
    if (native) {
      try {
        const res = await native.listTtsVoices({ enginePackage });
        return res.voices ?? [];
      } catch (err) {
        logger.warn('TTS', 'listTtsVoices failed', err);
        return [];
      }
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return [];
    }

    const loadBrowserVoices = () => window.speechSynthesis.getVoices();
    let voices = loadBrowserVoices();
    if (voices.length === 0) {
      voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
        const timer = window.setTimeout(() => resolve(loadBrowserVoices()), 450);
        const handler = () => {
          window.clearTimeout(timer);
          window.speechSynthesis.removeEventListener('voiceschanged', handler);
          resolve(loadBrowserVoices());
        };
        window.speechSynthesis.addEventListener('voiceschanged', handler);
      });
    }

    return voices
      .filter((v) => v.lang.toLowerCase().startsWith('ru') || v.lang.toLowerCase().startsWith('en'))
      .sort((a, b) => {
        const aRu = a.lang.toLowerCase().startsWith('ru') ? 1 : 0;
        const bRu = b.lang.toLowerCase().startsWith('ru') ? 1 : 0;
        if (aRu !== bRu) return bRu - aRu;
        if (a.localService !== b.localService) return a.localService ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((v) => ({
        name: v.name,
        locale: v.lang,
        quality: v.localService ? 400 : 300,
        isNetwork: !v.localService,
        enginePackage: 'browser.speechSynthesis',
        label: v.name,
      }));
  }

  public async warmup(
    voiceId: TtsVoiceId,
    _deHiss = false,
    enginePackage?: string
  ): Promise<boolean> {
    const native = getNativePlugin();
    if (!native) return true;
    await this.ensureNativeListener();
    try {
      await native.initTts({ voiceId, enginePackage });
      this.lastError = null;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      logger.error('TTS', 'System TTS init failed', err);
      return false;
    }
  }

  public async speakAndAwait(
    rawText: string,
    voiceId: TtsVoiceId,
    speed: number,
    generationId: number,
    fallbackDurationMs = 4500,
    tuning?: VoiceTuningOptions
  ): Promise<SpeakOutcome> {
    const text = preprocessForSpeech(rawText);
    if (!text) return { status: 'completed', durationMs: 250 };

    this.activeGenId = generationId;
    this.resolveAllPending('cancelled');

    const pitchSemitones = Math.max(-4, Math.min(4, tuning?.pitchSemitones ?? 0));
    const safeSpeed = Math.max(0.6, Math.min(2.0, speed));

    if (tuning?.onRange) {
      this.rangeCallbacks.set(generationId, tuning.onRange);
    }

    const native = getNativePlugin();
    if (native) {
      await this.ensureNativeListener();
      return new Promise<SpeakOutcome>((resolve) => {
        const timeoutMs = Math.max(12000, Math.round(fallbackDurationMs * 3.5));
        const timer = window.setTimeout(() => {
          this.rangeCallbacks.delete(generationId);
          if (this.pendingResolvers.delete(generationId)) {
            resolve({ status: 'completed', durationMs: fallbackDurationMs });
          }
        }, timeoutMs);

        this.pendingResolvers.set(generationId, (outcome) => {
          window.clearTimeout(timer);
          this.rangeCallbacks.delete(generationId);
          resolve(outcome);
        });

        native
          .speak({
            text,
            voiceId,
            enginePackage: tuning?.enginePackage,
            speed: safeSpeed,
            pitchSemitones,
            generationId,
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            logger.error('TTS', 'native.speak failed', err);
            const done = this.pendingResolvers.get(generationId);
            if (done) {
              this.pendingResolvers.delete(generationId);
              done({ status: 'error', message: msg });
            }
          });
      });
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return { status: 'unavailable' };
    }

    return new Promise<SpeakOutcome>((resolve) => {
      let settled = false;
      const finish = (outcome: SpeakOutcome) => {
        if (settled) return;
        settled = true;
        this.rangeCallbacks.delete(generationId);
        this.pendingResolvers.delete(generationId);
        resolve(outcome);
      };

      const estMs = Math.max(1600, Math.round(fallbackDurationMs / Math.max(0.7, safeSpeed)));
      const safetyTimer = window.setTimeout(() => {
        finish({ status: 'completed', durationMs: estMs });
      }, estMs + 2800);

      this.pendingResolvers.set(generationId, (outcome) => {
        window.clearTimeout(safetyTimer);
        finish(outcome);
      });

      try {
        window.speechSynthesis.cancel();
        if (this.activeGenId !== generationId) {
          window.clearTimeout(safetyTimer);
          finish({ status: 'cancelled' });
          return;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ru-RU';
        utterance.rate = Math.max(0.65, Math.min(1.6, safeSpeed));
        utterance.pitch = Math.max(0.5, Math.min(2.0, Math.pow(2, pitchSemitones / 12)));

        const voices = window.speechSynthesis.getVoices();
        const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ru'));
        const exactMatch = voices.find((v) => v.name === voiceId);
        if (exactMatch) {
          utterance.voice = exactMatch;
        } else if (ruVoices.length > 0) {
          const preferred =
            voiceId === 'ruslan'
              ? ruVoices.find((v) => /pavel|dmitr|yuri|aleks|male|муж/i.test(v.name))
              : ruVoices.find((v) => /irina|milena|svetlana|anna|elena|female|жен/i.test(v.name));
          utterance.voice = preferred ?? ruVoices[0];
        } else {
          // Simulate smooth word-progress timer when sandbox browser has no ru-RU voice
          let charIdx = 0;
          const stepTimer = window.setInterval(() => {
            charIdx = Math.min(text.length, charIdx + Math.max(4, Math.round(text.length / 12)));
            tuning?.onRange?.(0, charIdx);
          }, Math.max(120, Math.round(estMs / 12)));
          window.clearTimeout(safetyTimer);
          const fallbackTimer = window.setTimeout(() => {
            window.clearInterval(stepTimer);
            tuning?.onRange?.(0, text.length);
            finish({ status: 'unavailable', durationMs: estMs });
          }, estMs);
          this.pendingResolvers.set(generationId, (outcome) => {
            window.clearInterval(stepTimer);
            window.clearTimeout(fallbackTimer);
            finish(outcome);
          });
          return;
        }

        const startedAt = performance.now();
        utterance.onboundary = (ev) => {
          if (typeof ev.charIndex === 'number') {
            const end = ev.charIndex + (ev.charLength ?? 4);
            tuning?.onRange?.(ev.charIndex, Math.min(text.length, end));
          }
        };
        utterance.onend = () => {
          window.clearTimeout(safetyTimer);
          tuning?.onRange?.(0, text.length);
          finish({ status: 'completed', durationMs: Math.round(performance.now() - startedAt) });
        };
        utterance.onerror = () => {
          window.clearTimeout(safetyTimer);
          finish({ status: 'unavailable' });
        };

        window.speechSynthesis.speak(utterance);
      } catch (err) {
        window.clearTimeout(safetyTimer);
        finish({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    });
  }

  public async stop(): Promise<void> {
    this.activeGenId += 1;
    this.resolveAllPending('cancelled');

    const native = getNativePlugin();
    if (native) {
      try {
        await native.stopTts();
      } catch {
        // ignore
      }
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  private async ensureNativeListener(): Promise<void> {
    if (this.listenerBooted) return;
    const native = getNativePlugin();
    if (!native) return;
    this.listenerBooted = true;
    try {
      this.listenerHandle = await native.addListener('ttsEvent', (ev: TtsEventPayload) => {
        if (ev.type === 'range') {
          const cb = this.rangeCallbacks.get(ev.generationId);
          if (cb && typeof ev.rangeStart === 'number') {
            cb(ev.rangeStart, ev.rangeEnd ?? ev.rangeStart);
          }
          return;
        }
        if (ev.type === 'error') {
          this.lastError = ev.message ?? 'Неизвестная ошибка системного TTS';
          logger.error('TTS', 'Native ttsEvent error', ev);
        }
        if (ev.type === 'completed' || ev.type === 'cancelled' || ev.type === 'error') {
          const resolver = this.pendingResolvers.get(ev.generationId);
          if (resolver) {
            this.pendingResolvers.delete(ev.generationId);
            this.rangeCallbacks.delete(ev.generationId);
            resolver({
              status: ev.type,
              durationMs: ev.durationMs,
              message: ev.message,
            });
          }
        }
      });
    } catch (err) {
      this.listenerBooted = false;
      logger.error('TTS', 'Failed to bind ttsEvent listener', err);
    }
  }

  private resolveAllPending(status: 'cancelled'): void {
    for (const [id, resolver] of this.pendingResolvers.entries()) {
      this.pendingResolvers.delete(id);
      this.rangeCallbacks.delete(id);
      resolver({ status });
    }
  }

  public dispose(): void {
    void this.listenerHandle?.remove();
    this.listenerHandle = null;
    this.listenerBooted = false;
  }
}

export const ttsService = new TtsService();
