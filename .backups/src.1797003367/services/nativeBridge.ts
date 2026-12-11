import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type TtsVoiceId = 'irina' | 'ruslan';

export interface TtsEventPayload {
  type: 'started' | 'completed' | 'cancelled' | 'error';
  generationId: number;
  voiceId: TtsVoiceId;
  durationMs?: number;
  message?: string;
}

export interface VS25NativePlugin {
  initTts(options: { voiceId: TtsVoiceId; deHiss?: boolean }): Promise<{ ready: boolean; voiceId: TtsVoiceId }>;
  speak(options: {
    text: string;
    voiceId: TtsVoiceId;
    speed: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
    generationId: number;
  }): Promise<{ queued: boolean; generationId: number }>;
  stopTts(): Promise<void>;
  saveBackupToDownloads(options: {
    fileName: string;
    content: string;
    mimeType?: string;
  }): Promise<{ uri: string; path: string }>;
  setSecret(options: { key: string; value: string }): Promise<void>;
  getSecret(options: { key: string }): Promise<{ value: string | null }>;
  removeSecret(options: { key: string }): Promise<void>;
  writeLog(options: {
    level: string;
    scope: string;
    message: string;
    detail?: string;
  }): Promise<void>;
  addListener(
    eventName: 'ttsEvent',
    listenerFunc: (event: TtsEventPayload) => void
  ): Promise<PluginListenerHandle>;
}

const VS25NativeBridge = registerPlugin<VS25NativePlugin>('VS25Native');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getNativePlugin(): VS25NativePlugin | null {
  if (!isAndroidNative()) return null;
  return VS25NativeBridge;
}
