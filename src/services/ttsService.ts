import { VS25Native, isNativePlatform, type SystemTtsEngine, type SystemTtsVoice, type TtsEvent } from './nativeBridge';
import { loadSystemVoicePref } from './settings';
import { preprocessForSpeech } from './speechPreprocessor';

export type TtsVoiceId = 'irina' | 'ruslan';
export type TtsOutcome = { status: 'ok' | 'error' | 'cancelled'; message?: string };
export interface TtsVoiceOptions {
  pitchSemitones?: number;
  timbre?: number;
  deHiss?: boolean;
  voiceName?: string;
  enginePackage?: string;
}

const MALE_RE = /ruslan|pavel|dmitr|yuri|aleks|sergei|maxim|artem|igor|boris|male|муж/i;
const FEMALE_RE = /irina|milena|svetlana|anna|elena|katya|natal|olga|tatiana|maria|female|жен/i;

class TtsService {
  private ready = false;
  private warming: Promise<void> | null = null;
  private warmingKey = '';
  private stopChain: Promise<void> = Promise.resolve();
  private paused = false;
  private listenerBound = false;
  private resolveMap = new Map<number, (r: TtsOutcome) => void>();
  private startMap = new Map<number, (durationMs?: number) => void>();
  private progressMap = new Map<number, (fraction: number) => void>();
  private durationMap = new Map<number, number>();

  async listEngines(): Promise<SystemTtsEngine[]> {
    if (!isNativePlatform()) return [{ packageName: 'web-speech', label: 'Браузерный синтезатор (Web Speech)', isDefault: true }];
    try { return (await VS25Native.listTtsEngines()).engines; } catch { return []; }
  }

