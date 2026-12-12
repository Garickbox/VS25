import { registerPlugin, Capacitor } from '@capacitor/core';

export interface TtsEvent {
  type: 'started' | 'completed' | 'cancelled' | 'error';
  generationId: number;
  voiceId: string;
  durationMs?: number;
  message?: string;
}

export interface VS25NativePlugin {
  initTts(options: { voiceId: string; deHiss?: boolean }): Promise<{ ready: boolean; voiceId: string }>;
  speak(options: {
    text: string;
    voiceId: string;
    speed: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
    generationId: number;
  }): Promise<{ queued: boolean; generationId: number }>;
  preloadPhrase?(options: {
    text: string;
    voiceId: string;
    speed?: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
  }): Promise<void>;
  stopTts(): Promise<void>;
  log(options: { level: string; scope: string; message: string; detail?: string }): Promise<void>;
  getLogs(options: { n: number }): Promise<{ lines: string[] }>;
  startDebugServer(): Promise<{ ok: boolean }>;
  stopDebugServer(): Promise<void>;
  addListener(eventName: 'ttsEvent', listener: (data: TtsEvent) => void): Promise<{ remove: () => void }>;
}

export const VS25Native = registerPlugin<VS25NativePlugin>('VS25Native');
export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();
