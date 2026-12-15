import { registerPlugin, Capacitor } from '@capacitor/core';

export interface TtsEvent {
  type: 'started' | 'completed' | 'cancelled' | 'error' | 'progress';
  generationId: number;
  voiceId: string;
  durationMs?: number;
  /** Playback progress 0..1 — only on 'progress' events (native playback head). */
  progress?: number;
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
  /** Pause the AudioTrack in place (no flush) so playback can resume mid-phrase. */
  pauseTts(): Promise<void>;
  /** Resume a track suspended by pauseTts, continuing from the same position. */
  resumeTts(): Promise<void>;
  log(options: { level: string; scope: string; message: string; detail?: string }): Promise<void>;
  getLogs(options: { n: number }): Promise<{ lines: string[] }>;
  startDebugServer(): Promise<{ ok: boolean }>;
  stopDebugServer(): Promise<void>;
  /** Store a secret (API key) in the encrypted native store. */
  setSecret(options: { key: string; value: string }): Promise<void>;
  /** Read a secret from the encrypted native store; empty string when absent. */
  getSecret(options: { key: string }): Promise<{ value: string }>;
  /** Write a backup JSON/text file to the public Downloads folder. */
  saveBackupToDownloads(options: {
    fileName: string;
    content: string;
    mimeType?: string;
  }): Promise<{ uri: string; path: string }>;
  addListener(eventName: 'ttsEvent', listener: (data: TtsEvent) => void): Promise<{ remove: () => void }>;
}

export const VS25Native = registerPlugin<VS25NativePlugin>('VS25Native');
export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();