  async listVoices(enginePackage?: string): Promise<SystemTtsVoice[]> {
    if (!isNativePlatform()) {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
      let list = window.speechSynthesis.getVoices();
      if (list.length === 0) {
        list = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
          const timer = window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 450);
          const onChange = () => {
            window.clearTimeout(timer);
            window.speechSynthesis.removeEventListener('voiceschanged', onChange);
            resolve(window.speechSynthesis.getVoices());
          };
          window.speechSynthesis.addEventListener('voiceschanged', onChange);
        });
      }
      return list
        .filter((v) => v.lang?.toLowerCase().startsWith('ru') || v.lang?.toLowerCase().startsWith('en'))
        .map((v) => ({ name: v.name, locale: v.lang, quality: v.localService ? 400 : 300, isNetwork: !v.localService, enginePackage: 'web-speech' }));
    }
    try { return (await VS25Native.listTtsVoices({ enginePackage })).voices; } catch { return []; }
  }

  async warmup(voiceId: TtsVoiceId = 'irina', deHiss = false, engineOverride?: string, voiceNameOverride?: string): Promise<void> {
    if (!isNativePlatform()) return;
    const pref = loadSystemVoicePref();
    const effectiveEngine = engineOverride ?? pref.enginePackage;
    const effectiveVoice = voiceNameOverride ?? pref.voiceName ?? voiceId;
    const key = `${effectiveEngine}|${effectiveVoice}`;
    if (this.ready && this.warmingKey === key) return;
    if (this.warming && this.warmingKey === key) return this.warming;
    this.warmingKey = key;
    this.warming = (async () => {
      try {
        await VS25Native.initTts({ voiceId: effectiveVoice, enginePackage: effectiveEngine || undefined, deHiss });
        await this.bindListener();
        this.ready = true;
      } catch (e) { console.warn('[TTS] warmup failed:', e); }
      finally { if (this.warmingKey === key) this.warming = null; }
    })();
    return this.warming;
  }

  preloadNext(_text: string, _voiceId: TtsVoiceId = 'irina', _speed = 1.12, _opts: TtsVoiceOptions = {}): void {}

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
    rawText: string,
    voiceId: TtsVoiceId,
    speed: number,
    genId: number,
    timeoutMs = 30000,
    onStart?: (durationMs?: number) => void,
    onProgress?: (fraction: number) => void,
    voiceOpts: TtsVoiceOptions = {},
  ): Promise<TtsOutcome> {
    const text = preprocessForSpeech(rawText);
    if (!text) return { status: 'ok' };
    await this.stopChain;
    this.paused = false;
    const pref = loadSystemVoicePref();
    const isStudent = voiceId === 'ruslan';
    const effectiveEngine = voiceOpts.enginePackage !== undefined
      ? voiceOpts.enginePackage
      : (isStudent && pref.dialogDualVoice && pref.studentEnginePackage ? pref.studentEnginePackage : pref.enginePackage);
    const effectiveVoiceName = voiceOpts.voiceName !== undefined
      ? voiceOpts.voiceName
      : (isStudent && pref.dialogDualVoice ? pref.studentVoiceName : pref.voiceName);
    const pitch = voiceOpts.pitchSemitones ?? 0;

    if (!isNativePlatform()) {
      return this.webSpeak(text, voiceId, effectiveVoiceName, speed, pitch, timeoutMs, onStart, onProgress);
    }

    const effectiveVoice = effectiveVoiceName || voiceId;
    await this.warmup(voiceId, false, effectiveEngine, effectiveVoice);
    return new Promise<TtsOutcome>((resolve) => {
      const cleanup = () => {
        this.resolveMap.delete(genId);
        this.startMap.delete(genId);
        this.progressMap.delete(genId);
        this.durationMap.delete(genId);
      };
      const timeout = window.setTimeout(() => { cleanup(); resolve({ status: 'error', message: 'TTS timeout' }); }, timeoutMs);
      if (onStart) this.startMap.set(genId, onStart);
      if (onProgress) this.progressMap.set(genId, onProgress);
      this.resolveMap.set(genId, (r) => { window.clearTimeout(timeout); cleanup(); resolve(r); });
      VS25Native.speak({
        text,
        voiceId: effectiveVoice,
        enginePackage: effectiveEngine || undefined,
        speed,
        pitchSemitones: pitch,
        timbre: voiceOpts.timbre ?? 0,
        deHiss: false,
        generationId: genId,
      }).catch((e) => { window.clearTimeout(timeout); cleanup(); resolve({ status: 'error', message: String(e) }); });
    });
  }

  stop(): Promise<void> {
    this.paused = false;
    const pending = Array.from(this.resolveMap.values());
    this.resolveMap.clear(); this.startMap.clear(); this.progressMap.clear(); this.durationMap.clear();
    pending.forEach((r) => r({ status: 'cancelled' }));
    const run = async () => {
      if (isNativePlatform()) { try { await VS25Native.stopTts(); } catch { /* noop */ } }
      else if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    };
    this.stopChain = this.stopChain.then(run, run);
    return this.stopChain;
  }

  private async webSpeak(
    text: string,
    voiceId: TtsVoiceId,
    preferredName: string,
    speed: number,
    pitchSemitones: number,
    timeoutMs: number,
    onStart?: (durationMs?: number) => void,
    onProgress?: (fraction: number) => void,
  ): Promise<TtsOutcome> {
    if (!('speechSynthesis' in window)) return { status: 'error', message: 'no speechSynthesis' };
    return new Promise<TtsOutcome>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.rate = Math.max(0.65, Math.min(1.6, speed));
      u.pitch = Math.max(0.5, Math.min(2.0, Math.pow(2, pitchSemitones / 12)));
      const voices = window.speechSynthesis.getVoices();
      const ru = voices.filter((v) => v.lang?.toLowerCase().startsWith('ru'));
      const exact = preferredName ? voices.find((v) => v.name === preferredName) : undefined;
      const auto = voiceId === 'ruslan'
        ? ru.find((v) => MALE_RE.test(v.name)) || ru[1] || ru[0]
        : ru.find((v) => FEMALE_RE.test(v.name)) || ru[0];
      const match = exact || auto;
      if (match) u.voice = match;
      const estDur = Math.max(1800, Math.round(text.length * 76 * (1.12 / speed)));
      const startedAt = performance.now();
      const timeout = window.setTimeout(() => { window.clearInterval(timer); resolve({ status: 'error', message: 'timeout' }); }, timeoutMs);
      const timer = onProgress
        ? window.setInterval(() => onProgress(Math.min(0.98, (performance.now() - startedAt) / estDur)), 120)
        : 0;
      u.onstart = () => onStart?.(estDur);
      u.onend = () => { window.clearTimeout(timeout); window.clearInterval(timer); resolve({ status: 'ok' }); };
      u.onerror = (e) => { window.clearTimeout(timeout); window.clearInterval(timer); resolve({ status: 'error', message: e.error }); };
      window.speechSynthesis.speak(u);
    });
  }

  private async bindListener() {
    if (this.listenerBound) return;
    this.listenerBound = true;
    await VS25Native.addListener('ttsEvent', (event: TtsEvent) => {
      if (event.type === 'started') {
        if (event.durationMs) this.durationMap.set(event.generationId, event.durationMs);
        const cb = this.startMap.get(event.generationId);
        if (cb) { this.startMap.delete(event.generationId); cb(event.durationMs); }
        return;
      }
      if (event.type === 'progress') {
        const cb = this.progressMap.get(event.generationId);
        if (cb) {
          const total = this.durationMap.get(event.generationId);
          const frac = event.progress ?? (event.durationMs && total ? event.durationMs / total : undefined);
          if (frac !== undefined && Number.isFinite(frac)) cb(Math.min(1, Math.max(0, frac)));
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
