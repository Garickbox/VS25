import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type TtsVoiceId = string;

export interface SystemTtsEngine {
  packageName: string;
  label: string;
  isDefault: boolean;
}

export interface SystemTtsVoice {
  name: string;
  locale: string;
  quality: number;
  isNetwork: boolean;
  enginePackage: string;
  label?: string;
}

export interface Vs25FolderEntry {
  name: string;
  relativePath: string;
  uri: string;
  size: number;
  lastModified: number;
}

export interface Vs25FolderScan {
  uri: string;
  displayName: string;
  files: Vs25FolderEntry[];
}

export interface TtsEventPayload {
  type: 'started' | 'range' | 'completed' | 'cancelled' | 'error';
  generationId: number;
  voiceId: TtsVoiceId;
  durationMs?: number;
  message?: string;
  rangeStart?: number;
  rangeEnd?: number;
}

export interface VS25NativePlugin {
  listTtsEngines(): Promise<{ engines: SystemTtsEngine[] }>;
  listTtsVoices(options?: { enginePackage?: string }): Promise<{ voices: SystemTtsVoice[] }>;
  initTts(options: {
    voiceId?: TtsVoiceId;
    enginePackage?: string;
    deHiss?: boolean;
  }): Promise<{ ready: boolean; voiceId: TtsVoiceId }>;
  speak(options: {
    text: string;
    voiceId?: TtsVoiceId;
    enginePackage?: string;
    speed: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
    generationId: number;
  }): Promise<{ queued: boolean; generationId: number }>;
  stopTts(): Promise<void>;
  pickVs25Folder(): Promise<Vs25FolderScan>;
  scanVs25Folder(): Promise<Vs25FolderScan>;
  readVs25Asset(options: { uri: string; base64?: boolean }): Promise<{ content: string }>;
  saveVs25Package(options: {
    fileName: string;
    content: string;
    mimeType?: string;
  }): Promise<{ uri: string; path: string }>;
  saveBackupToDownloads(options: {
    fileName: string;
    content: string;
    mimeType?: string;
  }): Promise<{ uri: string; path: string }>;
  saveImageToGallery(options: {
    fileName: string;
    base64Png: string;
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
