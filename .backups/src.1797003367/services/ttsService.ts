import type { PluginListenerHandle } from '@capacitor/core';
import { logger } from './logger';
import { getNativePlugin, type TtsEventPayload, type TtsVoiceId } from './nativeBridge';

export interface SpeakOutcome {
  status: 'completed' | 'cancelled' | 'error' | 'unavailable';
  durationMs?: number;
  message?: string;
}

export interface VoiceTuningOptions {
  pitchSemitones?: number;
  timbre?: number;
  deHiss?: boolean;
}

class TtsService {
  private activeGenId = 0;
  private listenerHandle: PluginListenerHandle | null = null;
  private listenerBooted = false;
  private pendingResolvers = new Map<number, (outcome: SpeakOutcome) => void>();
  private lastError: string | null = null;
  private loadedVoice: TtsVoiceId | null = null;
  private loadedDeHiss: boolean | null = null;

  public getLastError(): string | null {
    return this.lastError;
  }

  public async warmup(voiceId: TtsVoiceId, deHiss = true): Promise<boolean> {
    const native = getNativePlugin();
    if (!native) return true;
    await this.ensureNativeListener();
    if (this.loadedVoice === voiceId && this.loadedDeHiss === deHiss) return true;
    try {
      const res = await native.initTts({ voiceId, deHiss });
      this.loadedVoice = res.voiceId;
      this.loadedDeHiss = deHiss;
      this.lastError = null;
      logger.info('TTS', 'Native Piper voice ready', { voiceId: res.voiceId, deHiss });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      logger.error('TTS', 'Native initTts failed', err);
      return false;
    }
  }

  public async speakAndAwait(
    text: string,
    voiceId: TtsVoiceId,
    speed: number,
    generationId: number,
    fallbackDurationMs = 4500,
    tuning?: VoiceTuningOptions
  ): Promise<SpeakOutcome> {
    this.activeGenId = generationId;
    this.resolveAllPending('cancelled');

    const pitchSemitones = Math.max(-4, Math.min(4, tuning?.pitchSemitones ?? 0));
    const timbre = Math.max(-5, Math.min(5, tuning?.timbre ?? 0));
    const deHiss = tuning?.deHiss ?? true;

    const native = getNativePlugin();
    if (native) {
      await this.ensureNativeListener();
      return new Promise<SpeakOutcome>((resolve) => {
        const timeoutMs = Math.max(12000, Math.round(fallbackDurationMs * 3.5));
        const timer = window.setTimeout(() => {
          if (this.pendingResolvers.delete(generationId)) {
            logger.warn('TTS', 'Native speech wait timeout', { generationId });
            resolve({ status: 'completed', durationMs: fallbackDurationMs });
          }
        }, timeoutMs);

        this.pendingResolvers.set(generationId, (outcome) => {
          window.clearTimeout(timer);
          resolve(outcome);
        });

        native
          .speak({
            text,
            voiceId,
            speed: Math.max(0.7, Math.min(1.5, speed)),
            pitchSemitones,
            timbre,
            deHiss,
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

    // Web preview fallback using browser SpeechSynthesis (ru-RU)
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return { status: 'unavailable' };
    }

    return new Promise<SpeakOutcome>((resolve) => {
      let settled = false;
      const finish = (outcome: SpeakOutcome) => {
        if (settled) return;
        settled = true;
        this.pendingResolvers.delete(generationId);
        resolve(outcome);
      };

      const estMs = Math.max(1800, Math.round(fallbackDurationMs / Math.max(0.7, speed)));
      const safetyTimer = window.setTimeout(() => {
        finish({ status: 'completed', durationMs: estMs });
      }, estMs + 2500);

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
        utterance.rate = Math.max(0.7, Math.min(1.5, speed));
        const basePitch = voiceId === 'irina' ? 1.05 : 0.9;
        utterance.pitch = Math.max(
          0.5,
          Math.min(2.0, basePitch * Math.pow(2, pitchSemitones / 12))
        );

        const voices = window.speechSynthesis.getVoices();
        const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ru'));
        if (ruVoices.length > 0) {
          const preferred =
            voiceId === 'ruslan'
              ? ruVoices.find((v) => /pavel|dmitr|yuri|male|муж/i.test(v.name))
              : ruVoices.find((v) => /irina|milena|svetlana|female|жен/i.test(v.name));
          utterance.voice = preferred ?? ruVoices[0];
        } else {
          // No ru-RU browser voice installed — fall back to beat duration wait cleanly
          window.clearTimeout(safetyTimer);
          const fallbackTimer = window.setTimeout(() => {
            finish({ status: 'unavailable', durationMs: estMs });
          }, estMs);
          this.pendingResolvers.set(generationId, (outcome) => {
            window.clearTimeout(fallbackTimer);
            finish(outcome);
          });
          return;
        }

        const startedAt = performance.now();
        utterance.onend = () => {
          window.clearTimeout(safetyTimer);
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
        // Ignore
      }
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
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
        if (ev.type === 'error') {
          this.lastError = ev.message ?? 'Неизвестная ошибка TTS';
          logger.error('TTS', 'Native ttsEvent error', ev);
        }
        if (ev.type === 'completed' || ev.type === 'cancelled' || ev.type === 'error') {
          const resolver = this.pendingResolvers.get(ev.generationId);
          if (resolver) {
            this.pendingResolvers.delete(ev.generationId);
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
      resolver({ status });
    }
  }
}

export const ttsService = new TtsService();
